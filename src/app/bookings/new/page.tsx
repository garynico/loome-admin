'use client'

import { useState, useEffect, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { format, parseISO } from 'date-fns'
import { id } from 'date-fns/locale'
import type { Customer, Service, CustomerPackage, Package } from '@/types'
import TimePicker from '@/components/TimePicker'
import { LOCATION_LINES } from '@/lib/branch'
import { coveredServiceIds as coveredBy, uncoveredAnyPackages } from '@/lib/packages'

function formatPrice(price: number) {
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(price)
}

function formatPriceInput(val: string) {
  const digits = val.replace(/\D/g, '')
  if (!digits) return ''
  // "0" is a real price (a free visit), so it must stay visible
  return new Intl.NumberFormat('id-ID').format(Number(digits))
}

function NewBookingForm() {
  const router = useRouter()
  const searchParams = useSearchParams()

  const preCustomerId = searchParams.get('customer_id')
  const preCustomerName = searchParams.get('customer_name')
  const preCustomerGender = searchParams.get('customer_gender') as 'male' | 'female' | null
  const preDate = searchParams.get('date') ?? format(new Date(), 'yyyy-MM-dd')
  const preTime = searchParams.get('time') ?? '09:00'
  const preEndTime = searchParams.get('endtime') ?? null

  function calcDuration(start: string, end: string): number | null {
    if (!end) return null
    const [sh, sm] = start.split(':').map(Number)
    const [eh, em] = end.split(':').map(Number)
    const dur = (eh * 60 + em) - (sh * 60 + sm)
    return dur > 0 ? dur : null
  }

  const [customerId, setCustomerId] = useState(preCustomerId ?? '')
  const [customerName, setCustomerName] = useState(preCustomerName ?? '')
  const [customerGender, setCustomerGender] = useState<'male' | 'female' | null>(preCustomerGender)
  const [customerSearch, setCustomerSearch] = useState(preCustomerName ?? '')
  const [customerResults, setCustomerResults] = useState<Customer[]>([])
  const [showSearch, setShowSearch] = useState(!preCustomerId)
  const [showCustomerList, setShowCustomerList] = useState(false)
  const [allCustomers, setAllCustomers] = useState<Customer[]>([])
  const [customerListSearch, setCustomerListSearch] = useState('')

  const [services, setServices] = useState<Service[]>([])
  const [serviceIds, setServiceIds] = useState<string[]>([])
  const [servicesExpanded, setServicesExpanded] = useState(false)
  const [serviceSearch, setServiceSearch] = useState('')
  const SERVICES_PREVIEW = 4

  // package
  const [customerPackages, setCustomerPackages] = useState<CustomerPackage[]>([])
  const [usePackageIds, setUsePackageIds] = useState<string[]>([])

  // buy new package inline
  const [showBuyPackage, setShowBuyPackage] = useState(false)
  const [availablePackages, setAvailablePackages] = useState<Package[]>([])
  const [buyPackageId, setBuyPackageId] = useState('')
  const [buyPriceRaw, setBuyPriceRaw] = useState('')
  const [buyNotes, setBuyNotes] = useState('')
  const [buyingSaving, setBuyingSaving] = useState(false)
  const [buyError, setBuyError] = useState('')
  const [newlyBoughtPackageIds, setNewlyBoughtPackageIds] = useState<string[]>([])

  // price override
  const [priceEditing, setPriceEditing] = useState(false)
  const [customPriceRaw, setCustomPriceRaw] = useState('')

  // down payment
  const [hasDp, setHasDp] = useState(false)
  const [dpRaw, setDpRaw] = useState('')

  const [scheduleNow, setScheduleNow] = useState(true)
  const [date, setDate] = useState(preDate)
  const [time, setTime] = useState(preTime)
  const [endTime, setEndTime] = useState(preEndTime ?? '')
  const [editingDateTime, setEditingDateTime] = useState(false)
  const [edDate, setEdDate] = useState(preDate)
  const [edStart, setEdStart] = useState(preTime)
  const [edEnd, setEdEnd] = useState(preEndTime ?? '')
  const [notes, setNotes] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [savedBooking, setSavedBooking] = useState<{
    id: string | null; customerName: string; customerPhone: string
    serviceNames: string[]; totalPrice: number; date: string | null; time: string | null
    linkedPackageName: string | null
  } | null>(null)

  const selectedServices = services.filter(s => serviceIds.includes(s.id))
  const activePackages = customerPackages.filter(cp => usePackageIds.includes(cp.id))
  // A package for one service covers it; a "Semua layanan" package covers one picked service
  const coveredServiceIds = coveredBy(serviceIds, activePackages)
  const packagesWithoutService = uncoveredAnyPackages(serviceIds, activePackages)
  const calculatedTotal = selectedServices.reduce((sum, s) => sum + (coveredServiceIds.has(s.id) ? 0 : s.price), 0)

  // When packages are selected, filter by their gender (if they agree on one); otherwise filter by customer gender
  const activePackageGenders = Array.from(new Set(
    activePackages.map(cp => cp.package?.gender_target).filter((g): g is 'male' | 'female' => g === 'male' || g === 'female')
  ))
  const effectiveGender = activePackageGenders.length === 1 ? activePackageGenders[0] : customerGender
  const relevantServices = effectiveGender
    ? services.filter(s => s.gender_target === 'all' || s.gender_target === effectiveGender)
    : services
  const isSearching = serviceSearch.trim().length > 0
  const searchedServices = isSearching
    ? relevantServices.filter(s => s.name.toLowerCase().includes(serviceSearch.trim().toLowerCase()))
    : relevantServices
  // Skip the preview cap while searching or expanded
  const previewServices = isSearching || servicesExpanded
    ? searchedServices
    : searchedServices.slice(0, SERVICES_PREVIEW)
  // Services already picked (e.g. the one a package adds) stay on screen even
  // when they sit past the preview cap or are filtered out by gender, so they
  // can always be seen and unticked. Not while searching, which shows matches only.
  const pinnedServices = isSearching
    ? []
    : services.filter(s => serviceIds.includes(s.id) && !previewServices.some(p => p.id === s.id))
  const visibleServices = [...pinnedServices, ...previewServices]
  const hiddenCount = isSearching ? 0 : searchedServices.length - SERVICES_PREVIEW
  // The "+N layanan lainnya" count leaves out the pinned ones now shown above
  const moreCount = hiddenCount - pinnedServices.filter(p => searchedServices.some(x => x.id === p.id)).length

  useEffect(() => {
    fetch('/api/services').then(r => r.json()).then(setServices)
  }, [])

  useEffect(() => {
    if (!customerId) { setCustomerPackages([]); setUsePackageIds([]); return }
    fetch(`/api/customer-packages?customer_id=${customerId}&status=active`)
      .then(r => r.ok ? r.json() : [])
      .then(setCustomerPackages)
  }, [customerId])

  useEffect(() => {
    if (!priceEditing) setCustomPriceRaw(String(calculatedTotal))
  }, [calculatedTotal, priceEditing])

  useEffect(() => {
    if (!customerSearch.trim() || !showSearch) return
    const t = setTimeout(async () => {
      const res = await fetch(`/api/customers?q=${encodeURIComponent(customerSearch)}`)
      if (res.ok) setCustomerResults(await res.json())
    }, 300)
    return () => clearTimeout(t)
  }, [customerSearch, showSearch])

  function toggleService(id: string) {
    const removing = serviceIds.includes(id)
    setServiceIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id])
    // deselect any package that was covering a service being removed
    if (removing) {
      const coveringIds = customerPackages.filter(cp => cp.service_id === id).map(cp => cp.id)
      setUsePackageIds(prev => prev.filter(pid => !coveringIds.includes(pid)))
    }
    setPriceEditing(false)
  }

  function togglePackage(cp: CustomerPackage) {
    if (usePackageIds.includes(cp.id)) {
      setUsePackageIds(prev => prev.filter(pid => pid !== cp.id))
      setPriceEditing(false)
      return
    }
    // One package per service: picking a second package for a service that's
    // already covered swaps it in place of the first, since a single visit
    // only does that service once. Packages for different services stack.
    const sameServiceIds = cp.service_id
      ? customerPackages.filter(other => other.id !== cp.id && other.service_id === cp.service_id).map(other => other.id)
      : []
    setUsePackageIds(prev => [...prev.filter(pid => !sameServiceIds.includes(pid)), cp.id])
    if (cp.service_id && !serviceIds.includes(cp.service_id)) {
      setServiceIds(prev => [...prev, cp.service_id!])
    }
    setPriceEditing(false)
  }

  function selectCustomer(c: Customer) {
    setCustomerId(c.id)
    setCustomerName(c.name)
    setCustomerGender(c.gender ?? null)
    setCustomerSearch(c.name)
    setShowSearch(false)
    setCustomerResults([])
    setShowCustomerList(false)
    setCustomerListSearch('')
    setServicesExpanded(false)
    setServiceSearch('')
    setServiceIds([])
    setUsePackageIds([])
    setNewlyBoughtPackageIds([])
    setPriceEditing(false)
  }

  async function openCustomerList() {
    setShowCustomerList(true)
    setCustomerListSearch('')
    if (allCustomers.length === 0) {
      const res = await fetch('/api/customers')
      if (res.ok) setAllCustomers(await res.json())
    }
  }

  const filteredAllCustomers = customerListSearch.trim()
    ? allCustomers.filter(c =>
        c.name.toLowerCase().includes(customerListSearch.toLowerCase()) ||
        c.phone.includes(customerListSearch)
      )
    : allCustomers

  async function openBuyPackage() {
    const res = await fetch('/api/packages')
    if (res.ok) setAvailablePackages(await res.json())
    setBuyPackageId('')
    setBuyPriceRaw('')
    setBuyNotes('')
    setBuyError('')
    setShowBuyPackage(true)
  }

  function selectBuyPackage(pkg: Package) {
    setBuyPackageId(pkg.id)
    setBuyPriceRaw(String(pkg.price))
  }

  async function handleBuyPackage() {
    if (!buyPackageId || !customerId) return
    setBuyingSaving(true)
    setBuyError('')
    const res = await fetch('/api/customer-packages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customer_id: customerId,
        package_id: buyPackageId,
        paid_price: Number(buyPriceRaw) || undefined,
        notes: buyNotes || null,
      }),
    })
    if (res.ok) {
      const newPkg = await res.json()
      setCustomerPackages(prev => [...prev, newPkg])
      setNewlyBoughtPackageIds(prev => [...prev, newPkg.id])
      setShowBuyPackage(false)
    } else {
      const data = await res.json().catch(() => null)
      setBuyError(data?.error ?? 'Gagal menyimpan paket. Coba lagi.')
    }
    setBuyingSaving(false)
  }

  function startEditPrice() {
    setCustomPriceRaw(String(calculatedTotal))
    setPriceEditing(true)
  }

  function resetPrice() {
    setPriceEditing(false)
    setCustomPriceRaw(String(calculatedTotal))
  }

  // A price of 0 is allowed (free visit); only an empty field falls back to the normal price
  const finalPrice = priceEditing && customPriceRaw.trim() !== '' ? Number(customPriceRaw) : null
  const displayTotal = finalPrice ?? calculatedTotal

  // Every package bought in this session is a line item on the same order
  // regardless of whether it's also used to cover today's service — either
  // way the customer owes the package price, so all of them are surfaced in
  // the summary below so the total reflects the whole order, not just the visit.
  const newlyBoughtPackages = newlyBoughtPackageIds
    .map(id => customerPackages.find(cp => cp.id === id))
    .filter((cp): cp is CustomerPackage => !!cp)
  const newlyBoughtTotal = newlyBoughtPackages.reduce((sum, cp) => sum + cp.paid_price, 0)
  const grandTotal = displayTotal + newlyBoughtTotal

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!customerId) { setError('Pilih pelanggan terlebih dahulu'); return }
    if (serviceIds.length === 0 && newlyBoughtPackageIds.length === 0) {
      setError('Pilih minimal satu layanan, atau beli paket terlebih dahulu')
      return
    }
    setLoading(true)
    setError('')

    const newlyBoughtNames = newlyBoughtPackages.map(cp => cp.package_name).join(', ') || null

    // Package-only order: the purchase(s) already saved the moment they were
    // bought above — there's no visit to schedule, so just confirm it.
    if (serviceIds.length === 0 && newlyBoughtPackageIds.length > 0) {
      setSavedBooking({
        id: null,
        customerName,
        customerPhone: '',
        serviceNames: [],
        totalPrice: newlyBoughtTotal,
        date: null,
        time: null,
        linkedPackageName: newlyBoughtNames,
      })
      setLoading(false)
      return
    }

    const res = await fetch('/api/bookings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customer_id: customerId,
        service_ids: serviceIds,
        date: scheduleNow ? date : null,
        time: scheduleNow ? time : null,
        duration_minutes: scheduleNow ? calcDuration(time, endTime) : null,
        notes,
        custom_price: displayTotal,
        // A DP can't be more than the total (which may have been lowered after typing it)
        dp_amount: hasDp ? Math.min(Number(dpRaw) || 0, displayTotal) : 0,
        customer_package_ids: usePackageIds,
        // The DB only links one package purchase per booking — if more than
        // one was bought this session, the rest still exist as their own
        // customer_packages rows (and are still totalled below), they just
        // won't show merged into this booking's card in Pesanan/Dashboard.
        linked_package_id: newlyBoughtPackageIds[0] ?? null,
      }),
    })

    if (res.ok) {
      const booking = await res.json()
      setSavedBooking({
        id: booking.id,
        customerName: booking.customer?.name ?? customerName,
        customerPhone: booking.customer?.phone ?? '',
        serviceNames: (booking.services as Service[])?.map((s: Service) => s.name) ?? selectedServices.map(s => s.name),
        totalPrice: (booking.custom_price ?? (booking.services as Service[])?.reduce((s: number, x: Service) => s + x.price, 0) ?? calculatedTotal)
          + newlyBoughtTotal,
        date: booking.date,
        time: booking.time,
        linkedPackageName: newlyBoughtNames,
      })
    } else {
      const data = await res.json()
      setError(data.error ?? 'Terjadi kesalahan')
      setLoading(false)
    }
  }

  if (savedBooking) {
    const isPackageOnly = !savedBooking.id
    const waPhone = savedBooking.customerPhone.replace(/^0/, '62').replace(/[^0-9]/g, '')
    const dateFormatted = savedBooking.date ? format(parseISO(savedBooking.date), 'EEEE, d MMMM yyyy', { locale: id }) : null
    const waMsg = encodeURIComponent(
      `Halo ${savedBooking.customerName},\n\n` +
      `Berikut konfirmasi janji Anda di Loome Hair Removal:\n\n` +
      `📋 Layanan: ${savedBooking.serviceNames.join(', ')}\n` +
      (dateFormatted ? `📅 Tanggal: ${dateFormatted}\n` : '') +
      (savedBooking.time ? `⏰ Waktu: ${savedBooking.time.slice(0, 5)}\n` : '') +
      `\n${LOCATION_LINES}` +
      `Ditunggu kedatangannya! 💚`
    )

    return (
      <div className="flex flex-col h-[100dvh] bg-white">
        <div className="flex-1 flex flex-col items-center justify-center px-6 gap-6 w-full max-w-md mx-auto">
          <div className="w-20 h-20 rounded-full bg-accent flex items-center justify-center">
            <svg className="w-10 h-10 text-accent-ink" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
          </div>
          <div className="text-center">
            <h1 className="text-[13px] font-semibold uppercase tracking-[0.14em] text-zinc-400 mb-2">{isPackageOnly ? 'Paket Terjual!' : 'Janji Tersimpan!'}</h1>
            <p className="text-[26px] font-extrabold tracking-tight text-zinc-900">{savedBooking.customerName}</p>
            <p className="text-sm text-zinc-500 mt-1">
              {isPackageOnly ? `Beli Paket: ${savedBooking.linkedPackageName}` : savedBooking.serviceNames.join(', ')}
              {!isPackageOnly && savedBooking.linkedPackageName ? ` + Beli Paket: ${savedBooking.linkedPackageName}` : ''}
            </p>
            <p className="text-[15px] font-bold text-zinc-900 mt-1 tnum">{formatPrice(savedBooking.totalPrice)}</p>
            {!isPackageOnly && (
              dateFormatted && savedBooking.time
                ? <p className="text-sm text-zinc-500 mt-0.5 capitalize">{dateFormatted} · {savedBooking.time.slice(0, 5)}</p>
                : <p className="text-sm text-amber-600 font-medium mt-0.5">Jadwal belum ditetapkan</p>
            )}
          </div>
          <div className="w-full space-y-3">
            {!isPackageOnly && (
              <a
                href={`https://wa.me/${waPhone}?text=${waMsg}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-2 w-full h-12 rounded-2xl bg-[#25D366] text-white font-semibold text-[15px] active:opacity-80"
              >
                <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
                </svg>
                Kirim Konfirmasi WhatsApp
              </a>
            )}
            {isPackageOnly ? (
              <button
                onClick={() => router.push(`/customers/${customerId}`)}
                className="w-full h-12 rounded-2xl bg-zinc-900 text-white font-semibold text-[15px] md:hover:bg-zinc-800 active:opacity-80"
              >
                Lihat Profil Pelanggan
              </button>
            ) : savedBooking.date ? (
              <button
                onClick={() => router.push(`/calendar?date=${savedBooking.date}`)}
                className="w-full h-12 rounded-2xl border border-zinc-200 text-zinc-700 font-semibold text-[15px] active:bg-zinc-50 md:hover:bg-zinc-50"
              >
                Kembali ke Kalender
              </button>
            ) : (
              <button
                onClick={() => router.push('/orders')}
                className="w-full h-12 rounded-2xl border border-zinc-200 text-zinc-700 font-semibold text-[15px] active:bg-zinc-50 md:hover:bg-zinc-50"
              >
                Lihat di Pesanan
              </button>
            )}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col h-[100dvh] bg-white">
      <header className="flex-shrink-0 page-narrow pt-4 md:pt-8 pb-1">
        <button onClick={() => router.back()} aria-label="Kembali" className="w-10 h-10 -ml-1 rounded-full bg-zinc-100 flex items-center justify-center text-zinc-700 active:bg-zinc-200 md:hover:bg-zinc-200">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M15 19l-7-7 7-7" />
          </svg>
        </button>
        <h1 className="page-title mt-4">Buat Janji</h1>
      </header>

      <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto">
        <div className="page-narrow pt-5 pb-12 space-y-6">
          {/* Customer selector */}
          <div>
            <label className="block text-[13px] font-semibold text-zinc-700 mb-1.5">Pelanggan</label>
            {customerId && !showSearch ? (
              <div className="flex items-center gap-3 p-3 rounded-2xl bg-accent">
                <div className="w-10 h-10 rounded-full bg-white/80 flex items-center justify-center flex-shrink-0">
                  <span className="text-[15px] font-extrabold text-accent-ink">{customerName.charAt(0).toUpperCase()}</span>
                </div>
                <span className="text-[15px] font-bold text-accent-ink flex-1 truncate">{customerName}</span>
                <button type="button" onClick={() => { setShowSearch(true); setCustomerId(''); setCustomerName(''); setCustomerSearch('') }} className="h-8 px-3 rounded-full bg-white/80 text-[12px] text-accent-ink font-semibold active:bg-white">Ganti</button>
              </div>
            ) : (
              <div className="relative">
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <input
                      type="text"
                      value={customerSearch}
                      onChange={e => { setCustomerSearch(e.target.value); setShowSearch(true) }}
                      className="field text-[14px]"
                      placeholder="Cari nama pelanggan..."
                    />
                    {customerResults.length > 0 && (
                      <div className="absolute top-full left-0 right-0 z-10 bg-white border border-zinc-200/80 rounded-2xl shadow-xl shadow-zinc-900/5 mt-1.5 max-h-56 overflow-y-auto">
                        {customerResults.map(c => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => selectCustomer(c)}
                            className="w-full flex items-center gap-3 px-5 py-3 border-b border-zinc-100/70 last:border-0 active:bg-zinc-50 md:hover:bg-zinc-50 text-left"
                          >
                            <div className="w-8 h-8 rounded-full bg-zinc-100 flex items-center justify-center flex-shrink-0">
                              <span className="text-xs font-bold text-zinc-700">{c.name.charAt(0).toUpperCase()}</span>
                            </div>
                            <div>
                              <p className="text-sm font-semibold text-zinc-900">{c.name}</p>
                              <p className="text-xs text-zinc-500">{c.phone}</p>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={openCustomerList}
                    className="flex-shrink-0 px-3.5 rounded-2xl bg-zinc-100 text-zinc-500 active:bg-zinc-200"
                    title="Lihat semua pelanggan"
                  >
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M4 6h16M4 10h16M4 14h10M4 18h7" />
                    </svg>
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => router.push('/customers/new?redirect=booking')}
                  className="mt-2 h-8 px-3 rounded-full bg-zinc-100 text-[12.5px] text-zinc-700 font-semibold active:bg-zinc-200"
                >
                  + Tambah pelanggan baru
                </button>
              </div>
            )}
          </div>

          {/* Active packages — shown as soon as a customer is selected */}
          {customerId && (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-[13px] font-semibold text-zinc-700">Paket Aktif</label>
                <button type="button" onClick={openBuyPackage} className="h-7 px-3 rounded-full bg-violet-50 text-[12px] text-violet-700 font-semibold active:bg-violet-100">
                  + Beli Paket Baru
                </button>
              </div>
              {customerPackages.length === 0 && (
                <p className="text-xs text-zinc-400 py-1">Belum ada paket aktif</p>
              )}
              {customerPackages.length > 1 && (
                <p className="text-xs text-zinc-400 -mt-0.5 mb-1.5">Bisa pilih lebih dari satu paket</p>
              )}
              <div className="space-y-2">
                {customerPackages.map(cp => {
                  const remaining = cp.sessions_total - cp.sessions_used
                  const selected = usePackageIds.includes(cp.id)
                  return (
                    <button
                      key={cp.id}
                      type="button"
                      onClick={() => togglePackage(cp)}
                      className="w-full flex items-center gap-3 p-3 rounded-2xl border text-left transition-colors active:opacity-80"
                      style={{
                        borderColor: selected ? '#A9C6FA' : '#E4E4E7',
                        background: selected ? '#D6E6FF' : '#fff',
                      }}
                    >
                      <div className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0"
                        style={{ background: selected ? 'rgba(255,255,255,0.75)' : '#F4F4F5' }}>
                        <svg className="w-4 h-4" style={{ color: selected ? '#0B1B3A' : '#18181B' }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
                        </svg>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold truncate" style={{ color: selected ? '#0B1B3A' : '#18181B' }}>
                          {cp.package_name}
                        </p>
                        <p className="text-xs mt-0.5" style={{ color: selected ? 'rgba(11,27,58,0.6)' : '#71717A' }}>
                          {remaining} sesi tersisa · {cp.service?.name ?? 'Semua layanan'}
                        </p>
                      </div>
                      {selected ? (
                        <span className="text-[10.5px] font-bold text-accent-ink bg-white/80 px-2 py-0.5 rounded-full flex-shrink-0">Aktif</span>
                      ) : newlyBoughtPackageIds.includes(cp.id) ? (
                        <span className="text-[10.5px] font-bold text-amber-700 bg-amber-100 px-2 py-0.5 rounded-full flex-shrink-0">Baru Dibeli</span>
                      ) : (
                        <span className="text-[10px] font-medium text-zinc-400 flex-shrink-0">Gunakan</span>
                      )}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {/* Service multi-select */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-[13px] font-semibold text-zinc-700">Layanan</label>
              {customerGender && (
                <span className="text-xs text-zinc-400">
                  {customerGender === 'female' ? '♀ Wanita' : '♂ Pria'} · {relevantServices.length} layanan
                </span>
              )}
            </div>
            {packagesWithoutService > 0 && (
              <p className="mb-2 rounded-xl bg-amber-50 px-3 py-2 text-[12.5px] leading-snug text-amber-700">
                Pilih {packagesWithoutService} layanan untuk paket &quot;Semua layanan&quot; (1 paket = 1 layanan).
              </p>
            )}
            {relevantServices.length > SERVICES_PREVIEW && (
              <div className="relative mb-2">
                <svg className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-4.35-4.35M17 11a6 6 0 11-12 0 6 6 0 0112 0z" />
                </svg>
                <input
                  type="text"
                  value={serviceSearch}
                  onChange={e => setServiceSearch(e.target.value)}
                  className="field pl-10 pr-9 py-2.5 text-[14px]"
                  placeholder="Cari layanan..."
                />
                {serviceSearch && (
                  <button
                    type="button"
                    onClick={() => setServiceSearch('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 active:text-zinc-600"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                )}
              </div>
            )}
            <div className="space-y-2">
              {visibleServices.map(s => {
                const selected = serviceIds.includes(s.id)
                const isCovered = coveredServiceIds.has(s.id)
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => toggleService(s.id)}
                    className="w-full flex items-center gap-3 p-3 rounded-2xl border text-left transition-colors active:opacity-80"
                    style={{
                      borderColor: selected ? '#A9C6FA' : '#E4E4E7',
                      background: selected ? '#D6E6FF' : '#fff',
                    }}
                  >
                    <div
                      className="w-5 h-5 rounded-md flex items-center justify-center flex-shrink-0 border-2"
                      style={{ borderColor: selected ? '#0B1B3A' : '#D4D4D8', background: selected ? '#0B1B3A' : 'transparent' }}
                    >
                      {selected && (
                        <svg className="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                        </svg>
                      )}
                    </div>
                    <span className="text-sm font-semibold text-zinc-900 flex-1">{s.name}</span>
                    {isCovered ? (
                      <span className="text-[11px] font-bold text-violet-700 bg-violet-100 px-2 py-0.5 rounded-full">GRATIS</span>
                    ) : (
                      <span className="text-sm font-semibold" style={{ color: selected ? '#0B1B3A' : '#71717A' }}>
                        {formatPrice(s.price)}
                      </span>
                    )}
                  </button>
                )
              })}
              {relevantServices.length === 0 && (
                <p className="text-sm text-zinc-400 text-center py-4">
                  {services.length === 0 ? (
                    <>Belum ada layanan.{' '}<button type="button" onClick={() => router.push('/services/new')} className="text-zinc-900 font-semibold underline">Tambah dulu</button></>
                  ) : 'Tidak ada layanan untuk gender ini.'}
                </p>
              )}
              {relevantServices.length > 0 && isSearching && searchedServices.length === 0 && (
                <p className="text-sm text-zinc-400 text-center py-4">Tidak ada layanan "{serviceSearch}"</p>
              )}
            </div>
            {hiddenCount > 0 && (servicesExpanded || moreCount > 0) && (
              <button
                type="button"
                onClick={() => setServicesExpanded(v => !v)}
                className="mt-2 w-full h-10 rounded-2xl bg-zinc-50 text-[13px] text-zinc-600 font-semibold active:bg-zinc-100 flex items-center justify-center gap-1.5"
              >
                {servicesExpanded ? (
                  <>Sembunyikan <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 15l7-7 7 7" /></svg></>
                ) : (
                  <>+{moreCount} layanan lainnya <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" /></svg></>
                )}
              </button>
            )}

            {/* Price total */}
            {serviceIds.length > 0 && (
              <div className="mt-3 p-3.5 rounded-2xl border border-zinc-200/70 bg-zinc-50">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-zinc-600">Total</span>
                  {!priceEditing ? (
                    <div className="flex items-center gap-2">
                      <span className="text-[16px] font-extrabold text-zinc-900 tnum">{formatPrice(calculatedTotal)}</span>
                      <button
                        type="button"
                        onClick={startEditPrice}
                        className="text-xs text-zinc-400 underline active:text-zinc-600"
                      >
                        Edit
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <span className="text-sm text-zinc-500">Rp</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={formatPriceInput(customPriceRaw)}
                        onChange={e => setCustomPriceRaw(e.target.value.replace(/\D/g, ''))}
                        className="w-32 text-right px-2.5 py-1.5 rounded-xl border border-accent-line text-base font-bold text-zinc-900 bg-white focus:outline-none focus:ring-4 focus:ring-accent tnum"
                        autoFocus
                      />
                      <button
                        type="button"
                        onClick={resetPrice}
                        className="text-xs text-zinc-400 underline active:text-zinc-600"
                      >
                        Reset
                      </button>
                    </div>
                  )}
                </div>
                {priceEditing && displayTotal !== calculatedTotal && (
                  <p className="text-xs text-zinc-400 mt-1 text-right">
                    Harga normal: {formatPrice(calculatedTotal)}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Down Payment — only when there is something to pay */}
          {serviceIds.length > 0 && displayTotal > 0 && (
            <div>
              <button
                type="button"
                onClick={() => { setHasDp(v => !v); setDpRaw('') }}
                className="flex items-center gap-2.5 w-full"
              >
                <div
                  className="w-10 h-6 rounded-full transition-colors flex-shrink-0 relative"
                  style={{ background: hasDp ? '#0B1B3A' : '#D4D4D8' }}
                >
                  <div
                    className="absolute top-0.5 w-5 h-5 rounded-full bg-white shadow-sm transition-all"
                    style={{ left: hasDp ? '18px' : '2px' }}
                  />
                </div>
                <span className="text-[13px] font-semibold text-zinc-700">Uang Muka (DP)</span>
              </button>
              {hasDp && (
                <div className="mt-2.5 space-y-2">
                  <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-500 text-sm font-medium">Rp</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={dpRaw ? formatPriceInput(dpRaw) : ''}
                      onChange={e => {
                        const digits = e.target.value.replace(/\D/g, '')
                        // Never more than the total
                        setDpRaw(digits && Number(digits) > displayTotal ? String(displayTotal) : digits)
                      }}
                      className="field pl-10"
                      placeholder="500.000"
                      autoFocus
                    />
                  </div>
                  {Number(dpRaw) > 0 && (
                    <div className="flex justify-between items-center px-1">
                      <span className="text-xs text-zinc-500">Sisa pembayaran saat selesai</span>
                      <span className="text-xs font-bold text-amber-600 tnum">{formatPrice(Math.max(displayTotal - Number(dpRaw), 0))}</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Date & Time — only relevant when there's a visit to schedule */}
          {serviceIds.length > 0 && (
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-[13px] font-semibold text-zinc-700">Tanggal &amp; Waktu</label>
              <button
                type="button"
                onClick={() => setScheduleNow(v => !v)}
                className="flex items-center gap-1.5 text-xs text-zinc-500"
              >
                <div
                  className="w-8 h-5 rounded-full relative transition-colors flex-shrink-0"
                  style={{ background: !scheduleNow ? '#0B1B3A' : '#D4D4D8' }}
                >
                  <div
                    className="absolute top-0.5 w-4 h-4 rounded-full bg-white shadow-sm transition-all"
                    style={{ left: !scheduleNow ? '14px' : '2px' }}
                  />
                </div>
                Jadwalkan nanti
              </button>
            </div>
            {!scheduleNow ? (
              <div className="flex items-center gap-3 p-3.5 rounded-2xl bg-amber-50 border border-amber-200/70">
                <svg className="w-5 h-5 text-amber-500 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
                <p className="text-sm text-amber-700 font-medium">Jadwal akan ditetapkan nanti</p>
              </div>
            ) : (
            <div className="flex items-center gap-3 p-3.5 rounded-2xl bg-accent">
              <svg className="w-5 h-5 text-accent-ink flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
              <div className="flex-1">
                <p className="text-sm font-semibold text-zinc-900">
                  {format(parseISO(date), 'EEEE, d MMMM yyyy', { locale: id })}
                </p>
                <p className="text-sm font-bold text-accent-ink mt-0.5 tnum">
                  {time.slice(0, 5)}{endTime ? ` → ${endTime.slice(0, 5)}` : ''}
                  {(() => { const d = calcDuration(time, endTime); return d ? ` · ${d < 60 ? `${d} mnt` : d % 60 === 0 ? `${d / 60} jam` : `${Math.floor(d / 60)} jam ${d % 60} mnt`}` : '' })()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => { setEdDate(date); setEdStart(time); setEdEnd(endTime); setEditingDateTime(true) }}
                className="h-8 px-3 rounded-full bg-white/80 text-[12px] text-accent-ink font-semibold active:bg-white"
              >Ubah</button>
            </div>
            )}
          </div>
          )}

          {/* Notes — tied to the visit, so only relevant when there's a service booked */}
          {serviceIds.length > 0 && (
          <div>
            <label className="block text-[13px] font-semibold text-zinc-700 mb-1.5">Catatan (opsional)</label>
            <textarea
              value={notes}
              onChange={e => setNotes(e.target.value)}
              rows={3}
              className="field text-[14px] resize-none"
              placeholder="Catatan tambahan..."
            />
          </div>
          )}

          {/* Summary */}
          {customerId && (serviceIds.length > 0 || newlyBoughtPackages.length > 0) && (
            <div className="p-4 rounded-[20px] bg-zinc-50 border border-zinc-200/60">
              <p className="text-[11px] font-semibold text-zinc-400 uppercase tracking-[0.12em] mb-2">Ringkasan</p>
              <p className="text-sm font-semibold text-zinc-900">{customerName}</p>
              {selectedServices.map(s => (
                <div key={s.id} className="flex justify-between text-sm text-zinc-700 mt-0.5">
                  <span>{s.name}</span>
                  {coveredServiceIds.has(s.id) ? (
                    <span className="text-xs font-bold text-violet-600">GRATIS</span>
                  ) : (
                    <span>{formatPrice(s.price)}</span>
                  )}
                </div>
              ))}
              {newlyBoughtPackages.map(cp => (
                <div key={cp.id} className="flex justify-between text-sm text-zinc-700 mt-0.5">
                  <span>Beli Paket: {cp.package_name}</span>
                  <span>{formatPrice(cp.paid_price)}</span>
                </div>
              ))}
              {(newlyBoughtPackages.length > 0 || (priceEditing && displayTotal !== calculatedTotal) || selectedServices.length > 1) && (
                <div className="flex justify-between text-[15px] font-extrabold text-zinc-900 mt-2 pt-2 border-t border-zinc-200 tnum">
                  <span>{newlyBoughtPackages.length > 0 ? 'Total Pesanan' : priceEditing && displayTotal !== calculatedTotal ? 'Total (diedit)' : 'Total'}</span>
                  <span>{formatPrice(grandTotal)}</span>
                </div>
              )}
              {serviceIds.length > 0 && (
                scheduleNow ? (
                  <p className="text-sm text-zinc-700 mt-1">
                    {format(parseISO(date), 'EEEE, d MMMM yyyy', { locale: id })} · {time.slice(0, 5)}{endTime ? ` → ${endTime.slice(0, 5)}` : ''}
                  </p>
                ) : (
                  <p className="text-sm text-amber-600 font-medium mt-1">Jadwal belum ditetapkan</p>
                )
              )}
              {serviceIds.length === 0 && (
                <p className="text-sm text-zinc-500 mt-1">Pembelian paket saja, tanpa janji kunjungan</p>
              )}
            </div>
          )}

          {error && <p className="text-sm text-red-500">{error}</p>}

          <button
            type="submit"
            disabled={loading || !customerId || (serviceIds.length === 0 && newlyBoughtPackageIds.length === 0)}
            className="w-full h-12 rounded-2xl bg-zinc-900 text-white font-semibold text-[15px] md:hover:bg-zinc-800 disabled:opacity-40 active:opacity-80"
          >
            {loading
              ? 'Menyimpan...'
              : serviceIds.length > 0
                ? 'Simpan Janji'
                : newlyBoughtPackageIds.length > 0 ? 'Selesaikan Pembelian Paket' : 'Pilih layanan dulu'}
          </button>

          <div style={{ height: 24 }} />
        </div>
      </form>

      {/* Date & Time edit bottom sheet */}
      {editingDateTime && (
        <div className="sheet">
          <div className="sheet-backdrop" onClick={() => setEditingDateTime(false)} />
          <div className="sheet-panel px-5 pt-5 pb-8 space-y-4">
            <div className="flex items-center justify-between mb-1">
              <h2 className="text-[17px] font-bold text-zinc-900">Ubah Tanggal &amp; Waktu</h2>
              <button type="button" onClick={() => setEditingDateTime(false)} aria-label="Tutup" className="w-9 h-9 rounded-full bg-zinc-100 flex items-center justify-center text-zinc-500 active:bg-zinc-200">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div>
              <label className="block text-[13px] font-semibold text-zinc-700 mb-1.5">Tanggal Baru</label>
              <input
                type="date"
                value={edDate}
                onChange={e => setEdDate(e.target.value)}
                className="field"
              />
            </div>

            <div>
              <label className="block text-[13px] font-semibold text-zinc-700 mb-1.5">Jam Mulai</label>
              <TimePicker value={edStart} onChange={setEdStart} />
            </div>
            <div>
              <label className="block text-[13px] font-semibold text-zinc-700 mb-1.5">Jam Selesai</label>
              <TimePicker value={edEnd || edStart} onChange={setEdEnd} />
            </div>

            {edDate && edStart && (
              <div className="px-4 py-3 rounded-2xl bg-accent">
                <p className="text-[14px] font-semibold text-accent-ink capitalize">
                  {format(parseISO(edDate), 'EEEE, d MMMM yyyy', { locale: id })}
                </p>
                <p className="text-[13px] text-accent-ink/70 mt-0.5 tnum">
                  {edStart}{edEnd ? ` → ${edEnd}` : ''}
                  {(() => {
                    const d = calcDuration(edStart, edEnd)
                    if (!d) return ''
                    return ` · ${d < 60 ? `${d} mnt` : d % 60 === 0 ? `${d / 60} jam` : `${Math.floor(d / 60)} jam ${d % 60} mnt`}`
                  })()}
                </p>
              </div>
            )}

            <button
              type="button"
              disabled={!edDate || !edStart}
              onClick={() => {
                setDate(edDate)
                setTime(edStart)
                setEndTime(edEnd)
                setEditingDateTime(false)
              }}
              className="w-full h-12 rounded-2xl bg-zinc-900 text-white font-semibold text-[15px] md:hover:bg-zinc-800 disabled:opacity-40 active:opacity-80"
            >
              Simpan
            </button>
          </div>
        </div>
      )}

      {/* All-customers bottom sheet */}
      {showCustomerList && (
        <div className="sheet">
          <div className="sheet-backdrop" onClick={() => setShowCustomerList(false)} />
          <div className="sheet-panel flex flex-col max-h-[80vh] overflow-hidden">
            <div className="flex items-center justify-between px-5 pt-5 pb-3">
              <h2 className="text-[17px] font-bold text-zinc-900">Pilih Pelanggan</h2>
              <button type="button" onClick={() => setShowCustomerList(false)} aria-label="Tutup" className="w-9 h-9 rounded-full bg-zinc-100 flex items-center justify-center text-zinc-500 active:bg-zinc-200">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="px-5 pb-3 border-b border-zinc-100">
              <input
                type="text"
                value={customerListSearch}
                onChange={e => setCustomerListSearch(e.target.value)}
                className="field py-2.5 text-[14px]"
                placeholder="Cari nama atau nomor..."
                autoFocus
              />
            </div>
            <div className="overflow-y-auto flex-1">
              {filteredAllCustomers.length === 0 ? (
                <p className="text-sm text-zinc-400 text-center py-10">
                  {allCustomers.length === 0 ? 'Memuat...' : 'Tidak ada hasil'}
                </p>
              ) : (
                filteredAllCustomers.map(c => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => selectCustomer(c)}
                    className="w-full flex items-center gap-3 px-5 py-3 border-b border-zinc-100/70 last:border-0 active:bg-zinc-50 md:hover:bg-zinc-50 text-left"
                  >
                    <div className="w-9 h-9 rounded-full bg-zinc-100 flex items-center justify-center flex-shrink-0">
                      <span className="text-sm font-bold text-zinc-700">{c.name.charAt(0).toUpperCase()}</span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-zinc-900 truncate">{c.name}</p>
                      <p className="text-xs text-zinc-500">{c.phone}</p>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {showBuyPackage && (
        <div className="sheet">
          <div className="sheet-backdrop" onClick={() => setShowBuyPackage(false)} />
          <div className="sheet-panel px-5 pt-5 pb-8 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="text-[17px] font-bold text-zinc-900">Beli Paket Baru</h2>
              <button onClick={() => setShowBuyPackage(false)} aria-label="Tutup" className="w-9 h-9 rounded-full bg-zinc-100 flex items-center justify-center text-zinc-500 active:bg-zinc-200">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div>
              <p className="text-[13px] font-semibold text-zinc-700 mb-2">Pilih Paket</p>
              <div className="space-y-2">
                {availablePackages.map(pkg => {
                  const selected = buyPackageId === pkg.id
                  // A package with no service can't be sold: it wouldn't know what it pays for
                  const noService = !pkg.service_id
                  return (
                    <button
                      key={pkg.id}
                      type="button"
                      onClick={() => selectBuyPackage(pkg)}
                      disabled={noService}
                      className="w-full flex items-center gap-3 p-3 rounded-2xl border text-left transition-colors disabled:opacity-50"
                      style={{ borderColor: selected ? '#A9C6FA' : '#E4E4E7', background: selected ? '#D6E6FF' : '#fff' }}
                    >
                      <div className="w-5 h-5 rounded-full border-2 flex items-center justify-center flex-shrink-0"
                        style={{ borderColor: selected ? '#0B1B3A' : '#D4D4D8' }}>
                        {selected && <div className="w-2.5 h-2.5 rounded-full bg-accent-ink" />}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-zinc-900">{pkg.name}</p>
                        {noService ? (
                          <p className="text-xs text-amber-600">Belum ada layanan. Isi dulu di Layanan → Paket → Edit</p>
                        ) : (
                          <p className="text-xs text-zinc-500">{pkg.service?.name} · {pkg.sessions}x sesi</p>
                        )}
                      </div>
                      <span className="text-sm font-semibold text-zinc-900 tnum">
                        {formatPrice(pkg.price)}
                      </span>
                    </button>
                  )
                })}
                {availablePackages.length === 0 && (
                  <p className="text-sm text-zinc-400 text-center py-4">Belum ada paket tersedia</p>
                )}
              </div>
            </div>

            {buyPackageId && (
              <>
                <div>
                  <label className="block text-[13px] font-semibold text-zinc-700 mb-1.5">Harga Dibayar (IDR)</label>
                  <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-500 text-sm">Rp</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={buyPriceRaw ? new Intl.NumberFormat('id-ID').format(Number(buyPriceRaw)) : ''}
                      onChange={e => setBuyPriceRaw(e.target.value.replace(/\D/g, ''))}
                      className="field pl-10"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[13px] font-semibold text-zinc-700 mb-1.5">Catatan (opsional)</label>
                  <input
                    type="text"
                    value={buyNotes}
                    onChange={e => setBuyNotes(e.target.value)}
                    className="field text-[14px]"
                    placeholder="Diskon, referral, dll..."
                  />
                </div>
              </>
            )}

            {buyError && <p className="text-sm text-red-500">{buyError}</p>}

            <button
              type="button"
              onClick={handleBuyPackage}
              disabled={buyingSaving || !buyPackageId}
              className="w-full h-12 rounded-2xl bg-zinc-900 text-white font-semibold text-[15px] md:hover:bg-zinc-800 disabled:opacity-40 active:opacity-80"
            >
              {buyingSaving ? 'Menyimpan...' : 'Konfirmasi Pembelian'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

export default function NewBookingPage() {
  return (
    <Suspense>
      <NewBookingForm />
    </Suspense>
  )
}
