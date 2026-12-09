'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { differenceInDays, parseISO, format, isToday } from 'date-fns'
import { id } from 'date-fns/locale'
import type { Customer } from '@/types'
import BottomNav from '@/components/BottomNav'
import { BackIcon, PlusIcon, SearchIcon } from '@/components/icons'

type Tab = 'all' | 'followup'

interface FollowupCustomer extends Customer {
  last_booking_date: string
  last_service: string | null
  last_price: number | null
  sessions_left: number
  // WhatsApps sent from this list since the last visit
  followup_count: number
  last_followup_at: string | null
}

type FollowupFilter = 'all' | 'paket' | 'due' | 'long'

// 31–60 days since the last visit is the usual gap between laser sessions
const DUE_MAX_DAYS = 60

function daysAway(c: FollowupCustomer) {
  return differenceInDays(new Date(), parseISO(c.last_booking_date))
}

function matchesFilter(c: FollowupCustomer, f: FollowupFilter) {
  if (f === 'paket') return c.sessions_left > 0
  if (f === 'due') return daysAway(c) <= DUE_MAX_DAYS
  if (f === 'long') return daysAway(c) > DUE_MAX_DAYS
  return true
}

// not contacted yet first, then the longest gone (same order as the server)
function byFollowupOrder(a: FollowupCustomer, b: FollowupCustomer) {
  return Number(a.followup_count > 0) - Number(b.followup_count > 0) ||
    a.last_booking_date.localeCompare(b.last_booking_date)
}

function formatIDR(n: number) {
  return 'Rp ' + n.toLocaleString('id-ID')
}

function formatPhone(phone: string) {
  const digits = phone.replace(/\D/g, '')
  if (digits.startsWith('0')) return '62' + digits.slice(1)
  if (digits.startsWith('62')) return digits
  return '62' + digits
}

