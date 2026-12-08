'use client'

import { useState, useEffect, useRef, useCallback, useMemo, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import BottomNav from '@/components/BottomNav'
import { BackIcon } from '@/components/icons'
import {
  format, addDays, subDays, startOfMonth, endOfMonth,
  startOfWeek, endOfWeek, eachDayOfInterval, isSameDay,
  isSameMonth, addMonths, subMonths, parseISO, isToday, isTomorrow,
} from 'date-fns'
import { id } from 'date-fns/locale'
import type { BookingWithRelations } from '@/types'

const HOUR_HEIGHT = 72
const HOUR_START = 9
const HOUR_END = 20
const HOURS = Array.from({ length: HOUR_END - HOUR_START }, (_, i) => HOUR_START + i)
const TIMELINE_HEIGHT = (HOUR_END - HOUR_START) * HOUR_HEIGHT

function snapMinutes(m: number, snap = 15): number {
  return Math.round(m / snap) * snap
}

function yToTime(y: number): string {
  const rawMin = (y / HOUR_HEIGHT) * 60
  const clamped = Math.max(0, Math.min((HOUR_END - HOUR_START) * 60 - 1, rawMin))
  const snapped = snapMinutes(clamped)
  const total = HOUR_START * 60 + snapped
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}

function timeToY(timeStr: string): number {
  const [h, m] = timeStr.split(':').map(Number)
  return ((h - HOUR_START) + m / 60) * HOUR_HEIGHT
}

function durationToHeight(minutes: number): number {
  return (minutes / 60) * HOUR_HEIGHT
}

type DragState = { startY: number; endY: number; startTime: string } | null

function computeLayout(bookings: BookingWithRelations[]): Map<string, { col: number; total: number }> {
  const result = new Map<string, { col: number; total: number }>()
  if (!bookings.length) return result

  const events = bookings.filter(b => !!b.time).map(b => {
    const [h, m] = b.time!.slice(0, 5).split(':').map(Number)
    const startMin = h * 60 + m
    const endMin = startMin + (b.duration_minutes ?? 60)
    return { id: b.id, startMin, endMin }
  }).sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin)

  // Build overlap groups via sweep
  const groups: { ids: Set<string>; maxEnd: number }[] = []
  for (const ev of events) {
    const overlapping = groups.filter(g => g.maxEnd > ev.startMin)
    if (overlapping.length === 0) {
      groups.push({ ids: new Set([ev.id]), maxEnd: ev.endMin })
    } else {
      const merged = new Set<string>([ev.id])
      let maxEnd = ev.endMin
      const remaining: typeof groups = []
      for (const g of groups) {
        if (g.maxEnd > ev.startMin) {
          g.ids.forEach(id => merged.add(id))
          maxEnd = Math.max(maxEnd, g.maxEnd)
        } else {
          remaining.push(g)
        }
      }
      groups.length = 0
      groups.push(...remaining, { ids: merged, maxEnd })
    }
  }

  // Assign columns within each group
  for (const group of groups) {
    const groupEvents = events.filter(e => group.ids.has(e.id))
    const colEnds: number[] = []
    for (const ev of groupEvents) {
      let col = colEnds.findIndex(end => end <= ev.startMin)
      if (col === -1) { col = colEnds.length; colEnds.push(ev.endMin) }
      else colEnds[col] = ev.endMin
      result.set(ev.id, { col, total: 0 })
    }
    const total = colEnds.length
    for (const ev of groupEvents) {
      const entry = result.get(ev.id)!
      result.set(ev.id, { col: entry.col, total })
    }
  }

  // Fallback for any booking not assigned (shouldn't happen)
  for (const b of bookings) {
    if (!result.has(b.id)) result.set(b.id, { col: 0, total: 1 })
  }

  return result
}

function CalendarContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [selectedDate, setSelectedDate] = useState(() => {
    if (typeof window !== 'undefined') {
      const d = new URLSearchParams(window.location.search).get('date')
      if (d) { try { return parseISO(d) } catch { /* ignore */ } }
    }
    return new Date()
  })
  const [currentMonth, setCurrentMonth] = useState(new Date())
  const [view, setView] = useState<'day' | 'month'>('day')
  const [bookings, setBookings] = useState<BookingWithRelations[]>([])
  const [monthBookingDates, setMonthBookingDates] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(false)
  const [dragState, setDragState] = useState<DragState>(null)
  // Wide tablets (lg) show the month panel next to the day timeline
  const [isWide, setIsWide] = useState(false)

  const stripRef = useRef<HTMLDivElement>(null)
  const timelineRef = useRef<HTMLDivElement>(null)
  const scrollContainerRef = useRef<HTMLDivElement>(null)
  const stripTouchStartX = useRef(0)
  const stripTouchStartY = useRef(0)
  const tsTouchY = useRef(0)
  const dragStarted = useRef(false)
  const touchDragActive = useRef(false)
  const touchLongPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const touchStartY = useRef(0)
  const touchStartTime = useRef('')
  const selectedFormattedRef = useRef(format(new Date(), 'yyyy-MM-dd'))

  const stripDays = eachDayOfInterval({
    start: subDays(new Date(), 14),
    end: addDays(new Date(), 45),
  })

  const fetchDayBookings = useCallback(async (date: Date) => {
    setLoading(true)
    const dateStr = format(date, 'yyyy-MM-dd')
    const res = await fetch(`/api/bookings?date=${dateStr}`)
    if (res.ok) setBookings(await res.json())
    setLoading(false)
  }, [])

  const fetchMonthDates = useCallback(async (month: Date) => {
    const monthStr = format(month, 'yyyy-MM')
    const res = await fetch(`/api/bookings?month=${monthStr}`)
    if (res.ok) {
      const data: BookingWithRelations[] = await res.json()
      setMonthBookingDates(new Set(data.map(b => b.date).filter((d): d is string => !!d)))
    }
  }, [])

  // Sync selectedDate when URL ?date= param changes (e.g. navigating back from new booking)
  useEffect(() => {
    const d = searchParams.get('date')
    if (d) {
      try {
        const parsed = parseISO(d)
        setSelectedDate(parsed)
        setView('day')
      } catch { /* ignore invalid date */ }
    }
  }, [searchParams])

  useEffect(() => { fetchDayBookings(selectedDate) }, [selectedDate, fetchDayBookings])
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)')
    const update = () => setIsWide(mq.matches)
    update()
    mq.addEventListener('change', update)
    return () => mq.removeEventListener('change', update)
  }, [])
  useEffect(() => { if (view === 'month' || isWide) fetchMonthDates(currentMonth) }, [view, isWide, currentMonth, fetchMonthDates])
  // Keep the month panel on the month of the selected day
  useEffect(() => {
    setCurrentMonth(m => (isSameMonth(m, selectedDate) ? m : selectedDate))
  }, [selectedDate])

  // Auto-scroll to current time when viewing today, scroll to top for other dates
  useEffect(() => {
    if (loading || (view !== 'day' && !isWide) || !scrollContainerRef.current) return
    if (isToday(selectedDate)) {
      const now = new Date()
      const y = timeToY(`${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`)
      scrollContainerRef.current.scrollTo({ top: Math.max(0, y - 100), behavior: 'smooth' })
    } else {
      scrollContainerRef.current.scrollTo({ top: 0, behavior: 'auto' })
    }
  }, [loading, selectedDate, view, isWide])

  useEffect(() => {
    if (stripRef.current) {
      const idx = stripDays.findIndex(d => isSameDay(d, selectedDate))
      if (idx >= 0) {
        const itemWidth = 52
        const scrollPos = idx * itemWidth - stripRef.current.clientWidth / 2 + itemWidth / 2
        stripRef.current.scrollTo({ left: scrollPos, behavior: 'smooth' })
      }
    }
  }, [selectedDate]) // eslint-disable-line react-hooks/exhaustive-deps

  function handleStripTouchStart(e: React.TouchEvent) {
    stripTouchStartX.current = e.touches[0].clientX
    stripTouchStartY.current = e.touches[0].clientY
  }
  function handleStripTouchEnd(e: React.TouchEvent) {
    const dx = e.changedTouches[0].clientX - stripTouchStartX.current
    const dy = e.changedTouches[0].clientY - stripTouchStartY.current
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy)) {
      setSelectedDate(prev => dx < 0 ? addDays(prev, 1) : subDays(prev, 1))
    }
  }

  const selectedFormatted = format(selectedDate, 'yyyy-MM-dd')
  // Keep ref in sync so global mouse handlers always have the current date
  useEffect(() => { selectedFormattedRef.current = selectedFormatted }, [selectedFormatted])

  function getTimelineY(clientY: number): number {
    if (!timelineRef.current) return 0
    const rect = timelineRef.current.getBoundingClientRect()
    return Math.max(0, Math.min(TIMELINE_HEIGHT, clientY - rect.top))
  }

  function handleMouseDown(e: React.MouseEvent) {
    if ((e.target as HTMLElement).closest('[data-booking]')) return
    const y = getTimelineY(e.clientY)
    dragStarted.current = true
    setDragState({ startY: y, endY: y, startTime: yToTime(y) })
  }

  // Global mouse handlers so drag works even when cursor leaves the timeline
  useEffect(() => {
    function onGlobalMouseMove(e: MouseEvent) {
      if (!dragStarted.current) return
      const y = getTimelineY(e.clientY)
      setDragState(prev => prev ? { ...prev, endY: Math.max(y, prev.startY + 2) } : null)
    }
    function onGlobalMouseUp() {
      if (!dragStarted.current) return
      dragStarted.current = false
      setDragState(current => {
        if (current) {
          const endTime = yToTime(current.endY)
          router.push(`/bookings/new?date=${selectedFormattedRef.current}&time=${current.startTime}&endtime=${endTime}`)
        }
        return null
      })
    }
    window.addEventListener('mousemove', onGlobalMouseMove)
    window.addEventListener('mouseup', onGlobalMouseUp)
    return () => {
      window.removeEventListener('mousemove', onGlobalMouseMove)
      window.removeEventListener('mouseup', onGlobalMouseUp)
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Attach touchmove with passive:false so we can preventDefault during drag
  useEffect(() => {
    const el = timelineRef.current
    if (!el) return
    function onTouchMove(e: TouchEvent) {
      const touch = e.touches[0]
      // If long press hasn't fired yet, cancel it if user scrolled
      if (!touchDragActive.current) {
        if (Math.abs(touch.clientY - touchStartY.current) > 8 && touchLongPressTimer.current) {
          clearTimeout(touchLongPressTimer.current)
          touchLongPressTimer.current = null
        }
        return
      }
      // In drag mode — block scroll and update selection
      e.preventDefault()
      const rect = (el as HTMLDivElement).getBoundingClientRect()
      const y = Math.max(0, Math.min(TIMELINE_HEIGHT, touch.clientY - rect.top))
      setDragState(prev => prev ? { ...prev, endY: Math.max(y, prev.startY + 2) } : null)
    }
    el.addEventListener('touchmove', onTouchMove, { passive: false })
    return () => el.removeEventListener('touchmove', onTouchMove)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  function handleTimelineTouchStart(e: React.TouchEvent) {
    if ((e.target as HTMLElement).closest('[data-booking]')) return
    const touch = e.touches[0]
    tsTouchY.current = touch.clientY
    touchStartY.current = touch.clientY
    touchDragActive.current = false

    if (!timelineRef.current) return
    const rect = timelineRef.current.getBoundingClientRect()
    const y = Math.max(0, Math.min(TIMELINE_HEIGHT, touch.clientY - rect.top))
    touchStartTime.current = yToTime(y)

    // Long press (200ms) activates drag mode
    touchLongPressTimer.current = setTimeout(() => {
      touchDragActive.current = true
      dragStarted.current = true
      setDragState({ startY: y, endY: y, startTime: touchStartTime.current })
    }, 200)
  }

  function handleTimelineTouchEnd(e: React.TouchEvent) {
    if ((e.target as HTMLElement).closest('[data-booking]')) return

    if (touchLongPressTimer.current) {
      clearTimeout(touchLongPressTimer.current)
      touchLongPressTimer.current = null
    }

    if (touchDragActive.current) {
      touchDragActive.current = false
      dragStarted.current = false
      setDragState(current => {
        if (current) {
          const endTime = yToTime(current.endY)
          router.push(`/bookings/new?date=${selectedFormatted}&time=${current.startTime}&endtime=${endTime}`)
        }
        return null
      })
    } else {
      // Simple tap — navigate with just the tapped time
      const touch = e.changedTouches[0]
      if (Math.abs(touch.clientY - tsTouchY.current) < 15) {
        if (!timelineRef.current) return
        const rect = timelineRef.current.getBoundingClientRect()
        const y = Math.max(0, Math.min(TIMELINE_HEIGHT, touch.clientY - rect.top))
        router.push(`/bookings/new?date=${selectedFormatted}&time=${yToTime(y)}`)
      }
    }
  }

  const monthStart = startOfMonth(currentMonth)
  const monthEnd = endOfMonth(currentMonth)
  const gridStart = startOfWeek(monthStart, { weekStartsOn: 1 })
  const gridEnd = endOfWeek(monthEnd, { weekStartsOn: 1 })
  const gridDays = eachDayOfInterval({ start: gridStart, end: gridEnd })

  const dragHeight = dragState ? Math.max(dragState.endY - dragState.startY, 0) : 0
  const bookingLayout = useMemo(() => computeLayout(bookings), [bookings])

  const WEEKDAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min']
  const activeCount = bookings.filter(b => b.status !== 'cancelled').length

  const monthNav = (
    <div className="flex items-center justify-between">
      <p className="text-[15px] font-bold text-zinc-900 capitalize">
        {format(currentMonth, 'MMMM yyyy', { locale: id })}
      </p>
      <div className="flex items-center gap-1">
        <button onClick={() => setCurrentMonth(m => subMonths(m, 1))} aria-label="Bulan sebelumnya" className="w-8 h-8 rounded-full flex items-center justify-center text-zinc-500 active:bg-zinc-100 md:hover:bg-zinc-100">
          <BackIcon className="w-4 h-4" strokeWidth={2.2} />
        </button>
        <button onClick={() => setCurrentMonth(m => addMonths(m, 1))} aria-label="Bulan berikutnya" className="w-8 h-8 rounded-full flex items-center justify-center text-zinc-500 active:bg-zinc-100 md:hover:bg-zinc-100">
          <BackIcon className="w-4 h-4 rotate-180" strokeWidth={2.2} />
        </button>
      </div>
    </div>
  )

  const monthGrid = (
    <div className="grid grid-cols-7 mt-2">
      {WEEKDAYS.map(d => (
        <div key={d} className="text-center text-[11px] font-semibold text-zinc-400 py-2">{d}</div>
      ))}
      {gridDays.map(day => {
        const dateStr = format(day, 'yyyy-MM-dd')
        const hasBooking = monthBookingDates.has(dateStr)
        const isTodayDay = isToday(day)
        const isSelected = isSameDay(day, selectedDate)
        const outOfMonth = !isSameMonth(day, currentMonth)
        return (
          <button
            key={dateStr}
            onClick={() => { setSelectedDate(day); setView('day') }}
            className="group flex flex-col items-center py-1"
          >
            <span
              className={`w-9 h-9 flex items-center justify-center rounded-full text-[14px] tnum transition-colors ${
                isSelected
                  ? 'bg-accent text-accent-ink font-bold'
                  : isTodayDay
                  ? 'text-accent-ink font-extrabold ring-1 ring-inset ring-accent-line'
                  : outOfMonth
                  ? 'text-zinc-300 font-medium'
                  : 'text-zinc-900 font-medium group-active:bg-zinc-100 md:group-hover:bg-zinc-100'
              }`}
            >
              {format(day, 'd')}
            </span>
            <span className={`w-1 h-1 rounded-full mt-0.5 ${hasBooking && !outOfMonth ? 'bg-accent-ink' : 'bg-transparent'}`} />
          </button>
        )
      })}
    </div>
  )

  return (
    <div className="flex flex-col h-[100dvh] bg-white">
      {/* Header */}
      <header className="flex-shrink-0 px-5 md:px-8 pt-5 md:pt-8 pb-2 flex items-center justify-between">
        <h1 className="page-title">Kalender</h1>
        <div className="lg:hidden flex bg-zinc-100 rounded-full p-1 text-[12.5px] font-semibold">
          <button
            onClick={() => setView('day')}
            className={`px-3.5 py-1.5 rounded-full transition-colors ${view === 'day' ? 'bg-white text-zinc-900 shadow-sm' : 'text-zinc-500'}`}
          >
            Hari
          </button>
          <button
            onClick={() => setView('month')}
            className={`px-3.5 py-1.5 rounded-full transition-colors ${view === 'month' ? 'bg-white text-zinc-900 shadow-sm' : 'text-zinc-500'}`}
          >
            Bulan
          </button>
        </div>
      </header>

      <div className="flex-1 flex min-h-0">
        {/* Wide tablets: month panel always visible next to the day timeline */}
        <aside className="hidden lg:block w-[300px] xl:w-[340px] flex-shrink-0 border-r border-zinc-100 px-6 pt-3 overflow-y-auto">
          {monthNav}
          {monthGrid}
          <div className="mt-6 pt-5 border-t border-zinc-100 space-y-2.5">
            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-zinc-400">Keterangan</p>
            <div className="flex items-center gap-2.5 text-[13px] text-zinc-600"><span className="w-3 h-3 rounded bg-accent border-l-[3px] border-[#6F8FCB]" />Terjadwal</div>
            <div className="flex items-center gap-2.5 text-[13px] text-zinc-600"><span className="w-3 h-3 rounded bg-emerald-50 border-l-[3px] border-emerald-400" />Selesai</div>
            <div className="flex items-center gap-2.5 text-[13px] text-zinc-600"><span className="w-3 h-3 rounded bg-zinc-100 border-l-[3px] border-zinc-300" />Batal</div>
            <p className="text-[12px] text-zinc-400 pt-2 leading-relaxed">Klik atau seret di jadwal untuk membuat janji baru.</p>
          </div>
        </aside>

        {/* Day view */}
        <div className={`${view === 'day' ? 'flex' : 'hidden lg:flex'} flex-1 min-w-0 flex-col`}>
          {/* Month label + week nav */}
          <div className="flex-shrink-0 px-5 md:px-8 pt-2 flex items-center justify-between">
            <p className="text-[15px] font-bold text-zinc-900 capitalize">
              {format(selectedDate, 'MMMM yyyy', { locale: id })}
            </p>
            <div className="flex items-center gap-1">
              <button onClick={() => setSelectedDate(d => subDays(d, 7))} aria-label="Minggu sebelumnya" className="w-8 h-8 rounded-full flex items-center justify-center text-zinc-500 active:bg-zinc-100 md:hover:bg-zinc-100">
                <BackIcon className="w-4 h-4" strokeWidth={2.2} />
              </button>
              <button onClick={() => setSelectedDate(new Date())} className="h-8 px-3 rounded-full bg-zinc-100 text-zinc-900 text-[12px] font-semibold active:bg-zinc-200 md:hover:bg-zinc-200">
                Hari ini
              </button>
              <button onClick={() => setSelectedDate(d => addDays(d, 7))} aria-label="Minggu berikutnya" className="w-8 h-8 rounded-full flex items-center justify-center text-zinc-500 active:bg-zinc-100 md:hover:bg-zinc-100">
                <BackIcon className="w-4 h-4 rotate-180" strokeWidth={2.2} />
              </button>
            </div>
          </div>

          {/* Date strip */}
          <div
            ref={stripRef}
            className="flex-shrink-0 flex overflow-x-auto no-scrollbar px-3 md:px-6 pt-3 pb-3 gap-0.5 date-strip"
            onTouchStart={handleStripTouchStart}
            onTouchEnd={handleStripTouchEnd}
          >
            {stripDays.map(day => {
              const isSelected = isSameDay(day, selectedDate)
              const isTodayDay = isToday(day)
              const isPast = day < new Date() && !isTodayDay
              return (
                <button
                  key={day.toISOString()}
                  onClick={() => setSelectedDate(day)}
                  className={`date-item flex-shrink-0 w-[52px] flex flex-col items-center py-2 rounded-2xl transition-colors ${
                    isSelected ? 'bg-accent' : 'active:bg-zinc-100 md:hover:bg-zinc-50'
                  }`}
                >
                  <span className={`text-[11px] font-semibold ${isSelected ? 'text-accent-ink/60' : isPast ? 'text-zinc-300' : 'text-zinc-400'}`}>
                    {format(day, 'EEE', { locale: id }).slice(0, 3)}
                  </span>
                  <span className={`text-[17px] font-bold mt-1 tnum ${isSelected || isTodayDay ? 'text-accent-ink' : isPast ? 'text-zinc-300' : 'text-zinc-900'}`}>
                    {format(day, 'd')}
                  </span>
                  <span className={`w-1 h-1 rounded-full mt-1 ${isTodayDay ? 'bg-accent-ink' : 'bg-transparent'}`} />
                </button>
              )
            })}
          </div>

          {/* Selected day label */}
          <div className="flex-shrink-0 mx-5 md:mx-8 py-3 border-t border-zinc-100 flex items-center justify-between">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-[14px] font-bold text-zinc-900 capitalize truncate">
                {format(selectedDate, 'EEEE, d MMMM', { locale: id })}
              </span>
              {isToday(selectedDate) && (
                <span className="flex-shrink-0 text-[11px] font-semibold text-accent-ink bg-accent px-2 py-0.5 rounded-full">Hari ini</span>
              )}
              {isTomorrow(selectedDate) && (
                <span className="flex-shrink-0 text-[11px] font-semibold text-zinc-600 bg-zinc-100 px-2 py-0.5 rounded-full">Besok</span>
              )}
            </div>
            <span className="flex-shrink-0 text-[12px] text-zinc-400 tnum">{activeCount} janji</span>
          </div>

          {/* Google Calendar-style Timeline */}
          <div ref={scrollContainerRef} className="flex-1 overflow-y-auto pb-20 md:pb-4 md:pr-4">
            {loading ? (
              <div className="flex justify-center py-16">
                <div className="w-5 h-5 rounded-full border-2 border-zinc-900 border-t-transparent animate-spin" />
              </div>
            ) : (
              <div
                ref={timelineRef}
                className="relative select-none cursor-crosshair mt-2"
                style={{ height: TIMELINE_HEIGHT + 60 }}
                onMouseDown={handleMouseDown}
                onTouchStart={handleTimelineTouchStart}
                onTouchEnd={handleTimelineTouchEnd}
              >
                {/* Hour rows */}
                {HOURS.map(h => (
                  <div key={h} className="absolute left-0 right-0 pointer-events-none" style={{ top: (h - HOUR_START) * HOUR_HEIGHT, height: HOUR_HEIGHT }}>
                    <div className="absolute left-0 w-14 flex justify-center" style={{ top: -7 }}>
                      <span className="text-[11px] font-medium text-zinc-400 tnum">{String(h).padStart(2, '0')}:00</span>
                    </div>
                    <div className="absolute left-14 right-0" style={{ borderTop: '1px solid #EBEBEE' }} />
                    {[1, 2, 3].map(q => (
                      <div
                        key={q}
                        className="absolute left-14 right-0"
                        style={{
                          top: (HOUR_HEIGHT / 4) * q,
                          borderTop: q === 2 ? '1px dashed #EBEBEE' : '1px solid #FAFAFA',
                        }}
                      />
                    ))}
                  </div>
                ))}
                <div className="absolute left-14 right-0 pointer-events-none" style={{ top: TIMELINE_HEIGHT, borderTop: '1px solid #EBEBEE' }} />

                {/* Current time indicator — only for today */}
                {isToday(selectedDate) && (() => {
                  const now = new Date()
                  const y = timeToY(`${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`)
                  return (
                    <div className="absolute left-0 right-0 z-20 pointer-events-none flex items-center" style={{ top: y }}>
                      <div className="w-2.5 h-2.5 rounded-full bg-red-500 flex-shrink-0 ring-2 ring-white" style={{ marginLeft: 55 }} />
                      <div className="flex-1 h-[1.5px] bg-red-500 mr-2" />
                    </div>
                  )
                })()}

                {/* Bookings — absolutely positioned by time */}
                {bookings.filter(booking => !!booking.time).map(booking => {
                  const top = timeToY(booking.time!.slice(0, 5))
                  const height = Math.max(durationToHeight(booking.duration_minutes ?? 60), 28)
                  const isCancelled = booking.status === 'cancelled'
                  const isCompleted = booking.status === 'completed'
                  const { col, total } = bookingLayout.get(booking.id) ?? { col: 0, total: 1 }
                  const avail = '(100% - 68px)'
                  const leftStyle: string | number = total <= 1 ? 60 : `calc(60px + ${col / total} * ${avail}${col > 0 ? ' + 1px' : ''})`
                  const rightStyle: string | number = total <= 1 ? 8 : `calc(8px + ${(total - col - 1) / total} * ${avail}${col < total - 1 ? ' + 1px' : ''})`
                  const svcNames = booking.services?.length ? booking.services.map(s => s.name).join(', ') : booking.service?.name
                  return (
                    <div
                      key={booking.id}
                      data-booking="true"
                      className="absolute z-10 cursor-pointer active:opacity-75 md:hover:brightness-[0.98]"
                      style={{
                        top: top + 1,
                        height: height - 2,
                        left: leftStyle,
                        right: rightStyle,
                        background: isCancelled ? '#F4F4F5' : isCompleted ? '#ECFDF5' : '#D6E6FF',
                        borderLeft: `3px solid ${isCancelled ? '#D4D4D8' : isCompleted ? '#34D399' : '#6F8FCB'}`,
                        borderRadius: 10,
                        overflow: 'hidden',
                      }}
                      onClick={() => router.push(`/bookings/${booking.id}`)}
                    >
                      <div className="px-2 py-1">
                        <div className="flex items-start justify-between gap-1">
                          <div className="min-w-0 flex-1">
                            <p className={`text-[12px] font-bold leading-tight truncate ${isCancelled ? 'text-zinc-400 line-through' : isCompleted ? 'text-emerald-900' : 'text-accent-ink'}`}>
                              {booking.customer?.name}
                            </p>
                            {height > 32 && (
                              <p className={`text-[11px] truncate ${isCancelled ? 'text-zinc-400' : isCompleted ? 'text-emerald-700' : 'text-accent-ink/70'}`}>
                                {svcNames}
                              </p>
                            )}
                          </div>
                          {isCompleted && height > 28 && (
                            <span className="text-[9.5px] font-semibold text-emerald-700 bg-white/70 px-1.5 py-0.5 rounded-full flex-shrink-0">Selesai</span>
                          )}
                          {isCancelled && height > 28 && (
                            <span className="text-[9.5px] font-semibold text-zinc-400 bg-white/70 px-1.5 py-0.5 rounded-full flex-shrink-0">Batal</span>
                          )}
                        </div>
                        {height >= 48 && (
                          <p className={`text-[10.5px] mt-0.5 tnum ${isCancelled ? 'text-zinc-400' : isCompleted ? 'text-emerald-700/80' : 'text-accent-ink/55'}`}>
                            {booking.time!.slice(0, 5)} · {booking.duration_minutes ?? 60} mnt
                          </p>
                        )}
                      </div>
                    </div>
                  )
                })}

                {/* Drag preview */}
                {dragState && dragHeight > 16 && (() => {
                  const endTime = yToTime(dragState.endY)
                  const [sh, sm] = dragState.startTime.split(':').map(Number)
                  const [eh, em] = endTime.split(':').map(Number)
                  const dur = (eh * 60 + em) - (sh * 60 + sm)
                  const durLabel = dur < 60 ? `${dur} mnt` : dur % 60 === 0 ? `${dur / 60} jam` : `${Math.floor(dur / 60)} jam ${dur % 60} mnt`
                  return (
                    <div
                      className="absolute z-20 pointer-events-none"
                      style={{
                        top: dragState.startY,
                        height: dragHeight,
                        left: 60,
                        right: 8,
                        background: 'rgba(214,230,255,0.6)',
                        border: '2px solid #A9C6FA',
                        borderRadius: 10,
                      }}
                    >
                      <div className="px-2 py-1">
                        <p className="text-[12px] font-bold text-accent-ink tnum">{dragState.startTime} → {endTime}</p>
                        {dragHeight > 36 && <p className="text-[10.5px] text-accent-ink/70">{durLabel}</p>}
                      </div>
                    </div>
                  )
                })()}
              </div>
            )}
          </div>
        </div>

        {/* Month view (phones and small tablets) */}
        <div className={`${view === 'month' ? 'block' : 'hidden'} lg:hidden flex-1 overflow-y-auto`}>
          <div className="px-5 md:px-8 pt-2 md:max-w-xl">
            {monthNav}
            {monthGrid}

            <div className="mt-5 pt-4 border-t border-zinc-100">
              <h3 className="text-[14px] font-bold text-zinc-900 mb-3 capitalize">
                {format(selectedDate, 'EEEE, d MMMM yyyy', { locale: id })}
              </h3>
              {loading ? (
                <div className="flex justify-center py-8">
                  <div className="w-5 h-5 rounded-full border-2 border-zinc-900 border-t-transparent animate-spin" />
                </div>
              ) : activeCount === 0 ? (
                <p className="text-sm text-zinc-400 text-center py-8">Tidak ada janji di tanggal ini</p>
              ) : (
                <div className="space-y-2.5 pb-28 md:pb-10">
                  {bookings.filter(b => b.status !== 'cancelled').map(booking => (
                    <button
                      key={booking.id}
                      onClick={() => router.push(`/bookings/${booking.id}`)}
                      className="w-full flex items-center gap-3.5 p-3.5 rounded-[20px] border border-zinc-200/80 bg-white active:bg-zinc-50 text-left"
                    >
                      <div className="w-12 flex-shrink-0 text-center">
                        <span className="text-[15px] font-bold text-zinc-900 tnum">{booking.time?.slice(0, 5) ?? '—'}</span>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-[15px] font-bold text-zinc-900 truncate">{booking.customer?.name}</p>
                        <p className="text-[12.5px] text-zinc-500 truncate">
                          {booking.services?.length ? booking.services.map(s => s.name).join(', ') : booking.service?.name}
                          {booking.duration_minutes ? ` · ${booking.duration_minutes} mnt` : ''}
                        </p>
                      </div>
                      {booking.status === 'completed' && (
                        <span className="flex-shrink-0 text-[10.5px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700">Selesai</span>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <BottomNav active="calendar" />
    </div>
  )
}

export default function CalendarPage() {
  return (
    <Suspense>
      <CalendarContent />
    </Suspense>
  )
}

