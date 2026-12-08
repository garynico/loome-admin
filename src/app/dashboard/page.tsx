'use client'

import { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { format, subMonths, addMonths, parseISO } from 'date-fns'
import { id } from 'date-fns/locale'
import BottomNav from '@/components/BottomNav'
import { BackIcon } from '@/components/icons'
import BranchTag from '@/components/BranchTag'
import Image from 'next/image'
import { PIN_HEADER } from '@/lib/pin-header'

function formatPrice(p: number) {
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(p)
}

function formatShort(p: number) {
  if (p >= 1_000_000_000) return `${(p / 1_000_000_000).toFixed(1).replace(/\.0$/, '')}M`
  if (p >= 1_000_000) return `${(p / 1_000_000).toFixed(1).replace(/\.0$/, '')}jt`
  if (p >= 1_000) return `${Math.round(p / 1_000)}rb`
  return p.toString()
}

type Txn = { id: string; type: 'booking' | 'package'; customerName: string; label: string; amount: number; date: string }

type MonthData = {
  month: string
  totalRev: number; bookingRev: number; pkgRev: number; avg: number
  completedCount: number; confirmedCount: number; cancelledCount: number; cancelRate: number
  pkgCount: number
  momGrowth: number | null
  svcTop: { id: string; name: string; gender: string; count: number; revenue: number }[]
  svcTotal: number
  transactions: Txn[]
}

type Overview = {
  trend: { month: string; revenue: number }[]
  allTimeRev: number
  outstanding: { count: number; total: number; top: { id: string; name: string; amount: number }[] }
}

async function getWithPin<T>(url: string, pin: string): Promise<T> {
  const res = await fetch(url, { headers: { [PIN_HEADER]: pin } })
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new Error(body.error ?? `Gagal memuat data (${res.status})`)
  }
  return res.json()
}

