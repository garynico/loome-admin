'use client'

import { useState, useEffect, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import type { Service, Package } from '@/types'
import BottomNav from '@/components/BottomNav'
import { PlusIcon, SearchIcon, ServicesIcon } from '@/components/icons'

function formatPrice(price: number) {
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(price)
}

function ServicesContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [tab, setTab] = useState<'services' | 'packages'>(
    searchParams.get('tab') === 'packages' ? 'packages' : 'services'
  )

  const [services, setServices] = useState<Service[]>([])
  const [loadingSvc, setLoadingSvc] = useState(true)
  const [deletingSvc, setDeletingSvc] = useState<string | null>(null)

  const [packages, setPackages] = useState<Package[]>([])
  const [loadingPkg, setLoadingPkg] = useState(false)
  const [deletingPkg, setDeletingPkg] = useState<string | null>(null)

  const [search, setSearch] = useState('')
  const q = search.trim().toLowerCase()
  const filteredServices = q ? services.filter(s => s.name.toLowerCase().includes(q)) : services
  const filteredPackages = q
    ? packages.filter(p => p.name.toLowerCase().includes(q) || (p.service?.name.toLowerCase().includes(q) ?? false))
    : packages

  async function loadServices() {
    setLoadingSvc(true)
    const res = await fetch('/api/services')
    if (res.ok) setServices(await res.json())
    setLoadingSvc(false)
  }

  async function loadPackages() {
    setLoadingPkg(true)
    const res = await fetch('/api/packages')
    if (res.ok) setPackages(await res.json())
    setLoadingPkg(false)
  }

  useEffect(() => { loadServices() }, [])
  useEffect(() => { if (tab === 'packages') loadPackages() }, [tab])

  async function handleDeleteService(id: string, name: string) {
    if (!confirm(`Nonaktifkan layanan "${name}"?`)) return
    setDeletingSvc(id)
    await fetch(`/api/services/${id}`, { method: 'DELETE' })
    await loadServices()
    setDeletingSvc(null)
  }

  async function handleDeletePackage(id: string, name: string) {
    if (!confirm(`Nonaktifkan paket "${name}"?`)) return
    setDeletingPkg(id)
    await fetch(`/api/packages/${id}`, { method: 'DELETE' })
    await loadPackages()
    setDeletingPkg(null)
  }

  const genderMeta = (gender: 'female' | 'male' | 'all') => ({
    label: gender === 'female' ? '♀ Wanita' : gender === 'male' ? '♂ Pria' : '✦ Semua Gender',
    color: gender === 'female' ? 'text-rose-600' : gender === 'male' ? 'text-sky-700' : 'text-zinc-500',
  })

  const spinner = (
    <div className="flex justify-center py-16">
      <div className="w-5 h-5 rounded-full border-2 border-zinc-900 border-t-transparent animate-spin" />
    </div>
  )

  const emptyState = (icon: string, text: string, cta: string, href: string) => (
    <div className="flex flex-col items-center py-24 text-zinc-400 gap-3">
      <div className="w-14 h-14 rounded-2xl bg-zinc-100 flex items-center justify-center">
        <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.6} d={icon} />
        </svg>
      </div>
      <p className="text-sm font-medium">{text}</p>
      <button onClick={() => router.push(href)} className="h-10 px-4 bg-zinc-900 text-white text-[13.5px] font-semibold rounded-full active:opacity-80">
        {cta}
      </button>
    </div>
  )

  const iconBtn = 'w-9 h-9 rounded-full flex items-center justify-center transition-colors'
  const editIcon = (
    <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
    </svg>
  )
  const trashIcon = (
    <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
    </svg>
  )
  const grid = 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5 md:gap-3'

  return (
    <div className="flex flex-col h-[100dvh] bg-white">
      <header className="flex-shrink-0 px-5 md:px-8 pt-5 md:pt-8 pb-3">
        <div className="flex items-center justify-between gap-3">
          <h1 className="page-title">Layanan</h1>
          <button
            onClick={() => router.push(tab === 'services' ? '/services/new' : '/packages/new')}
            className="flex items-center gap-1.5 h-10 pl-3.5 pr-4 bg-zinc-900 text-white text-[13.5px] font-semibold rounded-full active:opacity-80 md:hover:bg-zinc-800"
          >
            <PlusIcon className="w-4 h-4" strokeWidth={2.6} />
            Tambah
          </button>
        </div>

        <div className="mt-4 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div className="flex gap-1.5">
            {(['services', 'packages'] as const).map(t => (
              <button key={t} onClick={() => setTab(t)} className={`pill ${tab === t ? 'pill-on' : 'pill-off'}`}>
                {t === 'services' ? 'Layanan' : 'Paket'}
              </button>
            ))}
          </div>
          <div className="relative md:w-80">
            <SearchIcon className="w-4 h-4 absolute left-4 top-1/2 -translate-y-1/2 text-zinc-400" strokeWidth={2.2} />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="w-full h-11 pl-10 pr-10 bg-zinc-100 rounded-2xl text-[14px] text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:bg-white focus:ring-4 focus:ring-accent"
              placeholder={tab === 'services' ? 'Cari layanan...' : 'Cari paket...'}
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Hapus pencarian"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full flex items-center justify-center text-zinc-400 active:bg-zinc-200"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            )}
          </div>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto pb-28 md:pb-12">
        <div className="px-5 md:px-8 pt-2 max-w-6xl">
        {tab === 'services' ? (
          loadingSvc ? spinner
          : services.length === 0 ? (
            emptyState('M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z', 'Belum ada layanan', 'Tambah Layanan', '/services/new')
          ) : filteredServices.length === 0 ? (
            <p className="text-sm text-zinc-400 text-center py-16">Tidak ada layanan &quot;{search}&quot;</p>
          ) : (
            <div>
              {(['female', 'male', 'all'] as const).map(gender => {
                const group = filteredServices.filter(s => s.gender_target === gender)
                if (group.length === 0) return null
                const meta = genderMeta(gender)
                return (
                  <div key={gender} className="mb-6">
                    <div className="flex items-baseline justify-between mb-2.5">
                      <span className={`text-[11px] font-bold uppercase tracking-[0.12em] ${meta.color}`}>{meta.label}</span>
                      <span className="text-[12px] text-zinc-400 tnum">{group.length} layanan</span>
                    </div>
                    <div className={grid}>
                      {group.map(s => (
                        <div key={s.id} className="flex items-center gap-3 p-3.5 rounded-[20px] border border-zinc-200/80 bg-white">
                          <div className="w-11 h-11 rounded-2xl bg-zinc-100 flex items-center justify-center flex-shrink-0">
                            <ServicesIcon className="w-5 h-5 text-zinc-700" strokeWidth={1.9} />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-[14.5px] font-bold text-zinc-900 leading-snug">{s.name}</p>
                            <p className="text-[13px] font-semibold text-zinc-500 mt-0.5 tnum">{formatPrice(s.price)}</p>
                          </div>
                          <button onClick={() => router.push(`/services/${s.id}/edit`)} aria-label="Ubah" className={`${iconBtn} text-zinc-500 active:bg-zinc-100 md:hover:bg-zinc-100`}>
                            {editIcon}
                          </button>
                          <button onClick={() => handleDeleteService(s.id, s.name)} disabled={deletingSvc === s.id} aria-label="Nonaktifkan" className={`${iconBtn} text-zinc-300 active:bg-red-50 active:text-red-500 md:hover:bg-red-50 md:hover:text-red-500 disabled:opacity-40`}>
                            {trashIcon}
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )
              })}
            </div>
          )
        ) : (
          loadingPkg ? spinner
          : packages.length === 0 ? (
            emptyState('M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4', 'Belum ada paket', 'Tambah Paket', '/packages/new')
          ) : filteredPackages.length === 0 ? (
            <p className="text-sm text-zinc-400 text-center py-16">Tidak ada paket &quot;{search}&quot;</p>
          ) : (
            <div>
              {(['female', 'male', 'all'] as const).map(gender => {
                const group = filteredPackages.filter(p => (p.gender_target ?? 'all') === gender)
                if (group.length === 0) return null
                const meta = genderMeta(gender)
                return (
                  <div key={gender} className="mb-6">
                    <div className="flex items-baseline justify-between mb-2.5">
                      <span className={`text-[11px] font-bold uppercase tracking-[0.12em] ${meta.color}`}>{meta.label}</span>
                      <span className="text-[12px] text-zinc-400 tnum">{group.length} paket</span>
                    </div>
                    <div className={grid}>
                      {group.map(p => (
                        <div key={p.id} className="flex items-center gap-3 p-3.5 rounded-[20px] border border-zinc-200/80 bg-white">
                          <div className="w-11 h-11 rounded-2xl bg-violet-50 flex items-center justify-center flex-shrink-0">
                            <svg className="w-5 h-5 text-violet-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.9} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
                            </svg>
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-[14.5px] font-bold text-zinc-900 leading-snug">{p.name}</p>
                            <p className="text-[12px] text-zinc-500 mt-0.5 truncate">{p.service?.name ?? 'Semua layanan'} · {p.sessions}x sesi</p>
                            <p className="text-[13px] font-semibold text-zinc-900 mt-0.5 tnum">{formatPrice(p.price)}</p>
                          </div>
                          <button onClick={() => router.push(`/packages/${p.id}/edit`)} aria-label="Ubah" className={`${iconBtn} text-zinc-500 active:bg-zinc-100 md:hover:bg-zinc-100`}>
                            {editIcon}
                          </button>
                          <button onClick={() => handleDeletePackage(p.id, p.name)} disabled={deletingPkg === p.id} aria-label="Nonaktifkan" className={`${iconBtn} text-zinc-300 active:bg-red-50 active:text-red-500 md:hover:bg-red-50 md:hover:text-red-500 disabled:opacity-40`}>
                            {trashIcon}
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )
              })}
            </div>
          )
        )}
        </div>
      </div>

      <BottomNav active="services" />
    </div>
  )
}

export default function ServicesPage() {
  return (
    <Suspense>
      <ServicesContent />
    </Suspense>
  )
}
