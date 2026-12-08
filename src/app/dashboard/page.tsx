'use client'

import { useState, useEffect, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { format, subMonths, addMonths, parseISO } from 'date-fns'
import { id } from 'date-fns/locale'
import type { BookingWithRelations, CustomerPackage } from '@/types'
import BottomNav from '@/components/BottomNav'
import { BackIcon } from '@/components/icons'
import BranchTag from '@/components/BranchTag'
import Image from 'next/image'

const CORRECT_PIN = '020422'

function formatPrice(p: number) {
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(p)
}

function formatShort(p: number) {
  if (p >= 1_000_000_000) return `${(p / 1_000_000_000).toFixed(1).replace(/\.0$/, '')}M`
  if (p >= 1_000_000) return `${(p / 1_000_000).toFixed(1).replace(/\.0$/, '')}jt`
  if (p >= 1_000) return `${Math.round(p / 1_000)}rb`
  return p.toString()
}

function bookingTotal(b: BookingWithRelations): number {
  const svcList = b.services?.length ? b.services : b.service ? [b.service] : []
  return b.custom_price ?? svcList.reduce((s, x) => s + x.price, 0)
}

export default function DashboardPage() {
  const router = useRouter()
  const [pin, setPin] = useState('')
  const [unlocked, setUnlocked] = useState(false)
  const [shake, setShake] = useState(false)

  const [bookings, setBookings] = useState<BookingWithRelations[]>([])
  const [pkgPurchases, setPkgPurchases] = useState<CustomerPackage[]>([])
  const [loading, setLoading] = useState(true)

  const now = new Date()
  const [selectedMonth, setSelectedMonth] = useState(format(now, 'yyyy-MM'))
  const [txnExpanded, setTxnExpanded] = useState(false)

  async function fetchData() {
    const [b, p] = await Promise.all([
      fetch('/api/bookings').then(r => r.ok ? r.json() : []),
      fetch('/api/customer-packages').then(r => r.ok ? r.json() : []),
    ])
    setBookings(b)
    setPkgPurchases(p)
    setLoading(false)
  }

  useEffect(() => {
    if (!unlocked) return
    fetchData()
  }, [unlocked])

  useEffect(() => {
    if (!unlocked) return
    function onVisible() {
      if (document.visibilityState === 'visible') fetchData()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [unlocked])

  function handleDigit(d: string) {
    if (pin.length >= 6) return
    const next = pin + d
    setPin(next)
    if (next.length === 6) {
      if (next === CORRECT_PIN) {
        setTimeout(() => setUnlocked(true), 150)
      } else {
        setShake(true)
        setTimeout(() => { setPin(''); setShake(false) }, 600)
      }
    }
  }

  function handleDelete() { setPin(p => p.slice(0, -1)) }

  function prevMonth() {
    const d = subMonths(new Date(selectedMonth + '-01'), 1)
    setSelectedMonth(format(d, 'yyyy-MM'))
    setTxnExpanded(false)
  }

  function nextMonth() {
    const d = addMonths(new Date(selectedMonth + '-01'), 1)
    if (d <= now) { setSelectedMonth(format(d, 'yyyy-MM')); setTxnExpanded(false) }
  }

  const isCurrentMonth = selectedMonth === format(now, 'yyyy-MM')

  const trendMonths = useMemo(() =>
    Array.from({ length: 6 }, (_, i) => format(subMonths(now, 5 - i), 'yyyy-MM')),
  [])

  function monthRevenue(m: string) {
    const bookingRev = bookings
      .filter(b => b.status === 'completed' && b.date?.startsWith(m))
      .reduce((sum, b) => sum + bookingTotal(b), 0)
    const pkgRev = pkgPurchases
      .filter(p => p.purchased_at.startsWith(m) && p.status !== 'cancelled')
      .reduce((sum, p) => sum + p.paid_price, 0)
    return bookingRev + pkgRev
  }

  const trendData = useMemo(() =>
    trendMonths.map(m => ({ month: m, revenue: monthRevenue(m) })),
    [trendMonths, bookings, pkgPurchases]
  )

  const maxTrend = Math.max(...trendData.map(d => d.revenue), 1)

  // All-time total
  const allTimeRev = useMemo(() => {
    const bRev = bookings.filter(b => b.status === 'completed').reduce((sum, b) => sum + bookingTotal(b), 0)
    const pRev = pkgPurchases.filter(p => p.status !== 'cancelled').reduce((sum, p) => sum + p.paid_price, 0)
    return bRev + pRev
  }, [bookings, pkgPurchases])

  const metrics = useMemo(() => {
    const completed = bookings.filter(b => b.status === 'completed' && b.date?.startsWith(selectedMonth))
    const confirmed = bookings.filter(b => b.status === 'confirmed' && b.date?.startsWith(selectedMonth))
    const cancelled = bookings.filter(b => b.status === 'cancelled' && b.date?.startsWith(selectedMonth))
    const monthPkgs = pkgPurchases.filter(p => p.purchased_at.startsWith(selectedMonth) && p.status !== 'cancelled')

    const bookingRev = completed.reduce((sum, b) => sum + bookingTotal(b), 0)
    const pkgRev = monthPkgs.reduce((sum, p) => sum + p.paid_price, 0)
    const totalRev = bookingRev + pkgRev
    const avg = completed.length > 0 ? Math.round(bookingRev / completed.length) : 0
    const totalBooked = completed.length + cancelled.length
    const cancelRate = totalBooked > 0 ? Math.round((cancelled.length / totalBooked) * 100) : 0

    // MoM comparison
    const prevMonthStr = format(subMonths(new Date(selectedMonth + '-01'), 1), 'yyyy-MM')
    const prevRev = monthRevenue(prevMonthStr)
    const momGrowth = prevRev > 0 ? Math.round(((totalRev - prevRev) / prevRev) * 100) : null

    // Outstanding DP
    const outstanding = bookings.filter(b => b.dp_amount > 0 && b.status !== 'completed' && b.status !== 'cancelled')
    const outstandingTotal = outstanding.reduce((sum, b) => sum + (bookingTotal(b) - b.dp_amount), 0)

    // Service breakdown — keyed by service id, because the men's and women's
    // versions of a service share the same name ("Underarms" ×2).
    const svcMap: Record<string, { id: string; name: string; gender: string; count: number; revenue: number }> = {}
    for (const b of completed) {
      const svcList = b.services?.length ? b.services : b.service ? [b.service] : []
      for (const s of svcList) {
        if (!svcMap[s.id]) svcMap[s.id] = { id: s.id, name: s.name, gender: s.gender_target, count: 0, revenue: 0 }
        svcMap[s.id].count++
        svcMap[s.id].revenue += s.price
      }
    }
    const svcAll = Object.values(svcMap).sort((a, b) => b.count - a.count || b.revenue - a.revenue)
    const svcBreakdown = svcAll.slice(0, 10)
    const svcTotal = svcAll.length
    const maxSvcCount = Math.max(...svcBreakdown.map(s => s.count), 1)

    return {
      totalRev, bookingRev, pkgRev, avg,
      completedCount: completed.length,
      confirmedCount: confirmed.length,
      cancelledCount: cancelled.length,
      cancelRate,
      pkgCount: monthPkgs.length,
      outstanding, outstandingTotal,
      svcBreakdown, svcTotal, maxSvcCount,
      momGrowth, prevRev,
    }
  }, [bookings, pkgPurchases, selectedMonth])

  // A booking's linked package should render merged into the booking's
  // entry instead of appearing as its own transaction, but only within the
  // month where the purchase itself happened — a package bought this month
  // for a visit scheduled next month shouldn't vanish from this month's
  // history just because that future visit later gets marked completed.
  const pkgById = useMemo(() => new Map(pkgPurchases.map(p => [p.id, p])), [pkgPurchases])

  // Combined transaction list for selected month, newest first
  const transactions = useMemo(() => {
    const bookingTxns = bookings
      .filter(b => b.status === 'completed' && b.date?.startsWith(selectedMonth))
      .map(b => {
        const linkedPkg = b.linked_package && pkgById.get(b.linked_package.id)?.purchased_at.startsWith(selectedMonth)
          ? b.linked_package
          : null
        const svcLabel = (b.services?.length ? b.services.map(s => s.name).join(', ') : b.service?.name) ?? 'Layanan'
        const label = linkedPkg ? `${svcLabel} + Beli Paket: ${linkedPkg.package_name}` : svcLabel
        return {
          id: b.id,
          type: 'booking' as const,
          customerName: b.customer?.name ?? '—',
          label,
          amount: bookingTotal(b) + (linkedPkg?.paid_price ?? 0),
          date: b.date!,
          sortKey: b.date! + (b.time ?? '99:99'),
        }
      })
    const mergedPackageIds = new Set(
      bookings
        .filter(b => b.status === 'completed' && b.date?.startsWith(selectedMonth) && b.linked_package
          && pkgById.get(b.linked_package.id)?.purchased_at.startsWith(selectedMonth))
        .map(b => b.linked_package!.id)
    )
    const pkgTxns = pkgPurchases
      .filter(p => p.purchased_at.startsWith(selectedMonth) && p.status !== 'cancelled' && !mergedPackageIds.has(p.id))
      .map(p => ({
        id: p.id,
        type: 'package' as const,
        customerName: p.customer?.name ?? '—',
        label: p.package_name,
        amount: p.paid_price,
        date: p.purchased_at.slice(0, 10),
        sortKey: p.purchased_at,
      }))
    return [...bookingTxns, ...pkgTxns].sort((a, b) => b.sortKey.localeCompare(a.sortKey))
  }, [bookings, pkgPurchases, selectedMonth, pkgById])

  const TXN_PREVIEW = 5
  const visibleTxns = txnExpanded ? transactions : transactions.slice(0, TXN_PREVIEW)

  const monthLabel = format(new Date(selectedMonth + '-01'), 'MMMM yyyy', { locale: id })

  // ── PIN screen ──────────────────────────────────────────────────────────────
  if (!unlocked) {
    const keys = ['1','2','3','4','5','6','7','8','9','','0','⌫']
    return (
      <div className="flex flex-col items-center justify-center h-[100dvh] bg-[#09090B]">
        <div className="flex flex-col items-center gap-9 w-full max-w-xs px-6">
          <Image src="/brand/logo-white.png" alt="Loome" width={900} height={292} priority className="h-9 w-auto opacity-95" />
          <div className="text-center">
            <h1 className="text-white text-[22px] font-extrabold tracking-tight">Ringkasan Bisnis</h1>
            <p className="text-white/45 text-sm mt-1">Masukkan PIN untuk melanjutkan</p>
          </div>
          <div className={`flex gap-4 ${shake ? 'animate-bounce' : ''}`}>
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="w-3.5 h-3.5 rounded-full transition-all duration-150"
                style={{ background: i < pin.length ? '#D6E6FF' : 'rgba(255,255,255,0.16)' }} />
            ))}
          </div>
          <div className="grid grid-cols-3 gap-3 w-full">
            {keys.map((k, i) => {
              if (k === '') return <div key={i} />
              if (k === '⌫') return (
                <button key={i} onClick={handleDelete} aria-label="Hapus"
                  className="h-16 rounded-[22px] flex items-center justify-center text-white/70 active:bg-white/10 transition-colors">
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M12 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2M3 12l6.414 6.414a2 2 0 001.414.586H19a2 2 0 002-2V7a2 2 0 00-2-2h-8.172a2 2 0 00-1.414.586L3 12z" />
                  </svg>
                </button>
              )
              return (
                <button key={i} onClick={() => handleDigit(k)}
                  className="h-16 rounded-[22px] bg-white/[0.08] text-white text-[26px] font-medium tnum active:bg-white/20 transition-colors">
                  {k}
                </button>
              )
            })}
          </div>
          <button onClick={() => router.back()} className="text-white/40 text-sm font-medium active:text-white/70">Kembali</button>
        </div>
      </div>
    )
  }

  const card = 'bg-white rounded-[22px] border border-zinc-200/70'
  const svcColors = ['#0B1B3A', '#3B5B9A', '#6F8FCB', '#A9C6FA', '#D6E6FF']

  // ── Dashboard ───────────────────────────────────────────────────────────────
  return (
    <div className="flex flex-col h-[100dvh] bg-zinc-50">
      <header className="flex-shrink-0 px-5 md:px-8 pt-5 md:pt-8 pb-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <h1 className="page-title">Ringkasan</h1>
            <BranchTag />
          </div>
          <div className="flex items-center gap-1.5">
            <a
              href={`/api/export/revenue?month=${selectedMonth}`}
              className="w-9 h-9 rounded-full bg-white border border-zinc-200 flex items-center justify-center text-zinc-700 active:bg-zinc-100 md:hover:bg-zinc-100"
              aria-label="Export revenue"
              title="Export"
            >
              <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5 5 5-5M12 15V3" />
              </svg>
            </a>
            <button
              onClick={() => setUnlocked(false)}
              className="w-9 h-9 rounded-full bg-white border border-zinc-200 flex items-center justify-center text-zinc-700 active:bg-zinc-100 md:hover:bg-zinc-100"
              aria-label="Kunci"
              title="Kunci"
            >
              <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
              </svg>
            </button>
          </div>
        </div>
        <div className="mt-4 md:max-w-xs flex items-center justify-between bg-white border border-zinc-200/80 rounded-full h-10 px-1">
          <button onClick={prevMonth} aria-label="Bulan sebelumnya" className="w-8 h-8 rounded-full flex items-center justify-center text-zinc-500 active:bg-zinc-100">
            <BackIcon className="w-4 h-4" strokeWidth={2.2} />
          </button>
          <span className="text-[13.5px] font-bold text-zinc-900 capitalize">{monthLabel}</span>
          <button onClick={nextMonth} disabled={isCurrentMonth} aria-label="Bulan berikutnya" className="w-8 h-8 rounded-full flex items-center justify-center text-zinc-500 active:bg-zinc-100 disabled:text-zinc-300">
            <BackIcon className="w-4 h-4 rotate-180" strokeWidth={2.2} />
          </button>
        </div>
      </header>

      {loading ? (
        <div className="flex-1 flex items-center justify-center">
          <div className="w-6 h-6 rounded-full border-2 border-zinc-900 border-t-transparent animate-spin" />
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto pb-28 md:pb-12">
          <div className="px-5 md:px-8 pt-1 max-w-6xl grid grid-cols-1 gap-2.5 md:gap-4 md:grid-cols-2 items-start">

          {/* Left column */}
          <div className="space-y-2.5 md:space-y-4">
          {/* Hero revenue card */}
          <div className="rounded-[26px] bg-accent text-accent-ink p-5 md:p-6">
            <div className="flex items-start justify-between gap-3">
              <p className="text-[11px] font-semibold tracking-[0.14em] uppercase text-accent-ink/55">
                Pendapatan {format(new Date(selectedMonth + '-01'), 'MMM yyyy', { locale: id })}
              </p>
              {metrics.momGrowth !== null && (
                <span className={`flex-shrink-0 text-[11px] font-bold px-2 py-1 rounded-full bg-white/80 ${metrics.momGrowth >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>
                  {metrics.momGrowth >= 0 ? '+' : ''}{metrics.momGrowth}% vs {format(subMonths(new Date(selectedMonth + '-01'), 1), 'MMM', { locale: id })}
                </span>
              )}
            </div>
            <p className="text-[40px] md:text-[44px] font-extrabold tracking-tight leading-none mt-2 tnum">{formatShort(metrics.totalRev)}</p>
            <p className="text-[12px] text-accent-ink/50 mt-1 tnum">{formatPrice(metrics.totalRev)}</p>

            {/* Revenue split */}
            {metrics.totalRev > 0 && (
              <div className="mt-4">
                <div className="flex h-1.5 rounded-full overflow-hidden gap-0.5">
                  <div className="rounded-full bg-accent-ink transition-all"
                    style={{ width: `${Math.round((metrics.bookingRev / metrics.totalRev) * 100)}%` }} />
                  <div className="rounded-full bg-accent-ink/20 transition-all"
                    style={{ width: `${Math.round((metrics.pkgRev / metrics.totalRev) * 100)}%` }} />
                </div>
                <div className="flex justify-between mt-1.5 text-[10.5px] text-accent-ink/55 tnum">
                  <p>Kunjungan {Math.round((metrics.bookingRev / metrics.totalRev) * 100)}%</p>
                  <p>Paket {Math.round((metrics.pkgRev / metrics.totalRev) * 100)}%</p>
                </div>
              </div>
            )}

            <div className="grid grid-cols-3 mt-4 pt-4 border-t border-accent-ink/10">
              <div>
                <p className="text-[11px] text-accent-ink/55">Kunjungan</p>
                <p className="text-[14px] font-bold mt-0.5 tnum">{formatShort(metrics.bookingRev)}</p>
              </div>
              <div>
                <p className="text-[11px] text-accent-ink/55">Paket</p>
                <p className="text-[14px] font-bold mt-0.5 tnum">{formatShort(metrics.pkgRev)}</p>
              </div>
              <div>
                <p className="text-[11px] text-accent-ink/55">Rata-rata</p>
                <p className="text-[14px] font-bold mt-0.5 tnum">{formatShort(metrics.avg)}</p>
              </div>
            </div>

            {/* All-time total */}
            <div className="flex items-center justify-between mt-4 pt-3 border-t border-accent-ink/10">
              <p className="text-[11px] text-accent-ink/55">Total semua waktu</p>
              <p className="text-[13px] font-bold tnum">{formatShort(allTimeRev)}</p>
            </div>
          </div>

          {/* Stat tiles — 2x2 */}
          <div className="grid grid-cols-2 gap-2.5 md:gap-3">
            <div className={`${card} p-4`}>
              <p className="text-[26px] font-extrabold text-zinc-900 tnum leading-none">{metrics.completedCount}</p>
              <p className="text-[12px] text-zinc-500 mt-1.5">Kunjungan selesai</p>
            </div>
            <div className={`${card} p-4`}>
              <p className="text-[26px] font-extrabold text-zinc-900 tnum leading-none">{metrics.confirmedCount}</p>
              <p className="text-[12px] text-zinc-500 mt-1.5">Mendatang</p>
            </div>
            <div className={`${card} p-4`}>
              <p className="text-[26px] font-extrabold text-zinc-900 tnum leading-none">
                {metrics.cancelledCount}
                {metrics.cancelRate > 0 && (
                  <span className="ml-1.5 text-[13px] font-semibold text-red-500">{metrics.cancelRate}%</span>
                )}
              </p>
              <p className="text-[12px] text-zinc-500 mt-1.5">Dibatalkan</p>
            </div>
            <div className={`${card} p-4`}>
              <p className="text-[26px] font-extrabold text-zinc-900 tnum leading-none">{metrics.pkgCount}</p>
              <p className="text-[12px] text-zinc-500 mt-1.5">Paket terjual</p>
            </div>
          </div>

          {/* Outstanding DP alert */}
          {metrics.outstanding.length > 0 && (
            <div className="p-4 rounded-[22px] bg-amber-50 border border-amber-200/70">
              <div className="flex items-center gap-2 mb-2.5">
                <svg className="w-4 h-4 text-amber-500 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <p className="text-[13.5px] font-bold text-amber-800">
                  {metrics.outstanding.length} tagihan sisa · <span className="tnum">{formatShort(metrics.outstandingTotal)}</span>
                </p>
              </div>
              <div className="space-y-1.5">
                {metrics.outstanding.slice(0, 3).map(b => (
                  <div key={b.id} className="flex justify-between items-center text-[12.5px]">
                    <span className="text-amber-800 font-medium truncate pr-3">{b.customer?.name}</span>
                    <span className="text-amber-700 font-semibold tnum flex-shrink-0">{formatPrice(bookingTotal(b) - b.dp_amount)}</span>
                  </div>
                ))}
                {metrics.outstanding.length > 3 && (
                  <p className="text-[12px] text-amber-600">+{metrics.outstanding.length - 3} lainnya</p>
                )}
              </div>
            </div>
          )}
          </div>

          {/* Right column */}
          <div className="space-y-2.5 md:space-y-4">
          {/* 6-month trend */}
          <div className={`${card} p-4 md:p-5`}>
            <div className="flex items-baseline justify-between">
              <p className="text-[14px] font-bold text-zinc-900">Tren 6 bulan</p>
              <p className="text-[11.5px] text-zinc-400 tnum">Total {formatShort(trendData.reduce((s, d) => s + d.revenue, 0))}</p>
            </div>
            <div className="flex items-end gap-2 h-32 md:h-40 mt-3">
              {trendData.map(({ month, revenue }) => {
                const isSelected = month === selectedMonth
                const label = format(new Date(month + '-01'), 'MMM', { locale: id })
                const pct = revenue > 0 ? Math.max((revenue / maxTrend) * 100, 6) : 6
                return (
                  <button key={month} onClick={() => { setSelectedMonth(month); setTxnExpanded(false) }}
                    className="flex-1 flex flex-col items-center justify-end h-full gap-1.5 group">
                    <span className={`text-[9.5px] font-semibold tnum ${isSelected ? 'text-accent-ink' : 'text-zinc-400'}`}>
                      {formatShort(revenue)}
                    </span>
                    <div className="w-full flex-1 flex items-end">
                      <div
                        className={`w-full rounded-lg transition-all ${isSelected ? '' : 'bg-zinc-200 group-active:bg-zinc-300 md:group-hover:bg-zinc-300'}`}
                        style={{ height: `${pct}%`, background: isSelected ? '#A9C6FA' : undefined }}
                      />
                    </div>
                    <span className={`text-[10.5px] capitalize ${isSelected ? 'font-bold text-accent-ink' : 'font-semibold text-zinc-400'}`}>
                      {label}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          </div>

          {/* Combined transaction list */}
          {transactions.length > 0 && (
            <div className={`${card} p-4 md:p-5 md:col-span-2`}>
              <div className="flex items-baseline justify-between mb-1">
                <p className="text-[14px] font-bold text-zinc-900">Riwayat transaksi</p>
                <span className="text-[11.5px] text-zinc-400 tnum">{transactions.length} transaksi</span>
              </div>
              <div className="md:grid md:grid-cols-2 md:gap-x-8">
                {visibleTxns.map(txn => (
                  <div key={txn.id} className="flex items-center gap-3 py-3 border-b border-zinc-100 last:border-b-0 md:[&:nth-last-child(2):nth-child(odd)]:border-b-0">
                    <span className={`flex-shrink-0 text-[10.5px] font-bold px-2 py-0.5 rounded-full ${txn.type === 'booking' ? 'bg-accent text-accent-ink' : 'bg-violet-100 text-violet-700'}`}>
                      {txn.type === 'booking' ? 'Janji' : 'Paket'}
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="text-[14px] font-semibold text-zinc-900 truncate">{txn.customerName}</p>
                      <p className="text-[12px] text-zinc-500 truncate">{txn.label}</p>
                    </div>
                    <div className="flex-shrink-0 text-right">
                      <p className="text-[14px] font-bold text-zinc-900 tnum">{formatShort(txn.amount)}</p>
                      <p className="text-[10.5px] text-zinc-400">
                        {format(parseISO(txn.date), 'd MMM', { locale: id })}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
              {transactions.length > TXN_PREVIEW && (
                <button
                  onClick={() => setTxnExpanded(v => !v)}
                  className="mt-2 w-full h-10 rounded-2xl bg-zinc-50 text-[12.5px] text-zinc-600 font-semibold active:bg-zinc-100 md:hover:bg-zinc-100 flex items-center justify-center gap-1"
                >
                  {txnExpanded
                    ? <>Sembunyikan <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M5 15l7-7 7 7" /></svg></>
                    : <>+{transactions.length - TXN_PREVIEW} transaksi lainnya <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M19 9l-7 7-7-7" /></svg></>
                  }
                </button>
              )}
            </div>
          )}

          {/* Top 10 services */}
          {metrics.svcBreakdown.length > 0 && (
            <div className={`${card} p-4 md:p-5 md:col-span-2`}>
              <div className="flex items-baseline justify-between mb-3.5">
                <p className="text-[14px] font-bold text-zinc-900">Top {metrics.svcBreakdown.length} layanan</p>
                <span className="text-[11.5px] text-zinc-400 tnum">dari {metrics.svcTotal} layanan</span>
              </div>
              <div className="space-y-3.5 md:space-y-0 md:grid md:grid-cols-2 md:gap-x-8 md:gap-y-3.5">
                {metrics.svcBreakdown.map((s, i) => {
                  const barWidth = Math.round((s.count / metrics.maxSvcCount) * 100)
                  const color = svcColors[Math.min(i, svcColors.length - 1)]
                  const genderLabel = s.gender === 'male' ? 'Pria' : s.gender === 'female' ? 'Wanita' : null
                  return (
                    <div key={s.id}>
                      <div className="flex justify-between items-center mb-1.5 gap-3">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-5 flex-shrink-0 text-[12px] font-bold text-zinc-400 tnum">{i + 1}</span>
                          <span className="text-[13.5px] font-semibold text-zinc-800 truncate">{s.name}</span>
                          {genderLabel && (
                            <span className={`flex-shrink-0 text-[10px] font-bold px-1.5 py-0.5 rounded-full ${s.gender === 'male' ? 'bg-sky-50 text-sky-600' : 'bg-rose-50 text-rose-500'}`}>
                              {genderLabel}
                            </span>
                          )}
                        </div>
                        <div className="text-right flex-shrink-0 tnum">
                          <span className="text-[12px] font-bold text-zinc-700">{s.count}x</span>
                          <span className="text-[12px] text-zinc-400 ml-2">{formatShort(s.revenue)}</span>
                        </div>
                      </div>
                      <div className="ml-7 h-2 bg-zinc-100 rounded-full overflow-hidden">
                        <div className="h-full rounded-full transition-all" style={{ width: `${barWidth}%`, background: color }} />
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* Empty state */}
          {metrics.completedCount === 0 && metrics.pkgCount === 0 && (
            <div className="md:col-span-2 flex flex-col items-center py-16 text-zinc-400 gap-3">
              <div className="w-14 h-14 rounded-2xl bg-zinc-100 flex items-center justify-center">
                <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.6} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
                </svg>
              </div>
              <p className="text-sm font-medium">Belum ada data untuk {monthLabel}</p>
            </div>
          )}
          </div>
        </div>
      )}

      <BottomNav active="dashboard" />
    </div>
  )
}