export default function DashboardPage() {
  const router = useRouter()
  const [pin, setPin] = useState('')
  // The PIN that the server accepted; sent along with every revenue request.
  const [unlockedPin, setUnlockedPin] = useState<string | null>(null)
  const [checkingPin, setCheckingPin] = useState(false)
  const [pinMsg, setPinMsg] = useState('')
  const [shake, setShake] = useState(false)

  // Revenue figures are added up on the server; the page only receives the
  // totals. Months already fetched are kept, so flipping back is instant.
  const [overview, setOverview] = useState<Overview | null>(null)
  const [months, setMonths] = useState<Record<string, MonthData>>({})
  const [loadError, setLoadError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [exporting, setExporting] = useState(false)
  const inFlight = useRef(new Set<string>())
  const lastLoad = useRef(0)
  const lastShown = useRef<MonthData | null>(null)

  const now = new Date()
  const currentMonth = format(now, 'yyyy-MM')
  const [selectedMonth, setSelectedMonth] = useState(currentMonth)
  const [txnExpanded, setTxnExpanded] = useState(false)

  useEffect(() => {
    if (!unlockedPin) return
    lastLoad.current = Date.now()
    setLoadError('')
    getWithPin<Overview>(`/api/dashboard/overview?current=${currentMonth}`, unlockedPin)
      .then(setOverview)
      .catch(e => setLoadError(e.message))
    // currentMonth only changes across midnight on the 1st; reloadKey covers it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unlockedPin, reloadKey])

  useEffect(() => {
    if (!unlockedPin || months[selectedMonth] || inFlight.current.has(selectedMonth)) return
    const month = selectedMonth
    inFlight.current.add(month)
    getWithPin<MonthData>(`/api/dashboard/month?month=${month}`, unlockedPin)
      .then(d => setMonths(prev => ({ ...prev, [month]: d })))
      .catch(e => setLoadError(e.message))
      .finally(() => inFlight.current.delete(month))
  }, [unlockedPin, selectedMonth, months])

  // Coming back to the app after a while: fetch fresh figures.
  useEffect(() => {
    if (!unlockedPin) return
    function onVisible() {
      if (document.visibilityState === 'visible' && Date.now() - lastLoad.current > 60_000) {
        setMonths({})
        setReloadKey(k => k + 1)
      }
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [unlockedPin])

  async function handleDigit(d: string) {
    if (pin.length >= 6 || checkingPin) return
    const next = pin + d
    setPin(next)
    setPinMsg('')
    if (next.length < 6) return
    setCheckingPin(true)
    const res = await fetch('/api/dashboard/unlock', { method: 'POST', headers: { [PIN_HEADER]: next } }).catch(() => null)
    setCheckingPin(false)
    if (res?.ok) {
      setUnlockedPin(next)
      return
    }
    if (!res) setPinMsg('Tidak ada koneksi. Coba lagi.')
    else if (res.status === 503) setPinMsg((await res.json().catch(() => ({}))).error ?? 'PIN belum diatur.')
    setShake(true)
    setTimeout(() => { setPin(''); setShake(false) }, 600)
  }

  function handleDelete() { setPin(p => p.slice(0, -1)) }

  function lock() {
    setUnlockedPin(null)
    setPin('')
    setOverview(null)
    setMonths({})
    lastShown.current = null
  }

  function retry() {
    setLoadError('')
    setMonths({})
    setReloadKey(k => k + 1)
  }

  async function exportRevenue() {
    if (!unlockedPin || exporting) return
    setExporting(true)
    try {
      const res = await fetch(`/api/export/revenue?month=${selectedMonth}`, { headers: { [PIN_HEADER]: unlockedPin } })
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? `status ${res.status}`)
      const blob = await res.blob()
      const name = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') ?? '')?.[1] ?? `Revenue ${selectedMonth}.xlsx`
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = name
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
    } catch (err) {
      alert('Gagal export: ' + (err instanceof Error ? err.message : String(err)))
    } finally {
      setExporting(false)
    }
  }

  function prevMonth() {
    const d = subMonths(new Date(selectedMonth + '-01'), 1)
    setSelectedMonth(format(d, 'yyyy-MM'))
    setTxnExpanded(false)
  }

  function nextMonth() {
    const d = addMonths(new Date(selectedMonth + '-01'), 1)
    if (d <= now) { setSelectedMonth(format(d, 'yyyy-MM')); setTxnExpanded(false) }
  }

  const isCurrentMonth = selectedMonth === currentMonth

  // While a newly chosen month loads, keep showing the last one (dimmed)
  // instead of flashing a spinner.
  const monthData = months[selectedMonth] ?? null
  if (monthData) lastShown.current = monthData
  const metrics = monthData ?? lastShown.current
  const monthLoading = !monthData

  const trendData = overview?.trend ?? []
  const maxTrend = Math.max(...trendData.map(d => d.revenue), 1)
  const maxSvcCount = Math.max(...(metrics?.svcTop ?? []).map(s => s.count), 1)

  const transactions = metrics?.transactions ?? []
  const TXN_PREVIEW = 5
  const visibleTxns = txnExpanded ? transactions : transactions.slice(0, TXN_PREVIEW)

  const monthLabel = format(new Date(selectedMonth + '-01'), 'MMMM yyyy', { locale: id })

  // ── PIN screen ──────────────────────────────────────────────────────────────
  if (!unlockedPin) {
    const keys = ['1','2','3','4','5','6','7','8','9','','0','⌫']
    return (
      <div className="flex flex-col items-center justify-center h-[100dvh] bg-[#09090B]">
        <div className="flex flex-col items-center gap-9 w-full max-w-xs px-6">
          <Image src="/brand/logo-white.png" alt="Loome" width={900} height={292} priority className="h-9 w-auto opacity-95" />
          <div className="text-center">
            <h1 className="text-white text-[22px] font-extrabold tracking-tight">Ringkasan Bisnis</h1>
            <p className="text-white/45 text-sm mt-1">{checkingPin ? 'Memeriksa PIN…' : 'Masukkan PIN untuk melanjutkan'}</p>
          </div>
          <div className={`flex gap-4 ${shake ? 'animate-bounce' : ''}`}>
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="w-3.5 h-3.5 rounded-full transition-all duration-150"
                style={{ background: i < pin.length ? '#D6E6FF' : 'rgba(255,255,255,0.16)' }} />
            ))}
          </div>
          {pinMsg && <p className="-mt-4 text-center text-[13px] font-medium text-red-300">{pinMsg}</p>}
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
            <button
              onClick={exportRevenue}
              disabled={exporting}
              className="w-9 h-9 rounded-full bg-white border border-zinc-200 flex items-center justify-center text-zinc-700 active:bg-zinc-100 md:hover:bg-zinc-100 disabled:opacity-50"
              aria-label="Export revenue"
              title="Export"
            >
              <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5 5 5-5M12 15V3" />
              </svg>
            </button>
            <button
              onClick={lock}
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

      {loadError && !(metrics && overview) ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-3 px-8 text-center">
          <p className="text-sm text-zinc-500">{loadError}</p>
          <button onClick={retry} className="h-10 px-5 rounded-full bg-zinc-900 text-white text-[13px] font-semibold">Coba lagi</button>
        </div>
      ) : !metrics || !overview ? (
        <div className="flex-1 flex items-center justify-center">
          <div className="w-6 h-6 rounded-full border-2 border-zinc-900 border-t-transparent animate-spin" />
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto pb-28 md:pb-12">
          <div className={`px-5 md:px-8 pt-1 max-w-6xl grid grid-cols-1 gap-2.5 md:gap-4 md:grid-cols-2 items-start transition-opacity ${monthLoading ? 'opacity-50 pointer-events-none' : ''}`}>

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
              <p className="text-[13px] font-bold tnum">{formatShort(overview.allTimeRev)}</p>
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
          {overview.outstanding.count > 0 && (
            <div className="p-4 rounded-[22px] bg-amber-50 border border-amber-200/70">
              <div className="flex items-center gap-2 mb-2.5">
                <svg className="w-4 h-4 text-amber-500 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <p className="text-[13.5px] font-bold text-amber-800">
                  {overview.outstanding.count} tagihan sisa · <span className="tnum">{formatShort(overview.outstanding.total)}</span>
                </p>
              </div>
              <div className="space-y-1.5">
                {overview.outstanding.top.map(o => (
                  <div key={o.id} className="flex justify-between items-center text-[12.5px]">
                    <span className="text-amber-800 font-medium truncate pr-3">{o.name}</span>
                    <span className="text-amber-700 font-semibold tnum flex-shrink-0">{formatPrice(o.amount)}</span>
                  </div>
                ))}
                {overview.outstanding.count > 3 && (
                  <p className="text-[12px] text-amber-600">+{overview.outstanding.count - 3} lainnya</p>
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
          {metrics.svcTop.length > 0 && (
            <div className={`${card} p-4 md:p-5 md:col-span-2`}>
              <div className="flex items-baseline justify-between mb-3.5">
                <p className="text-[14px] font-bold text-zinc-900">Top {metrics.svcTop.length} layanan</p>
                <span className="text-[11.5px] text-zinc-400 tnum">dari {metrics.svcTotal} layanan</span>
              </div>
              <div className="space-y-3.5 md:space-y-0 md:grid md:grid-cols-2 md:gap-x-8 md:gap-y-3.5">
                {metrics.svcTop.map((s, i) => {
                  const barWidth = Math.round((s.count / maxSvcCount) * 100)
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
