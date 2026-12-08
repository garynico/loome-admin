'use client'

import { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { format, parseISO, isToday, isTomorrow, addDays, subDays } from 'date-fns'
import { id } from 'date-fns/locale'
import { toPng } from 'html-to-image'
import type { BookingWithRelations, CustomerPackage } from '@/types'
import BottomNav from '@/components/BottomNav'
import { DashboardIcon, LogoutIcon, SearchIcon } from '@/components/icons'
import Image from 'next/image'
import BranchTag from '@/components/BranchTag'
import { MAPS_LINK } from '@/lib/branch'

const WA_PATH = 'M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z'

type Tab = 'all' | 'upcoming' | 'unscheduled' | 'completed' | 'cancelled' | 'packages'

type BookingCounts = { all: number; upcoming: number; unscheduled: number; completed: number; cancelled: number; history: number; older: number }

// Pesanan downloads the bookings still to do plus the last RECENT_DAYS days.
// Older history arrives OLDER_PAGE at a time via "Muat riwayat lebih lama";
// tab counts and search are answered by the server.
const RECENT_DAYS = 30
const OLDER_PAGE = 100

function formatPrice(price: number) {
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(price)
}

function formatCreatedAt(dateStr: string) {
  return format(parseISO(dateStr), 'd MMM, HH:mm', { locale: id })
}

const statusLabels: Record<string, string> = {
  confirmed: 'Konfirmasi',
  completed: 'Selesai',
  cancelled: 'Batal',
}

const statusColors: Record<string, { bg: string; text: string }> = {
  confirmed: { bg: '#D6E6FF', text: '#0B1B3A' },
  completed: { bg: '#ECFDF5', text: '#047857' },
  cancelled: { bg: '#FEF2F2', text: '#DC2626' },
}

export default function OrdersPage() {
  const router = useRouter()
  const [allBookings, setAllBookings] = useState<BookingWithRelations[]>([])
  const [allPurchases, setAllPurchases] = useState<CustomerPackage[]>([])
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<Tab>('all')
  const [riwayatExpanded, setRiwayatExpanded] = useState(false)
  const [pkgHistoryExpanded, setPkgHistoryExpanded] = useState(false)
  const [search, setSearch] = useState('')
  const [sinceStr] = useState(() => format(subDays(new Date(), RECENT_DAYS), 'yyyy-MM-dd'))
  const [counts, setCounts] = useState<BookingCounts | null>(null)
  const [olderLoaded, setOlderLoaded] = useState(0)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [searchResults, setSearchResults] = useState<BookingWithRelations[] | null>(null)
  const [searchCapped, setSearchCapped] = useState(0)
  const latestSearch = useRef('')
  const [showNotaPkg, setShowNotaPkg] = useState(false)
  const [notaPkg, setNotaPkg] = useState<CustomerPackage | null>(null)
  const [savingNotaPkg, setSavingNotaPkg] = useState(false)

  async function sendNotaPkgImage() {
    const node = document.getElementById('nota-pkg-print')
    if (!node || !notaPkg) return
    setSavingNotaPkg(true)
    try {
      const dataUrl = await toPng(node, { backgroundColor: '#ffffff', pixelRatio: 2 })
      const fileName = `nota-paket-${notaPkg.id.slice(-8).toUpperCase()}.png`
      const blob = await (await fetch(dataUrl)).blob()
      const file = new File([blob], fileName, { type: 'image/png' })
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: 'Nota Pembelian Paket',
          text: `Nota pembelian paket untuk ${notaPkg.customer?.name ?? ''}`,
        })
      } else {
        const link = document.createElement('a')
        link.download = fileName
        link.href = dataUrl
        link.click()
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return
      alert('Gagal mengirim nota: ' + (err instanceof Error ? err.message : String(err)))
    } finally {
      setSavingNotaPkg(false)
    }
  }

  async function handleLogout() {
    await fetch('/api/auth/logout', { method: 'POST' })
    router.push('/login')
  }

  const todayStr = format(new Date(), 'yyyy-MM-dd')
  const tomorrowStr = format(addDays(new Date(), 1), 'yyyy-MM-dd')
  const nowTimeStr = format(new Date(), 'HH:mm')

  async function cancelPackage(cpId: string, name: string) {
    if (!confirm(`Batalkan paket "${name}"? Paket akan dikeluarkan dari revenue.`)) return
    setAllPurchases(prev => prev.map(cp => cp.id === cpId ? { ...cp, status: 'cancelled' } : cp))
    const res = await fetch(`/api/customer-packages/${cpId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'cancelled' }),
    })
    if (!res.ok) {
      // Rollback optimistic update
      setAllPurchases(prev => prev.map(cp => cp.id === cpId ? { ...cp, status: 'active' } : cp))
      alert('Gagal membatalkan paket. Coba lagi.')
    }
  }

  async function expirePackage(cpId: string, name: string) {
    if (!confirm(`Tandai paket "${name}" sebagai kadaluarsa? Sesi yang tersisa tidak bisa dipakai lagi.`)) return
    setAllPurchases(prev => prev.map(cp => cp.id === cpId ? { ...cp, status: 'expired' } : cp))
    const res = await fetch(`/api/customer-packages/${cpId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'expired' }),
    })
    if (!res.ok) {
      setAllPurchases(prev => prev.map(cp => cp.id === cpId ? { ...cp, status: 'active' } : cp))
      alert('Gagal menandai paket kadaluarsa. Coba lagi.')
    }
  }

  async function deletePackage(cpId: string, name: string) {
    if (!confirm(`Hapus riwayat paket "${name}"? Data tidak bisa dikembalikan dan akan hilang dari revenue.`)) return
    const snapshot = allPurchases.find(cp => cp.id === cpId)
    setAllPurchases(prev => prev.filter(cp => cp.id !== cpId))
    const res = await fetch(`/api/customer-packages/${cpId}`, { method: 'DELETE' })
    if (!res.ok) {
      if (snapshot) setAllPurchases(prev => [...prev, snapshot].sort((a, b) => b.purchased_at.localeCompare(a.purchased_at)))
      alert('Gagal menghapus paket. Coba lagi.')
    }
  }

  async function deleteBooking(bookingId: string, customerName: string) {
    if (!confirm(`Hapus janji "${customerName}"? Data tidak bisa dikembalikan.`)) return
    const snapshot = allBookings.find(b => b.id === bookingId)
    setAllBookings(prev => prev.filter(b => b.id !== bookingId))
    setSearchResults(prev => prev && prev.filter(b => b.id !== bookingId))
    const res = await fetch(`/api/bookings/${bookingId}`, { method: 'DELETE' })
    if (!res.ok) {
      if (snapshot) setAllBookings(prev => [...prev, snapshot])
      alert('Gagal menghapus janji. Coba lagi.')
      return
    }
    // One fewer row before the next "load more" page starts.
    if (snapshot && isOlderRow(snapshot)) setOlderLoaded(n => Math.max(n - 1, 0))
    loadCounts()
  }

  async function markCompleted(bookingId: string) {
    setAllBookings(prev => prev.map(b => b.id === bookingId ? { ...b, status: 'completed' } : b))
    setSearchResults(prev => prev && prev.map(b => b.id === bookingId ? { ...b, status: 'completed' } : b))
    await fetch(`/api/bookings/${bookingId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'completed' }),
    })
    loadCounts()
  }

  function buildReminderMsg(booking: BookingWithRelations) {
    const svcNames = booking.services?.length
      ? booking.services.map(s => s.name).join(', ')
      : (booking.service?.name ?? 'Layanan')
    const dateStr = booking.date ? format(parseISO(booking.date), 'EEEE, d MMMM yyyy', { locale: id }) : null
    return encodeURIComponent(
      `Halo ${booking.customer?.name},\n` +
      `Kami ingin mengingatkan jadwal treatment kakak pada:\n\n` +
      `📋 Layanan: ${svcNames}\n` +
      (dateStr ? `📅 Tanggal: ${dateStr}\n` : '') +
      (booking.time ? `⏰ Waktu: ${booking.time.slice(0, 5)}\n` : '') +
      `\n` +
      `Lokasi:\n📍Loome Hair Removal\n${MAPS_LINK}\n\n` +
      `Mohon dibantu konfirmasi dengan memilih salah satu jawaban: Hadir, Batal, Reschedule.\n` +
      `Terimakasih banyak kak! 💚`
    )
  }

  async function loadCounts() {
    const res = await fetch(`/api/bookings/counts?today=${todayStr}&since=${sinceStr}`).catch(() => null)
    if (res?.ok) setCounts(await res.json())
  }

  // Is this booking in the "older" history that loads page by page? (Mirrors
  // the server's split between its "recent" and "older" views.)
  function isOlderRow(b: BookingWithRelations) {
    return b.status !== 'confirmed' && (b.date ? b.date < sinceStr : b.status === 'cancelled')
  }

  async function loadOlder() {
    if (loadingOlder) return
    setLoadingOlder(true)
    const res = await fetch(`/api/bookings?view=older&since=${sinceStr}&offset=${olderLoaded}&limit=${OLDER_PAGE}`).catch(() => null)
    if (res?.ok) {
      const rows: BookingWithRelations[] = await res.json()
      setAllBookings(prev => {
        const have = new Set(prev.map(b => b.id))
        return [...prev, ...rows.filter(b => !have.has(b.id))]
      })
      const loaded = olderLoaded + rows.length
      setOlderLoaded(loaded)
      // A short page means there's nothing older left.
      if (rows.length < OLDER_PAGE) setCounts(c => c && { ...c, older: loaded })
    } else {
      alert('Gagal memuat riwayat. Coba lagi.')
    }
    setLoadingOlder(false)
  }

  useEffect(() => {
    async function load() {
      const [bookRes, pkgRes] = await Promise.all([
        fetch(`/api/bookings?view=recent&since=${sinceStr}`),
        fetch('/api/customer-packages'),
        loadCounts(),
      ])
      if (bookRes.ok) setAllBookings(await bookRes.json())
      if (pkgRes.ok) setAllPurchases(await pkgRes.json())
      setLoading(false)
    }
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Searching asks the server, so older bookings that aren't loaded yet are
  // found too. Results narrow instantly while typing (filtered below) and
  // refresh once typing pauses.
  useEffect(() => {
    const q = search.trim()
    latestSearch.current = q
    if (!q) { setSearchResults(null); setSearchCapped(0); return }
    const t = setTimeout(async () => {
      const res = await fetch(`/api/bookings?q=${encodeURIComponent(q)}`).catch(() => null)
      if (!res?.ok || latestSearch.current !== q) return
      const rows: BookingWithRelations[] = await res.json()
      if (latestSearch.current !== q) return
      setSearchResults(rows)
      setSearchCapped(Number(res.headers.get('X-Search-Capped') ?? 0))
    }, 300)
    return () => clearTimeout(t)
  }, [search])

  const olderRemaining = counts ? Math.max(counts.older - olderLoaded, 0) : 0

  const searchedBookings = search.trim()
    ? (searchResults ?? allBookings).filter(b => {
        const q = search.toLowerCase()
        const customerMatch = b.customer?.name.toLowerCase().includes(q)
        const svcList = b.services?.length ? b.services : b.service ? [b.service] : []
        const serviceMatch = svcList.some(s => s.name.toLowerCase().includes(q))
        return customerMatch || serviceMatch
      })
    : allBookings

  const unscheduledBookings = searchedBookings
    .filter(b => !b.date && b.status !== 'cancelled')
    .sort((a, b) => b.created_at.localeCompare(a.created_at))

  const scheduledBookings = searchedBookings.filter(b => !!b.date)

  function getFiltered(): BookingWithRelations[] {
    switch (tab) {
      case 'upcoming':
        return scheduledBookings
          .filter(b => b.status === 'confirmed' && b.date! >= todayStr)
          .sort((a, b) => a.date!.localeCompare(b.date!) || (a.time ?? '').localeCompare(b.time ?? ''))
      case 'completed':
        return scheduledBookings
          .filter(b => b.status === 'completed')
          .sort((a, b) => b.date!.localeCompare(a.date!) || (b.time ?? '').localeCompare(a.time ?? ''))
      case 'cancelled':
        return searchedBookings
          .filter(b => b.status === 'cancelled')
          .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '') || (b.time ?? '').localeCompare(a.time ?? ''))
      default: {
        const upcoming = scheduledBookings
          .filter(b => b.status === 'confirmed' && b.date! >= todayStr)
          .sort((a, b) => a.date!.localeCompare(b.date!) || (a.time ?? '').localeCompare(b.time ?? ''))
        const past = scheduledBookings
          .filter(b => !(b.status === 'confirmed' && b.date! >= todayStr))
          .sort((a, b) => b.date!.localeCompare(a.date!) || (b.time ?? '').localeCompare(a.time ?? ''))
        return [...upcoming, ...past]
      }
    }
  }

  const filtered = getFiltered()

  function groupByDate(list: BookingWithRelations[]) {
    const result: { dateStr: string; bookings: BookingWithRelations[] }[] = []
    const seen = new Set<string>()
    for (const b of list) {
      const d = b.date ?? ''
      if (!seen.has(d)) {
        seen.add(d)
        result.push({ dateStr: d, bookings: list.filter(x => x.date === b.date) })
      }
    }
    return result
  }

  // For "all" tab: three sections
  const upcomingBookings = scheduledBookings
    .filter(b => b.status === 'confirmed' && b.date! >= todayStr)
    .sort((a, b) => a.date!.localeCompare(b.date!) || (a.time ?? '').localeCompare(b.time ?? ''))
  const unprocessedBookings = scheduledBookings
    .filter(b => b.status === 'confirmed' && b.date! < todayStr)
    .sort((a, b) => b.date!.localeCompare(a.date!) || (b.time ?? '').localeCompare(a.time ?? ''))
  const historyBookings = scheduledBookings
    .filter(b => b.status !== 'confirmed')
    .sort((a, b) => b.date!.localeCompare(a.date!) || (b.time ?? '').localeCompare(a.time ?? ''))

  const upcomingGrouped = groupByDate(upcomingBookings)
  const unprocessedGrouped = groupByDate(unprocessedBookings)
  const historyGrouped = groupByDate(historyBookings)
  const grouped = groupByDate(filtered)

  function formatDateLabel(dateStr: string) {
    if (!dateStr) return 'Tanpa Jadwal'
    const d = parseISO(dateStr)
    if (isToday(d)) return `Hari ini · ${format(d, 'd MMMM yyyy', { locale: id })}`
    if (isTomorrow(d)) return `Besok · ${format(d, 'd MMMM yyyy', { locale: id })}`
    return format(d, 'EEEE, d MMMM yyyy', { locale: id })
  }

  const tabs: { key: Tab; label: string }[] = [
    { key: 'all', label: 'Semua' },
    { key: 'upcoming', label: 'Mendatang' },
    { key: 'unscheduled', label: 'Belum Jadwal' },
    { key: 'completed', label: 'Selesai' },
    { key: 'cancelled', label: 'Batal' },
    { key: 'packages', label: 'Paket' },
  ]

  // Counted by the server (most history isn't downloaded); the local counts
  // only show for the moment before the server's numbers arrive.
  const tabCounts = {
    all: counts?.all ?? allBookings.length,
    upcoming: counts?.upcoming ?? allBookings.filter(b => b.status === 'confirmed' && !!b.date && b.date >= todayStr).length,
    unscheduled: counts?.unscheduled ?? allBookings.filter(b => !b.date && b.status !== 'cancelled').length,
    completed: counts?.completed ?? allBookings.filter(b => b.status === 'completed').length,
    cancelled: counts?.cancelled ?? allBookings.filter(b => b.status === 'cancelled').length,
    packages: allPurchases.length,
  }

  const loadOlderButton = !search.trim() && olderRemaining > 0 && (
    <button
      type="button"
      onClick={loadOlder}
      disabled={loadingOlder}
      className="mt-1 mb-5 w-full h-11 rounded-2xl border border-zinc-200 bg-white text-[13px] font-semibold text-zinc-700 active:bg-zinc-50 md:hover:bg-zinc-50 disabled:opacity-60 flex items-center justify-center gap-2"
    >
      {loadingOlder
        ? <div className="w-4 h-4 rounded-full border-2 border-zinc-400 border-t-transparent animate-spin" />
        : <>Muat riwayat lebih lama <span className="tnum font-medium text-zinc-400">· {olderRemaining} lagi</span></>}
    </button>
  )

  const sectionHead = (label: string, count: string, tone: 'ink' | 'amber' | 'muted' = 'ink') => (
    <div className="flex items-baseline justify-between mb-2.5">
      <p className={`text-[11px] font-bold uppercase tracking-[0.12em] ${tone === 'amber' ? 'text-amber-600' : tone === 'muted' ? 'text-zinc-400' : 'text-zinc-900'}`}>{label}</p>
      <p className={`text-[12px] tnum ${tone === 'amber' ? 'text-amber-500' : 'text-zinc-400'}`}>{count}</p>
    </div>
  )

  const dateHead = (dateStr: string, count?: number, tone: 'ink' | 'amber' | 'muted' = 'ink') => (
    <div className="flex items-baseline justify-between mb-2">
      <p className={`text-[13px] font-bold ${tone === 'amber' ? 'text-amber-600' : tone === 'muted' ? 'text-zinc-400' : 'text-zinc-900'}`}>{formatDateLabel(dateStr)}</p>
      {count !== undefined && <p className="text-[12px] text-zinc-400 tnum">{count} janji</p>}
    </div>
  )

  const endTime = (booking: BookingWithRelations) => {
    if (!booking.time) return null
    const dur = booking.duration_minutes ?? 60
    const [h, m] = booking.time.slice(0, 5).split(':').map(Number)
    const end = h * 60 + m + dur
    return `${String(Math.floor(end / 60)).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}`
  }

  const checkIcon = (
    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.6} d="M5 13l4 4L19 7" />
    </svg>
  )

  const emptyState = (icon: string, text: string) => (
    <div className="flex flex-col items-center py-24 text-zinc-400 gap-3">
      <div className="w-14 h-14 rounded-2xl bg-zinc-100 flex items-center justify-center">
        <svg className="w-7 h-7 text-zinc-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.6} d={icon} />
        </svg>
      </div>
      <p className="text-sm font-medium">{text}</p>
    </div>
  )

  const cardGrid = 'grid grid-cols-1 gap-2.5 md:grid-cols-2 md:gap-3'

  return (
    <div className="flex flex-col h-[100dvh] bg-white">
      <header className="flex-shrink-0 px-5 md:px-8 pt-4 md:pt-8 pb-3">
        <div className="md:hidden flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Image src="/brand/logo-black.png" alt="Loome" width={900} height={292} priority className="h-7 w-auto" />
            <BranchTag />
          </div>
          <div className="flex gap-1.5">
            <button onClick={() => router.push('/dashboard')} aria-label="Ringkasan" className="w-9 h-9 rounded-full bg-zinc-100 flex items-center justify-center text-zinc-700 active:bg-zinc-200">
              <DashboardIcon className="w-[18px] h-[18px]" strokeWidth={2} />
            </button>
            <button onClick={handleLogout} aria-label="Keluar" className="w-9 h-9 rounded-full bg-zinc-100 flex items-center justify-center text-zinc-700 active:bg-zinc-200">
              <LogoutIcon className="w-[18px] h-[18px]" strokeWidth={2} />
            </button>
          </div>
        </div>

        <div className="mt-4 md:mt-0 flex flex-col md:flex-row md:items-end md:justify-between gap-4">
          <div>
            <h1 className="page-title">Pesanan</h1>
            <p className="text-[13px] text-zinc-500 mt-1.5 capitalize">{format(new Date(), 'EEEE, d MMMM yyyy', { locale: id })}</p>
          </div>
          {!loading && tab !== 'packages' && (
            <div className="relative md:w-80">
              <SearchIcon className="w-4 h-4 absolute left-4 top-1/2 -translate-y-1/2 text-zinc-400" strokeWidth={2.2} />
              <input
                type="search"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Cari pelanggan atau layanan..."
                className="w-full h-11 pl-10 pr-4 bg-zinc-100 rounded-2xl text-[14px] text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:bg-white focus:ring-4 focus:ring-accent"
              />
            </div>
          )}
        </div>

        <div className="mt-4 md:mt-5 -mx-5 px-5 md:mx-0 md:px-0 flex gap-1.5 overflow-x-auto no-scrollbar">
          {tabs.map(t => {
            const on = tab === t.key
            return (
              <button key={t.key} onClick={() => setTab(t.key)} className={`pill ${on ? 'pill-on' : 'pill-off'}`}>
                {t.label}
                <span className={`tnum ${on ? 'text-accent-ink/55' : 'text-zinc-400'}`}>{tabCounts[t.key]}</span>
              </button>
            )
          })}
        </div>
      </header>

      <div className="flex-1 overflow-y-auto pb-28 md:pb-12">
        <div className="px-5 md:px-8 pt-3 max-w-6xl">
        {search.trim() && searchCapped > 0 && tab !== 'packages' && (
          <p className="mb-3 text-[12px] text-zinc-400">Menampilkan {searchCapped} hasil terbaru. Ketik lebih lengkap untuk mempersempit.</p>
        )}
        {loading ? (
          <div className="flex justify-center py-16">
            <div className="w-5 h-5 rounded-full border-2 border-zinc-900 border-t-transparent animate-spin" />
          </div>
        ) : tab === 'packages' ? (
          <div className="pb-4">
            {allPurchases.length === 0 ? (
              emptyState('M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4', 'Belum ada pembelian paket')
            ) : (() => {
              const unused = allPurchases.filter(cp => cp.status === 'active' && cp.sessions_used === 0).sort((a, b) => b.purchased_at.localeCompare(a.purchased_at))
              const inProgress = allPurchases.filter(cp => cp.status === 'active' && cp.sessions_used > 0).sort((a, b) => (a.sessions_total - a.sessions_used) - (b.sessions_total - b.sessions_used))
              const history = allPurchases.filter(cp => cp.status !== 'active').sort((a, b) => b.purchased_at.localeCompare(a.purchased_at))

              const pkgChip = (cp: CustomerPackage) =>
                cp.status === 'active'
                  ? cp.sessions_used === 0 ? ['Belum Dipakai', 'bg-amber-100 text-amber-700'] : ['Aktif', 'bg-violet-100 text-violet-700']
                  : cp.status === 'cancelled' ? ['Dibatalkan', 'bg-red-50 text-red-600']
                  : cp.status === 'expired' ? ['Kadaluarsa', 'bg-zinc-100 text-zinc-500']
                  : ['Selesai', 'bg-emerald-50 text-emerald-700']

              const PkgCard = ({ cp }: { cp: CustomerPackage }) => {
                const remaining = cp.sessions_total - cp.sessions_used
                const pct = cp.sessions_total > 0 ? (cp.sessions_used / cp.sessions_total) * 100 : 0
                const [chipLabel, chipClass] = pkgChip(cp)
                return (
                  <div
                    key={cp.id}
                    onClick={() => router.push(`/customers/${cp.customer_id}`)}
                    className={`p-4 rounded-[20px] border border-zinc-200/80 bg-white cursor-pointer active:bg-zinc-50 md:hover:border-zinc-300 transition-colors ${cp.status === 'cancelled' ? 'opacity-70' : ''}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1 min-w-0">
                        <p className="text-[15px] font-bold text-zinc-900 truncate">{cp.customer?.name ?? '—'}</p>
                        <p className="text-[12.5px] text-zinc-500 mt-0.5 truncate">{cp.package_name}</p>
                      </div>
                      <span className={`flex-shrink-0 text-[10.5px] font-semibold px-2 py-0.5 rounded-full ${chipClass}`}>{chipLabel}</span>
                    </div>

                    {cp.status !== 'cancelled' && (
                      <div className="mt-3">
                        <div className="flex justify-between items-center mb-1.5">
                          <span className="text-[11.5px] text-zinc-400 tnum">{cp.sessions_used} dari {cp.sessions_total} sesi</span>
                          <span className={`text-[11.5px] font-bold tnum ${remaining > 0 ? 'text-zinc-900' : 'text-zinc-400'}`}>
                            {remaining} tersisa
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-zinc-100 overflow-hidden">
                          <div className="h-full rounded-full transition-all"
                            style={{
                              width: `${pct}%`,
                              background: cp.status === 'completed' || cp.status === 'expired' ? '#A1A1AA' : pct >= 80 ? '#F59E0B' : '#8B5CF6',
                            }} />
                        </div>
                      </div>
                    )}

                    <div className="flex items-center justify-between mt-3">
                      <p className={`text-[13px] font-semibold tnum ${cp.status === 'cancelled' ? 'line-through text-zinc-400' : 'text-zinc-900'}`}>
                        {formatPrice(cp.paid_price)}
                      </p>
                      <p className="text-[11.5px] text-zinc-400">
                        {cp.status !== 'active'
                          ? format(parseISO(cp.purchased_at.slice(0, 10)), 'd MMM yyyy', { locale: id })
                          : cp.last_booking_date
                            ? `Terakhir ${format(parseISO(cp.last_booking_date), 'd MMM yyyy', { locale: id })}`
                            : `Beli ${format(parseISO(cp.purchased_at.slice(0, 10)), 'd MMM yyyy', { locale: id })}`}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 mt-3 pt-3 border-t border-zinc-100">
                      {cp.status !== 'cancelled' && (
                        <button
                          onClick={e => { e.stopPropagation(); setNotaPkg(cp); setShowNotaPkg(true) }}
                          className="h-7 px-3 rounded-full bg-zinc-100 text-[11.5px] font-semibold text-zinc-700 active:bg-zinc-200"
                        >
                          Cetak Nota
                        </button>
                      )}
                      {cp.status === 'active' && (
                        <button
                          onClick={e => { e.stopPropagation(); expirePackage(cp.id, cp.package_name) }}
                          className="h-7 px-3 rounded-full text-[11.5px] font-semibold text-amber-600 active:bg-amber-50"
                        >
                          Kadaluarsa
                        </button>
                      )}
                      {cp.status === 'active' && cp.sessions_used === 0 && (
                        <button
                          onClick={e => { e.stopPropagation(); cancelPackage(cp.id, cp.package_name) }}
                          className="h-7 px-3 rounded-full text-[11.5px] font-semibold text-red-500 active:bg-red-50"
                        >
                          Batalkan
                        </button>
                      )}
                      {cp.status !== 'active' && (
                        <button
                          onClick={e => { e.stopPropagation(); deletePackage(cp.id, cp.package_name) }}
                          className="h-7 px-3 rounded-full text-[11.5px] font-semibold text-red-500 active:bg-red-50"
                        >
                          Hapus
                        </button>
                      )}
                    </div>
                  </div>
                )
              }

              return (
                <>
                  {unused.length > 0 && (
                    <div className="mb-6">
                      {sectionHead('Belum Digunakan', String(unused.length), 'amber')}
                      <div className={cardGrid}>{unused.map(cp => <PkgCard key={cp.id} cp={cp} />)}</div>
                    </div>
                  )}

                  {inProgress.length > 0 && (
                    <div className="mb-6">
                      {sectionHead('Sedang Berjalan', String(inProgress.length))}
                      <div className={cardGrid}>{inProgress.map(cp => <PkgCard key={cp.id} cp={cp} />)}</div>
                    </div>
                  )}

                  {history.length > 0 && (
                    <div>
                      <button
                        onClick={() => setPkgHistoryExpanded(v => !v)}
                        className="flex items-center justify-between w-full h-11 px-4 mb-2.5 rounded-2xl bg-zinc-50 active:bg-zinc-100"
                      >
                        <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-zinc-500">Riwayat</span>
                        <span className="flex items-center gap-2 text-[12px] text-zinc-400 tnum">
                          {history.length}
                          <svg className="w-3.5 h-3.5 transition-transform" style={{ transform: pkgHistoryExpanded ? 'rotate(180deg)' : 'none' }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M19 9l-7 7-7-7" />
                          </svg>
                        </span>
                      </button>
                      {pkgHistoryExpanded && (
                        <div className={cardGrid}>{history.map(cp => <PkgCard key={cp.id} cp={cp} />)}</div>
                      )}
                    </div>
                  )}

                  {unused.length === 0 && inProgress.length === 0 && (
                    <p className="text-center py-16 text-sm text-zinc-400">Semua paket sudah selesai</p>
                  )}
                </>
              )
            })()}
          </div>
        ) : tab === 'unscheduled' ? (
          <div>
            {unscheduledBookings.length === 0 ? (
              emptyState('M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z', 'Semua pesanan sudah dijadwalkan')
            ) : (
              <>
                {sectionHead('Belum Dijadwalkan', `${unscheduledBookings.length} pesanan`, 'amber')}
                <div className={cardGrid}>
                  {unscheduledBookings.map(booking => {
                    const svcList = booking.services?.length ? booking.services : booking.service ? [booking.service] : []
                    const total = booking.custom_price ?? (svcList.length ? svcList.reduce((s, x) => s + x.price, 0) : null)
                    return (
                      <div
                        key={booking.id}
                        onClick={() => router.push(`/bookings/${booking.id}`)}
                        className="flex items-center gap-3.5 p-3.5 rounded-[20px] border border-amber-200/70 bg-amber-50 active:bg-amber-100 cursor-pointer"
                      >
                        <div className="w-11 h-11 rounded-2xl bg-white/80 flex items-center justify-center flex-shrink-0">
                          <svg className="w-5 h-5 text-amber-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                          </svg>
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-[15px] font-bold text-zinc-900 truncate">{booking.customer?.name}</p>
                          <p className="text-[12.5px] text-zinc-500 truncate">
                            {svcList.length ? svcList.map(s => s.name).join(', ') : 'Layanan dihapus'}
                          </p>
                          {booking.linked_package && (
                            <p className="text-[11.5px] font-medium text-violet-600 mt-0.5 truncate">+ Beli Paket: {booking.linked_package.package_name}</p>
                          )}
                          {(total || booking.linked_package) && (
                            <p className="text-[13px] font-semibold text-zinc-900 mt-1 tnum">
                              {formatPrice((total ?? 0) + (booking.linked_package?.paid_price ?? 0))}
                            </p>
                          )}
                          <p className="text-[10.5px] text-zinc-400 mt-0.5">Dibuat {formatCreatedAt(booking.created_at)}</p>
                        </div>
                        <span className="flex-shrink-0 h-8 px-3 rounded-full bg-zinc-900 text-white text-[12px] font-semibold flex items-center">
                          Atur Jadwal
                        </span>
                      </div>
                    )
                  })}
                </div>
              </>
            )}
          </div>
        ) : filtered.length === 0 ? (
          <>
            {emptyState('M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01', 'Belum ada pesanan')}
            {(tab === 'all' || tab === 'completed' || tab === 'cancelled') && loadOlderButton}
          </>
        ) : (
          <div>
            {tab === 'all' && upcomingGrouped.length > 0 && sectionHead('Mendatang', `${upcomingBookings.length} janji`)}

            {(tab === 'all' ? upcomingGrouped : grouped).map(({ dateStr, bookings: dayBookings }) => (
              <div key={dateStr} className="mb-5">
                {dateHead(dateStr, dayBookings.length)}
                <div className={cardGrid}>
                  {dayBookings.map(booking => {
                    const sc = statusColors[booking.status]
                    const end = endTime(booking)
                    return (
                      <div
                        key={booking.id}
                        onClick={() => router.push(`/bookings/${booking.id}`)}
                        className="w-full flex items-center gap-3.5 p-3.5 rounded-[20px] border border-zinc-200/80 bg-white active:bg-zinc-50 md:hover:border-zinc-300 transition-colors cursor-pointer"
                      >
                        <div className="w-12 flex-shrink-0 text-center">
                          <p className="text-[15px] font-bold text-zinc-900 tnum">{booking.time?.slice(0, 5) ?? '—'}</p>
                          {end && <p className="text-[11px] text-zinc-400 tnum">{end}</p>}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-[15px] font-bold text-zinc-900 truncate">{booking.customer?.name}</p>
                          <p className="text-[12.5px] text-zinc-500 truncate">
                            {booking.services?.length
                              ? booking.services.map(s => s.name).join(', ')
                              : (booking.service?.name ?? 'Layanan dihapus')}
                          </p>
                          {(() => {
                            const svcList = booking.services?.length ? booking.services : booking.service ? [booking.service] : []
                            const total = booking.custom_price ?? (svcList.length ? svcList.reduce((s, x) => s + x.price, 0) : null)
                            const linkedPkg = booking.linked_package
                            if (!total && !linkedPkg) return null
                            const remaining = booking.dp_amount > 0 ? (total ?? 0) - booking.dp_amount : 0
                            return (
                              <>
                                {linkedPkg && (
                                  <p className="text-[11.5px] font-medium text-violet-600 mt-0.5 truncate">+ Beli Paket: {linkedPkg.package_name}</p>
                                )}
                                <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                                  <p className="text-[13px] font-semibold text-zinc-900 tnum">{formatPrice((total ?? 0) + (linkedPkg?.paid_price ?? 0))}</p>
                                  {booking.dp_amount > 0 && booking.status !== 'completed' && (
                                    <span className="text-[10.5px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 tnum">
                                      Sisa {formatPrice(remaining)}
                                    </span>
                                  )}
                                </div>
                              </>
                            )
                          })()}
                          <p className="text-[10.5px] text-zinc-400 mt-0.5">Dibuat {formatCreatedAt(booking.created_at)}</p>
                        </div>
                        {booking.status === 'confirmed' ? (
                          <div className="flex items-center gap-1.5 flex-shrink-0">
                            {tab === 'upcoming' && booking.date && (booking.date > todayStr || (booking.date === todayStr && (booking.time?.slice(0, 5) ?? '') >= nowTimeStr)) && (
                              <a
                                href={`https://wa.me/${(booking.customer?.phone ?? '').replace(/^0/, '62').replace(/[^0-9]/g, '')}?text=${buildReminderMsg(booking)}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={e => e.stopPropagation()}
                                className="w-9 h-9 rounded-full bg-[#25D366] flex items-center justify-center active:opacity-80"
                                title="Kirim pengingat WA"
                              >
                                <svg className="w-4 h-4 text-white" fill="currentColor" viewBox="0 0 24 24">
                                  <path d={WA_PATH} />
                                </svg>
                              </a>
                            )}
                            <button
                              onClick={e => { e.stopPropagation(); markCompleted(booking.id) }}
                              className="w-9 h-9 rounded-full border border-zinc-200 bg-white text-zinc-700 flex items-center justify-center active:bg-zinc-100 md:hover:bg-zinc-50"
                              title="Tandai selesai"
                            >
                              {checkIcon}
                            </button>
                          </div>
                        ) : (
                          <div className="flex flex-col items-end gap-1 flex-shrink-0">
                            <span
                              className="text-[10.5px] font-semibold px-2 py-0.5 rounded-full"
                              style={{ background: sc.bg, color: sc.text }}
                            >
                              {statusLabels[booking.status]}
                            </span>
                            {booking.status === 'cancelled' && (
                              <button
                                onClick={e => { e.stopPropagation(); deleteBooking(booking.id, booking.customer?.name ?? '') }}
                                className="text-[11px] text-red-500 font-semibold active:text-red-700"
                              >
                                Hapus
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            ))}

            {(tab === 'completed' || tab === 'cancelled') && loadOlderButton}

            {/* Belum Diproses — past confirmed bookings needing action */}
            {tab === 'all' && unprocessedGrouped.length > 0 && (
              <div className="mb-5 pt-1">
                {sectionHead('Belum Diproses', `${unprocessedBookings.length} janji`, 'amber')}
                {unprocessedGrouped.map(({ dateStr, bookings: dayBookings }) => (
                  <div key={dateStr} className="mb-4">
                    {dateHead(dateStr, undefined, 'amber')}
                    <div className={cardGrid}>
                      {dayBookings.map(booking => {
                        const svcList = booking.services?.length ? booking.services : booking.service ? [booking.service] : []
                        const total = booking.custom_price ?? (svcList.length ? svcList.reduce((s, x) => s + x.price, 0) : null)
                        return (
                          <div
                            key={booking.id}
                            onClick={() => router.push(`/bookings/${booking.id}`)}
                            className="flex items-center gap-3.5 p-3.5 rounded-[20px] border border-amber-200/70 bg-amber-50 active:bg-amber-100 cursor-pointer"
                          >
                            <div className="w-12 flex-shrink-0 text-center">
                              <p className="text-[15px] font-bold text-amber-700 tnum">{booking.time?.slice(0, 5) ?? '—'}</p>
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-[15px] font-bold text-zinc-900 truncate">{booking.customer?.name}</p>
                              <p className="text-[12.5px] text-zinc-500 truncate">
                                {svcList.length ? svcList.map(s => s.name).join(', ') : 'Layanan dihapus'}
                              </p>
                              {booking.linked_package && (
                                <p className="text-[11.5px] font-medium text-violet-600 mt-0.5 truncate">+ Beli Paket: {booking.linked_package.package_name}</p>
                              )}
                              {(total || booking.linked_package) && (
                                <p className="text-[13px] font-semibold text-zinc-900 mt-1 tnum">
                                  {formatPrice((total ?? 0) + (booking.linked_package?.paid_price ?? 0))}
                                </p>
                              )}
                              <p className="text-[10.5px] text-zinc-400 mt-0.5">Dibuat {formatCreatedAt(booking.created_at)}</p>
                            </div>
                            <button
                              onClick={e => { e.stopPropagation(); markCompleted(booking.id) }}
                              className="flex-shrink-0 h-8 px-3.5 rounded-full bg-zinc-900 text-white text-[12px] font-semibold active:opacity-80"
                              title="Tandai selesai"
                            >
                              Selesai
                            </button>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Riwayat — completed & cancelled only */}
            {tab === 'all' && (historyGrouped.length > 0 || !!loadOlderButton) && (
              <>
                <button
                  type="button"
                  onClick={() => setRiwayatExpanded(v => !v)}
                  className="flex items-center justify-between w-full h-11 px-4 mt-1 mb-3 rounded-2xl bg-zinc-50 active:bg-zinc-100"
                >
                  <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-zinc-500">Riwayat</span>
                  <span className="flex items-center gap-2 text-[12px] text-zinc-400 tnum">
                    {search.trim() ? historyBookings.length : (counts?.history ?? historyBookings.length)} janji
                    <svg
                      className="w-3.5 h-3.5 flex-shrink-0 transition-transform"
                      style={{ transform: riwayatExpanded ? 'rotate(180deg)' : 'rotate(0deg)' }}
                      fill="none" stroke="currentColor" viewBox="0 0 24 24"
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M19 9l-7 7-7-7" />
                    </svg>
                  </span>
                </button>
                {riwayatExpanded && historyGrouped.map(({ dateStr, bookings: dayBookings }) => (
                  <div key={dateStr} className="mb-5">
                    {dateHead(dateStr, dayBookings.length, 'muted')}
                    <div className={cardGrid}>
                      {dayBookings.map(booking => {
                        const sc = statusColors[booking.status]
                        const end = endTime(booking)
                        return (
                          <div
                            key={booking.id}
                            onClick={() => router.push(`/bookings/${booking.id}`)}
                            className="w-full flex items-center gap-3.5 p-3.5 rounded-[20px] border border-zinc-200/80 bg-white active:bg-zinc-50 md:hover:border-zinc-300 transition-colors cursor-pointer"
                          >
                            <div className="w-12 flex-shrink-0 text-center">
                              <p className="text-[15px] font-bold text-zinc-400 tnum">{booking.time?.slice(0, 5) ?? '—'}</p>
                              {end && <p className="text-[11px] text-zinc-300 tnum">{end}</p>}
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-[15px] font-bold text-zinc-700 truncate">{booking.customer?.name}</p>
                              <p className="text-[12.5px] text-zinc-400 truncate">
                                {booking.services?.length
                                  ? booking.services.map(s => s.name).join(', ')
                                  : (booking.service?.name ?? 'Layanan dihapus')}
                              </p>
                              <p className="text-[10.5px] text-zinc-400 mt-0.5">Dibuat {formatCreatedAt(booking.created_at)}</p>
                            </div>
                            <div className="flex flex-col items-end gap-1 flex-shrink-0">
                              <span
                                className="text-[10.5px] font-semibold px-2 py-0.5 rounded-full"
                                style={{ background: sc.bg, color: sc.text }}
                              >
                                {statusLabels[booking.status]}
                              </span>
                              {booking.status === 'cancelled' && (
                                <button
                                  onClick={e => { e.stopPropagation(); deleteBooking(booking.id, booking.customer?.name ?? '') }}
                                  className="text-[11px] text-red-500 font-semibold active:text-red-700"
                                >
                                  Hapus
                                </button>
                              )}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                ))}
                {riwayatExpanded && loadOlderButton}
              </>
            )}

          </div>
        )}
        </div>
      </div>

      {showNotaPkg && notaPkg && (
        <div className="sheet">
          <div className="sheet-backdrop" onClick={() => setShowNotaPkg(false)} />
          <div className="sheet-panel px-5 pt-5 pb-8 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-[17px] font-bold text-zinc-900">Nota Pembelian Paket</h2>
              <button onClick={() => setShowNotaPkg(false)} aria-label="Tutup" className="w-9 h-9 rounded-full bg-zinc-100 flex items-center justify-center text-zinc-500 active:bg-zinc-200">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div id="nota-pkg-print" className="font-mono text-sm text-zinc-900 bg-white p-6">
              <div className="text-center mb-5">
                <p className="font-bold text-lg tracking-wide">LOOME HAIR REMOVAL</p>
                <p className="text-xs text-zinc-500 mt-1">Nota Pembelian Paket</p>
              </div>
              <div className="border-t border-dashed border-zinc-400 my-5" />
              <div className="space-y-2.5 mb-5">
                <div className="flex gap-3">
                  <span className="text-zinc-500 w-24 flex-shrink-0">Nama</span>
                  <span className="flex-1">: {notaPkg.customer?.name}</span>
                </div>
                {notaPkg.customer?.phone && (
                  <div className="flex gap-3">
                    <span className="text-zinc-500 w-24 flex-shrink-0">Telp</span>
                    <span className="flex-1">: {notaPkg.customer.phone}</span>
                  </div>
                )}
                <div className="flex gap-3">
                  <span className="text-zinc-500 w-24 flex-shrink-0">Tanggal</span>
                  <span className="flex-1">: {format(parseISO(notaPkg.purchased_at.slice(0, 10)), 'd MMM yyyy', { locale: id })}</span>
                </div>
              </div>
              <div className="border-t border-dashed border-zinc-400 my-5" />
              <p className="text-xs text-zinc-500 mb-3">PAKET</p>
              <div className="space-y-2.5 mb-5">
                <div className="flex justify-between">
                  <span className="flex-1 pr-3">{notaPkg.package_name}</span>
                  <span className="flex-shrink-0">{formatPrice(notaPkg.paid_price)}</span>
                </div>
                {notaPkg.service?.name && (
                  <div className="text-xs text-zinc-500">{notaPkg.service.name}</div>
                )}
                <div className="text-xs text-zinc-500">{notaPkg.sessions_total} sesi</div>
              </div>
              <div className="border-t border-dashed border-zinc-400 my-5" />
              <div className="flex justify-between font-bold">
                <span>Total</span>
                <span>{formatPrice(notaPkg.paid_price)}</span>
              </div>
              <div className="border-t border-dashed border-zinc-400 my-5" />
              <div className="text-center text-xs text-zinc-500 space-y-1.5">
                <p>Terima kasih atas kepercayaan Anda!</p>
                <p>Ref: #{notaPkg.id.slice(-8).toUpperCase()}</p>
                <p>Dicetak: {format(new Date(), 'd MMM yyyy HH:mm', { locale: id })}</p>
              </div>
            </div>

            <button
              onClick={sendNotaPkgImage}
              disabled={savingNotaPkg}
              className="mt-5 flex items-center justify-center gap-2 w-full py-3.5 rounded-2xl bg-zinc-900 text-white font-semibold text-[15px] active:opacity-80 disabled:opacity-50"
            >
              {savingNotaPkg ? (
                <div className="w-5 h-5 rounded-full border-2 border-white border-t-transparent animate-spin" />
              ) : (
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8.684 13.342a4 4 0 100-2.684m0 2.684a4 4 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a4 4 0 105.367-5.367 4 4 0 00-5.367 5.367zm0 11.316a4 4 0 105.367 5.367 4 4 0 00-5.367-5.367z" />
                </svg>
              )}
              {savingNotaPkg ? 'Mengirim...' : 'Kirim Nota'}
            </button>
          </div>
        </div>
      )}

      <BottomNav active="orders" />
    </div>
  )
}