export default function CustomersPage() {
  const router = useRouter()
  const [tab, setTab] = useState<Tab>('all')
  const [query, setQuery] = useState('')
  const [customers, setCustomers] = useState<Customer[]>([])
  const [followups, setFollowups] = useState<FollowupCustomer[]>([])
  const [fuFilter, setFuFilter] = useState<FollowupFilter>('all')
  const [loading, setLoading] = useState(false)

  const search = useCallback(async (q: string) => {
    setLoading(true)
    const res = await fetch(`/api/customers?q=${encodeURIComponent(q)}`)
    if (res.ok) setCustomers(await res.json())
    setLoading(false)
  }, [])

  const loadFollowups = useCallback(async () => {
    setLoading(true)
    const res = await fetch('/api/customers?followup=true')
    if (res.ok) setFollowups(await res.json())
    setLoading(false)
  }, [])

  useEffect(() => {
    if (tab === 'all') {
      const timer = setTimeout(() => search(query), 300)
      return () => clearTimeout(timer)
    }
  }, [query, search, tab])

  useEffect(() => {
    if (tab === 'followup') loadFollowups()
  }, [tab, loadFollowups])

  function waFollowupLink(c: FollowupCustomer) {
    const msg = `Halo ${c.name}! \u{1F44B}\n\nSudah lama tidak bertemu ya! Bagaimana update progress dari hasil treatment sebelumnya kak? Apakah mau kami bantu untuk atur jadwal treatment selanjutnya?\u{1F60A}\n\nKami tunggu kehadirannya lagi di Loome Hair Removal \u{1F49A}\n\nYuk jadwalkan sesi hair removal berikutnya! Hubungi kami untuk info lebih lanjut ya kak \u{1F60A}`
    return `https://wa.me/${formatPhone(c.phone)}?text=${encodeURIComponent(msg)}`
  }

  // Tapping WA counts as contacted: the card shows it and moves below the
  // customers nobody has messaged yet.
  function recordFollowup(c: FollowupCustomer) {
    fetch(`/api/customers/${c.id}/followups`, { method: 'POST', keepalive: true }).catch(() => {})
    const now = new Date().toISOString()
    setFollowups(prev => prev
      .map(x => x.id === c.id ? { ...x, followup_count: x.followup_count + 1, last_followup_at: now } : x)
      .sort(byFollowupOrder))
  }

  const followupFilters: [FollowupFilter, string][] = [
    ['all', 'Semua'],
    ['paket', 'Sisa paket'],
    ['due', 'Jatuh tempo'],
    ['long', 'Lama tidak datang'],
  ]
  const shownFollowups = followups.filter(c => matchesFilter(c, fuFilter))
  const followupSummary: Record<FollowupFilter, string> = {
    all: 'belum kembali dalam 30 hari terakhir',
    paket: 'masih punya sisa sesi paket',
    due: `terakhir datang 31–${DUE_MAX_DAYS} hari lalu`,
    long: `tidak datang lebih dari ${DUE_MAX_DAYS} hari`,
  }

  const avatar = (name: string) => (
    <div className="w-11 h-11 rounded-full bg-zinc-100 flex items-center justify-center flex-shrink-0">
      <span className="text-[15px] font-bold text-zinc-700">{name.charAt(0).toUpperCase()}</span>
    </div>
  )

  const emptyState = (icon: string, title: string, sub?: string) => (
    <div className="flex flex-col items-center py-24 text-zinc-400 gap-3">
      <div className="w-14 h-14 rounded-2xl bg-zinc-100 flex items-center justify-center">
        <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.6} d={icon} />
        </svg>
      </div>
      <div className="text-center">
        <p className="text-sm font-medium text-zinc-500">{title}</p>
        {sub && <p className="text-xs text-zinc-400 mt-1">{sub}</p>}
      </div>
    </div>
  )

  return (
    <div className="flex flex-col h-[100dvh] bg-white">
      <header className="flex-shrink-0 px-5 md:px-8 pt-5 md:pt-8 pb-3">
        <div className="flex items-center justify-between gap-3">
          <h1 className="page-title">Pelanggan</h1>
          <button
            onClick={() => router.push('/customers/new')}
            className="flex items-center gap-1.5 h-10 pl-3.5 pr-4 bg-zinc-900 text-white text-[13.5px] font-semibold rounded-full active:opacity-80 md:hover:bg-zinc-800"
          >
            <PlusIcon className="w-4 h-4" strokeWidth={2.6} />
            Tambah
          </button>
        </div>

        <div className="mt-4 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div className="flex gap-1.5">
            {([['all', 'Semua'], ['followup', 'Perlu Follow Up']] as [Tab, string][]).map(([t, label]) => {
              const on = tab === t
              return (
                <button key={t} onClick={() => setTab(t)} className={`pill ${on ? 'pill-on' : 'pill-off'}`}>
                  {label}
                  {t === 'followup' && followups.length > 0 && (
                    <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-red-500 text-white text-[11px] font-bold flex items-center justify-center tnum">
                      {followups.length}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
          {tab === 'all' && (
            <div className="relative md:w-80">
              <SearchIcon className="w-4 h-4 absolute left-4 top-1/2 -translate-y-1/2 text-zinc-400" strokeWidth={2.2} />
              <input
                type="search"
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder="Cari nama atau nomor HP..."
                className="w-full h-11 pl-10 pr-4 bg-zinc-100 rounded-2xl text-[14px] text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:bg-white focus:ring-4 focus:ring-accent"
              />
            </div>
          )}
        </div>

        {tab === 'followup' && followups.length > 0 && (
          <div className="mt-3 -mx-5 px-5 md:mx-0 md:px-0 flex gap-1.5 overflow-x-auto no-scrollbar">
            {followupFilters.map(([f, label]) => {
              const on = fuFilter === f
              const count = followups.filter(c => matchesFilter(c, f)).length
              return (
                <button
                  key={f}
                  onClick={() => setFuFilter(f)}
                  className={`flex-shrink-0 flex items-center gap-1.5 h-8 px-3 rounded-full text-[12.5px] font-semibold whitespace-nowrap transition-colors ${
                    on ? 'bg-zinc-900 text-white' : 'bg-white text-zinc-600 border border-zinc-200 active:bg-zinc-50'
                  }`}
                >
                  {label}
                  <span className={`text-[11px] tnum ${on ? 'text-white/70' : 'text-zinc-400'}`}>{count}</span>
                </button>
              )
            })}
          </div>
        )}
      </header>

      <div className="flex-1 overflow-y-auto pb-28 md:pb-12">
        <div className="px-5 md:px-8 pt-2 max-w-6xl">
        {loading ? (
          <div className="flex justify-center py-16">
            <div className="w-5 h-5 rounded-full border-2 border-zinc-900 border-t-transparent animate-spin" />
          </div>
        ) : tab === 'all' ? (
          customers.length === 0 ? (
            emptyState(
              'M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z',
              query ? 'Pelanggan tidak ditemukan' : 'Belum ada pelanggan',
            )
          ) : (
            <ul className="grid grid-cols-1 md:grid-cols-2 gap-2 md:gap-3">
              {customers.map(c => (
                <li key={c.id}>
                  <button
                    onClick={() => router.push(`/customers/${c.id}`)}
                    className="w-full flex items-center gap-3.5 p-3 rounded-[20px] border border-zinc-200/80 bg-white active:bg-zinc-50 md:hover:border-zinc-300 transition-colors text-left"
                  >
                    {avatar(c.name)}
                    <div className="flex-1 min-w-0">
                      <p className="text-[15px] font-bold text-zinc-900 truncate">{c.name}</p>
                      <p className="text-[12.5px] text-zinc-500 tnum">{c.phone}</p>
                    </div>
                    <BackIcon className="w-4 h-4 text-zinc-300 flex-shrink-0 rotate-180" strokeWidth={2.2} />
                  </button>
                </li>
              ))}
            </ul>
          )
        ) : (
          followups.length === 0 ? (
            emptyState('M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z', 'Semua pelanggan sudah kembali', 'Tidak ada yang perlu di-follow up')
          ) : (
            <>
              <p className="pb-3 text-[12.5px] text-zinc-500">
                {shownFollowups.length} pelanggan {followupSummary[fuFilter]}
              </p>
              {shownFollowups.length === 0 && (
                <p className="py-16 text-center text-[13px] text-zinc-400">Tidak ada pelanggan di filter ini</p>
              )}
              <ul className="grid grid-cols-1 md:grid-cols-2 gap-2 md:gap-3">
                {shownFollowups.map(c => {
                  const days = daysAway(c)
                  const contacted = c.followup_count > 0
                  return (
                    <li key={c.id} className={`flex items-center gap-3 p-3 rounded-[20px] border border-zinc-200/80 ${contacted ? 'bg-zinc-50/70' : 'bg-white'}`}>
                      <button
                        onClick={() => router.push(`/customers/${c.id}`)}
                        className="flex items-center gap-3.5 flex-1 min-w-0 text-left active:opacity-70"
                      >
                        {avatar(c.name)}
                        <div className="flex-1 min-w-0">
                          <p className={`text-[15px] font-bold truncate ${contacted ? 'text-zinc-500' : 'text-zinc-900'}`}>{c.name}</p>
                          <p className={`text-[12px] font-semibold mt-0.5 ${contacted ? 'text-amber-600/70' : 'text-amber-600'}`}>
                            {days} hari lalu · {format(parseISO(c.last_booking_date), 'd MMM yyyy', { locale: id })}
                          </p>
                          <p className="text-[12px] text-zinc-400 truncate">
                            {[c.last_service, c.last_price != null ? formatIDR(c.last_price) : null].filter(Boolean).join(' · ')}
                          </p>
                          {c.sessions_left > 0 && (
                            <span className="inline-flex items-center mt-1 h-5 px-2 rounded-full bg-violet-100 text-violet-700 text-[11px] font-semibold">
                              Sisa {c.sessions_left} sesi paket
                            </span>
                          )}
                          {contacted && c.last_followup_at && (
                            <p className="flex items-center gap-1 mt-1 text-[11.5px] font-semibold text-zinc-500">
                              <svg className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 12.5l4.5 4.5L19 7.5" />
                              </svg>
                              Sudah di-WA {c.followup_count}x · {isToday(parseISO(c.last_followup_at)) ? 'hari ini' : `terakhir ${format(parseISO(c.last_followup_at), 'd MMM', { locale: id })}`}
                            </p>
                          )}
                        </div>
                      </button>
                      <a
                        href={waFollowupLink(c)}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => recordFollowup(c)}
                        className={`flex-shrink-0 flex items-center gap-1.5 h-9 px-3.5 rounded-full text-[12.5px] font-semibold active:opacity-80 ${
                          contacted ? 'bg-white text-green-700 border-[1.5px] border-green-300' : 'bg-[#25D366] text-white'
                        }`}
                      >
                        <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                          <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347z" />
                          <path d="M12 0C5.373 0 0 5.373 0 12c0 2.122.554 4.118 1.523 5.847L.057 23.428a.5.5 0 00.609.61l5.68-1.459A11.945 11.945 0 0012 24c6.627 0 12-5.373 12-12S18.627 0 12 0zm0 22c-1.891 0-3.67-.5-5.21-1.373l-.374-.217-3.87.994.998-3.774-.237-.389A9.96 9.96 0 012 12C2 6.477 6.477 2 12 2s10 4.477 10 10-4.477 10-10 10z" />
                        </svg>
                        WA
                      </a>
                    </li>
                  )
                })}
              </ul>
            </>
          )
        )}
        </div>
      </div>

      <BottomNav active="customers" />
    </div>
  )
}
