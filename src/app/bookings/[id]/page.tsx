'use client'

import { useState, useEffect } from 'react'
import { useRouter, useParams } from 'next/navigation'
import { format, parseISO } from 'date-fns'
import { id } from 'date-fns/locale'
import type { BookingWithRelations, Service, CustomerPackage } from '@/types'
import TimePicker from '@/components/TimePicker'
import Nota from '@/components/Nota'
import { shareNota, notaCaption } from '@/lib/shareNota'
import { bookingPackageIds, coveredServiceIds, uncoveredAnyPackages } from '@/lib/packages'
import { LOCATION_LINES } from '@/lib/branch'

function formatPrice(price: number) {
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(price)
}

function formatPriceInput(val: string) {
  const digits = val.replace(/\D/g, '')
  if (!digits) return ''
  return new Intl.NumberFormat('id-ID').format(Number(digits))
}

// Which services and packages a booking uses, order-independent. Edit Layanan
// compares it before and after to tell whether the price needs recalculating.
function selectionKey(serviceIds: string[], packageIds: string[]) {
  return `${[...serviceIds].sort().join(',')}|${[...packageIds].sort().join(',')}`
}

const statusLabels: Record<string, string> = {
  confirmed: 'Konfirmasi',
  completed: 'Selesai',
  cancelled: 'Dibatalkan',
}

const statusColors: Record<string, { bg: string; text: string }> = {
  confirmed: { bg: '#D6E6FF', text: '#0B1B3A' },
  completed: { bg: '#ECFDF5', text: '#047857' },
  cancelled: { bg: '#FEF2F2', text: '#DC2626' },
}

export default function BookingDetailPage() {
  const router = useRouter()
  const { id: bookingId } = useParams<{ id: string }>()
  const [booking, setBooking] = useState<BookingWithRelations | null>(null)
  const [loading, setLoading] = useState(true)
  const [updating, setUpdating] = useState(false)
  const [showReschedule, setShowReschedule] = useState(false)
  const [rsDate, setRsDate] = useState('')
  const [rsStartTime, setRsStartTime] = useState('')
  const [rsEndTime, setRsEndTime] = useState('')
  const [rsSaving, setRsSaving] = useState(false)

  const [showNota, setShowNota] = useState(false)
  const [savingNota, setSavingNota] = useState(false)
  // the packages this booking used, so the receipt can show them as Rp 0 with sessions left
  const [notaPkgs, setNotaPkgs] = useState<CustomerPackage[]>([])
  const [showEditServices, setShowEditServices] = useState(false)
  const [allServices, setAllServices] = useState<Service[]>([])
  const [editServiceIds, setEditServiceIds] = useState<string[]>([])
  const [editPackages, setEditPackages] = useState<CustomerPackage[]>([])
  const [editUsePackageIds, setEditUsePackageIds] = useState<string[]>([])
  const [savingServices, setSavingServices] = useState(false)
  const [editError, setEditError] = useState('')
  // The booking's selection when Edit Layanan opened, and a typed-in price
  const [editSelectionAtOpen, setEditSelectionAtOpen] = useState('')
  const [editPriceEditing, setEditPriceEditing] = useState(false)
  const [editPriceRaw, setEditPriceRaw] = useState('')

  useEffect(() => {
    fetch(`/api/bookings/${bookingId}`)
      .then(r => r.ok ? r.json() : null)
      .then(data => { setBooking(data); setLoading(false) })
  }, [bookingId])

  // The packages this booking used, so a service they pay for reads as free
  // (and the booking isn't flagged "diedit" just because its total is Rp 0).
  const bookingCustomerId = booking?.customer_id
  const bookingPkgKey = booking ? bookingPackageIds(booking).join(',') : ''
  const [pkgsReady, setPkgsReady] = useState(false)
  useEffect(() => {
    if (!bookingCustomerId) return
    const ids = bookingPkgKey ? bookingPkgKey.split(',') : []
    if (ids.length === 0) { setNotaPkgs([]); setPkgsReady(true); return }
    setPkgsReady(false)
    let stale = false
    fetch(`/api/customer-packages?customer_id=${bookingCustomerId}`)
      .then(r => r.ok ? r.json() : [])
      .then((pkgs: CustomerPackage[]) => {
        if (stale) return
        setNotaPkgs(pkgs.filter(cp => ids.includes(cp.id)))
        setPkgsReady(true)
      })
      .catch(() => { if (!stale) setPkgsReady(true) })
    return () => { stale = true }
  }, [bookingCustomerId, bookingPkgKey])

  async function updateStatus(status: string) {
    setUpdating(true)
    const res = await fetch(`/api/bookings/${bookingId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    })
    if (res.ok) setBooking(await res.json())
    setUpdating(false)
  }

  async function deleteBooking() {
    if (!confirm('Hapus janji ini?')) return
    await fetch(`/api/bookings/${bookingId}`, { method: 'DELETE' })
    router.back()
  }

  function openReschedule() {
    if (!booking) return
    setRsDate(booking.date ?? format(new Date(), 'yyyy-MM-dd'))
    const startTime = booking.time?.slice(0, 5) ?? '09:00'
    setRsStartTime(startTime)
    if (booking.duration_minutes && booking.time) {
      const [h, m] = startTime.split(':').map(Number)
      const endTotal = h * 60 + m + booking.duration_minutes
      setRsEndTime(`${String(Math.floor(endTotal / 60)).padStart(2, '0')}:${String(endTotal % 60).padStart(2, '0')}`)
    } else {
      setRsEndTime('')
    }
    setShowReschedule(true)
  }

  async function saveReschedule() {
    if (!rsDate || !rsStartTime) return
    setRsSaving(true)
    const [sh, sm] = rsStartTime.split(':').map(Number)
    let duration: number | null = null
    if (rsEndTime) {
      const [eh, em] = rsEndTime.split(':').map(Number)
      const d = (eh * 60 + em) - (sh * 60 + sm)
      if (d > 0) duration = d
    }
    const res = await fetch(`/api/bookings/${bookingId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ date: rsDate, time: rsStartTime, duration_minutes: duration }),
    })
    if (res.ok) {
      setBooking(await res.json())
      setShowReschedule(false)
    }
    setRsSaving(false)
  }

  async function openEditServices() {
    if (!booking) return
    const current = (booking.services?.length ? booking.services : booking.service ? [booking.service] : []).map(s => s.id)
    const currentPkgIds = bookingPackageIds(booking)
    setEditServiceIds(current)
    setEditUsePackageIds(currentPkgIds)
    setEditSelectionAtOpen(selectionKey(current, currentPkgIds))
    setEditPriceEditing(false)
    setEditError('')
    const [svcRes, custPkgRes] = await Promise.all([
      allServices.length === 0 ? fetch('/api/services') : Promise.resolve(null),
      fetch(`/api/customer-packages?customer_id=${booking.customer_id}`),
    ])
    if (svcRes?.ok) setAllServices(await svcRes.json())
    const pkgs: CustomerPackage[] = custPkgRes.ok ? await custPkgRes.json() : []
    // Active packages, plus the ones this booking already uses even if that
    // used up their last session (status 'completed') so they can still be
    // seen and deselected here.
    setEditPackages(pkgs.filter(cp => cp.status === 'active' || currentPkgIds.includes(cp.id)))
    setShowEditServices(true)
  }

  const editChosenPackages = editPackages.filter(cp => editUsePackageIds.includes(cp.id))
  const editCoveredServiceIds = coveredServiceIds(editServiceIds, editChosenPackages)
  const editPackagesWithoutService = uncoveredAnyPackages(editServiceIds, editChosenPackages)
  const editTotal = allServices
    .filter(s => editServiceIds.includes(s.id))
    .reduce((sum, s) => sum + (editCoveredServiceIds.has(s.id) ? 0 : s.price), 0)
  // Same services and packages as when the sheet opened: keep the booking's own
  // price (a discount, or Rp 0) instead of recalculating it from list prices.
  const editKeepsPrice = booking?.custom_price != null && selectionKey(editServiceIds, editUsePackageIds) === editSelectionAtOpen
  const editNormalTotal = editKeepsPrice ? booking!.custom_price! : editTotal
  const editFinalTotal = editPriceEditing && editPriceRaw.trim() !== '' ? Number(editPriceRaw) : editNormalTotal

  function toggleEditPackage(cp: CustomerPackage) {
    setEditPriceEditing(false)
    if (editUsePackageIds.includes(cp.id)) {
      setEditUsePackageIds(prev => prev.filter(pid => pid !== cp.id))
      return
    }
    // One package per service — a second package for the same service swaps in
    const sameServiceIds = cp.service_id
      ? editPackages.filter(other => other.id !== cp.id && other.service_id === cp.service_id).map(other => other.id)
      : []
    setEditUsePackageIds(prev => [...prev.filter(pid => !sameServiceIds.includes(pid)), cp.id])
    if (cp.service_id && !editServiceIds.includes(cp.service_id)) {
      setEditServiceIds(prev => [...prev, cp.service_id!])
    }
  }

  function toggleEditService(serviceId: string) {
    setEditPriceEditing(false)
    if (editServiceIds.includes(serviceId)) {
      setEditServiceIds(prev => prev.filter(x => x !== serviceId))
      // drop any package that was covering the removed service
      const coveringIds = editPackages.filter(cp => cp.service_id === serviceId).map(cp => cp.id)
      setEditUsePackageIds(prev => prev.filter(pid => !coveringIds.includes(pid)))
    } else {
      setEditServiceIds(prev => [...prev, serviceId])
    }
  }

  async function saveEditServices() {
    if (editServiceIds.length === 0) return
    setSavingServices(true)
    setEditError('')
    const res = await fetch(`/api/bookings/${bookingId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ service_ids: editServiceIds, custom_price: editFinalTotal, customer_package_ids: editUsePackageIds }),
    }).catch(() => null)
    if (res?.ok) {
      setBooking(await res.json())
      setShowEditServices(false)
    } else {
      const data = res ? await res.json().catch(() => null) : null
      setEditError(data?.error ?? 'Gagal menyimpan. Coba lagi.')
    }
    setSavingServices(false)
  }

  async function openNota() {
    if (!booking) return
    const pkgIds = bookingPackageIds(booking)
    if (pkgIds.length > 0) {
      const res = await fetch(`/api/customer-packages?customer_id=${booking.customer_id}`)
      const pkgs: CustomerPackage[] = res.ok ? await res.json() : []
      setNotaPkgs(pkgs.filter(cp => pkgIds.includes(cp.id)))
    } else {
      setNotaPkgs([])
    }
    setShowNota(true)
  }

  async function sendNotaImage() {
    setSavingNota(true)
    await shareNota(
      'nota-print',
      `nota-${bookingId.slice(-8).toUpperCase()}.png`,
      'Nota Pembayaran',
      notaCaption(booking?.customer?.name ?? '', 'treatment'),
    )
    setSavingNota(false)
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-[100dvh] bg-white">
        <div className="w-6 h-6 rounded-full border-2 border-zinc-900 border-t-transparent animate-spin" />
      </div>
    )
  }

  if (!booking) {
    return (
      <div className="flex flex-col items-center justify-center h-[100dvh] gap-3">
        <p className="text-zinc-500">Janji tidak ditemukan</p>
        <button onClick={() => router.back()} className="h-10 px-4 rounded-full bg-zinc-100 text-[13.5px] font-semibold text-zinc-900">Kembali</button>
      </div>
    )
  }

  const waPhone = (booking.customer?.phone ?? '').replace(/^0/, '62').replace(/[^0-9]/g, '')
  const dateFormatted = booking.date ? format(parseISO(booking.date), 'EEEE, d MMMM yyyy', { locale: id }) : null
  const svcList = booking.services?.length ? booking.services : booking.service ? [booking.service] : []
  const svcLine = svcList.map(s => `• ${s.name}`).join('\n') || 'Layanan'
  const totalPrice = booking.custom_price ?? svcList.reduce((s, x) => s + x.price, 0)
  const svcNames = svcList.map(s => s.name).join(', ') || 'Layanan'
  const waMsg = encodeURIComponent(
    `Halo ${booking.customer?.name},\n\n` +
    `Berikut konfirmasi janji Anda di Loome Hair Removal:\n\n` +
    `📋 Layanan: ${svcNames}\n` +
    (dateFormatted ? `📅 Tanggal: ${dateFormatted}\n` : '') +
    (booking.time ? `⏰ Waktu: ${booking.time.slice(0, 5)}\n` : '') +
    `\n${LOCATION_LINES}` +
    `Ditunggu kedatangannya! 💚`
  )
  const waReminderMsg = encodeURIComponent(
    `Halo ${booking.customer?.name},\n` +
    `Kami ingin mengingatkan jadwal treatment kakak pada:\n\n` +
    `📋 Layanan: ${svcNames}\n` +
    (dateFormatted ? `📅 Tanggal: ${dateFormatted}\n` : '') +
    (booking.time ? `⏰ Waktu: ${booking.time.slice(0, 5)}\n` : '') +
    `\n${LOCATION_LINES}` +
    `Mohon dibantu konfirmasi dengan memilih salah satu jawaban: Hadir, Batal, Reschedule.\n` +
    `Terimakasih banyak kak! 💚`
  )

  const sc = statusColors[booking.status]
  const usedPackageCount = bookingPackageIds(booking).length
  const detailServices = booking.services?.length ? booking.services : booking.service ? [booking.service] : []
  const coveredNow = pkgsReady ? coveredServiceIds(detailServices.map(s => s.id), notaPkgs) : new Set<string>()

  return (
    <div className="flex flex-col h-[100dvh] bg-white">
      <header className="flex-shrink-0 page-narrow pt-4 md:pt-8 pb-1">
        <div className="flex items-center justify-between">
        <button onClick={() => router.back()} aria-label="Kembali" className="w-10 h-10 rounded-full flex items-center justify-center -ml-1 bg-zinc-100 text-zinc-700 active:bg-zinc-200 md:hover:bg-zinc-200">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M15 19l-7-7 7-7" />
          </svg>
        </button>
        <button onClick={deleteBooking} aria-label="Hapus janji" className="w-10 h-10 rounded-full flex items-center justify-center bg-red-50 text-red-500 active:bg-red-100 md:hover:bg-red-100">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
          </svg>
        </button>
        </div>
        <h1 className="page-title mt-4">Detail Janji</h1>
      </header>

      <div className="flex-1 overflow-y-auto pb-12">
        {/* Status badge */}
        <div className="page-narrow pt-3 pb-1 flex items-center gap-2 flex-wrap">
          <span
            className="inline-flex items-center h-7 px-3 rounded-full text-[12.5px] font-semibold"
            style={{ background: sc.bg, color: sc.text }}
          >
            {statusLabels[booking.status]}
          </span>
          {usedPackageCount > 0 && (
            <span className="inline-flex items-center gap-1 h-7 px-3 rounded-full text-[12.5px] font-semibold bg-violet-100 text-violet-700">
              <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
              </svg>
              {usedPackageCount > 1 ? `Dari ${usedPackageCount} Paket` : 'Dari Paket'}
            </span>
          )}
        </div>

        {/* Main info */}
        <div className="page-narrow py-4 space-y-3">
          <button
            onClick={() => router.push(`/customers/${booking.customer_id}`)}
            className="w-full flex items-center gap-3.5 p-4 rounded-[20px] border border-zinc-200/80 bg-white active:bg-zinc-50 md:hover:border-zinc-300 transition-colors text-left"
          >
            <div className="w-12 h-12 rounded-full bg-zinc-100 flex items-center justify-center flex-shrink-0">
              <span className="text-lg font-extrabold text-zinc-700">{booking.customer?.name?.charAt(0)?.toUpperCase() ?? '?'}</span>
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-[16px] font-bold text-zinc-900 truncate">{booking.customer?.name}</p>
              <p className="text-[13px] text-zinc-500 mt-0.5 tnum">{booking.customer?.phone}</p>
            </div>
            <svg className="w-4 h-4 text-zinc-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
          </button>

          <div className="p-4 rounded-[20px] bg-zinc-50 border border-zinc-200/60 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-5 pt-0.5 flex-shrink-0">
                <svg className="w-4 h-4 text-zinc-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                </svg>
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between mb-1">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-400">Layanan</p>
                  {booking.status === 'confirmed' && (
                    <button onClick={openEditServices} className="h-7 px-3 rounded-full bg-white border border-zinc-200 text-[12px] text-zinc-700 font-semibold active:bg-zinc-100">Edit</button>
                  )}
                </div>
                {detailServices.map(s => (
                  <div key={s.id} className="flex justify-between items-center">
                    <p className="text-[14px] font-semibold text-zinc-900">{s.name}</p>
                    {coveredNow.has(s.id) ? (
                      <span className="text-[11px] font-bold text-violet-700 bg-violet-100 px-2 py-0.5 rounded-full">GRATIS</span>
                    ) : (
                      <p className="text-[12.5px] text-zinc-500 tnum">{formatPrice(s.price)}</p>
                    )}
                  </div>
                ))}
                {detailServices.length === 0 && <p className="text-sm text-zinc-400">—</p>}
                {(() => {
                  const svcList = detailServices
                  // What the services cost once the booking's packages have paid for theirs
                  const expectedTotal = svcList.reduce((s, x) => s + (coveredNow.has(x.id) ? 0 : x.price), 0)
                  const total = booking.custom_price ?? expectedTotal
                  if (svcList.length === 0) return null
                  const priceEdited = pkgsReady && booking.custom_price != null && booking.custom_price !== expectedTotal
                  return (
                    <div className="flex justify-between items-center mt-2 pt-2 border-t border-zinc-200">
                      <p className="text-xs font-semibold text-zinc-600">
                        Total{priceEdited ? ' (diedit)' : ''}
                      </p>
                      <p className="text-[15px] font-extrabold text-zinc-900 tnum">{formatPrice(total)}</p>
                    </div>
                  )
                })()}
                {booking.dp_amount > 0 && (() => {
                  const remaining = Math.max(totalPrice - booking.dp_amount, 0)
                  return (
                    <div className="mt-2 pt-2 border-t border-zinc-200 space-y-1">
                      <div className="flex justify-between items-center">
                        <span className="text-xs text-zinc-500">DP Diterima</span>
                        <span className="text-[12.5px] font-semibold text-emerald-600 tnum">+ {formatPrice(booking.dp_amount)}</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-xs font-semibold text-zinc-700">Sisa Pembayaran</span>
                        <span className="text-[12.5px] font-bold text-amber-600 tnum">{formatPrice(remaining)}</span>
                      </div>
                    </div>
                  )
                })()}
              </div>
            </div>

            <div className="flex items-start gap-3">
              <div className="w-5 pt-0.5 flex-shrink-0">
                <svg className="w-4 h-4 text-zinc-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
              </div>
              <div className="flex-1">
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-400 mb-1">Tanggal & Waktu</p>
                {dateFormatted && booking.time ? (
                  <>
                    <p className="text-[14px] font-semibold text-zinc-900 capitalize">{dateFormatted}</p>
                    <p className="text-[13px] text-zinc-500 mt-0.5 tnum">{booking.time.slice(0, 5)}</p>
                  </>
                ) : (
                  <div className="flex items-center justify-between">
                    <p className="text-[14px] font-semibold text-amber-600">Belum dijadwalkan</p>
                    <button onClick={openReschedule} className="h-8 px-3 rounded-full bg-zinc-900 text-white text-[12px] font-semibold active:opacity-80">
                      Atur Jadwal
                    </button>
                  </div>
                )}
              </div>
            </div>

            {booking.notes && (
              <div className="flex items-start gap-3">
                <div className="w-5 pt-0.5 flex-shrink-0">
                  <svg className="w-4 h-4 text-zinc-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                  </svg>
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-400 mb-1">Catatan</p>
                  <p className="text-[14px] text-zinc-900 whitespace-pre-wrap">{booking.notes}</p>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Actions */}
        <div className="page-narrow space-y-2.5">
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
          <a
            href={`https://wa.me/${waPhone}?text=${waReminderMsg}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-center gap-2 w-full h-12 rounded-2xl bg-[#25D366]/10 text-[#128C4A] font-semibold text-[14px] active:bg-[#25D366]/20"
          >
            <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
              <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
            </svg>
            Kirim Reminder WhatsApp
          </a>

          {booking.status === 'completed' && (
            <button
              onClick={openNota}
              className="flex items-center justify-center gap-2 w-full h-12 rounded-2xl border border-zinc-200 text-zinc-700 font-semibold text-[14px] active:bg-zinc-50 md:hover:bg-zinc-50"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
              </svg>
              Cetak Nota
            </button>
          )}

          {booking.status !== 'cancelled' && booking.status !== 'completed' && (
            <button
              onClick={openReschedule}
              className="w-full h-12 rounded-2xl border border-zinc-300 text-zinc-900 text-[14px] font-semibold active:bg-zinc-50 md:hover:bg-zinc-50"
            >
              {booking.date ? 'Jadwalkan Ulang' : 'Atur Jadwal'}
            </button>
          )}

          {booking.dp_amount > 0 && totalPrice > booking.dp_amount && booking.status !== 'completed' && booking.status !== 'cancelled' && (
            <div className="flex items-center gap-3 p-3.5 rounded-2xl bg-amber-50 border border-amber-200/70">
              <svg className="w-5 h-5 text-amber-500 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <div className="flex-1 min-w-0">
                <p className="text-[13px] font-bold text-amber-800">Tagih sisa pembayaran</p>
                <p className="text-[12.5px] text-amber-700 mt-0.5 tnum">
                  {formatPrice(Math.max(totalPrice - booking.dp_amount, 0))} belum dibayar
                </p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5 pt-1">
            {booking.status !== 'completed' && (
              <button
                onClick={() => updateStatus('completed')}
                disabled={updating}
                className="h-12 rounded-2xl bg-zinc-900 text-white text-[14px] font-semibold active:opacity-80 md:hover:bg-zinc-800 disabled:opacity-50"
              >
                Tandai Selesai
              </button>
            )}
            {booking.status !== 'cancelled' && (
              <button
                onClick={() => updateStatus('cancelled')}
                disabled={updating}
                className="h-12 rounded-2xl bg-red-50 text-red-600 text-[14px] font-semibold active:bg-red-100 md:hover:bg-red-100 disabled:opacity-50"
              >
                Batalkan
              </button>
            )}
            {booking.status === 'cancelled' && (
              <button
                onClick={() => updateStatus('confirmed')}
                disabled={updating}
                className="h-12 rounded-2xl bg-accent text-accent-ink text-[14px] font-semibold active:opacity-80 disabled:opacity-50 col-span-2"
              >
                Konfirmasi Ulang
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Reschedule bottom sheet */}
      {showReschedule && (
        <div className="sheet">
          <div className="sheet-backdrop" onClick={() => setShowReschedule(false)} />
          <div className="sheet-panel px-5 pt-5 pb-8 space-y-4">
            <div className="flex items-center justify-between mb-1">
              <h2 className="text-[17px] font-bold text-zinc-900">{booking.date ? 'Jadwalkan Ulang' : 'Atur Jadwal'}</h2>
              <button onClick={() => setShowReschedule(false)} aria-label="Tutup" className="w-9 h-9 rounded-full bg-zinc-100 flex items-center justify-center text-zinc-500 active:bg-zinc-200">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div>
              <label className="block text-[13px] font-semibold text-zinc-700 mb-1.5">Tanggal Baru</label>
              <input
                type="date"
                value={rsDate}
                onChange={e => setRsDate(e.target.value)}
                className="field"
              />
            </div>

            <div>
              <label className="block text-[13px] font-semibold text-zinc-700 mb-1.5">Jam Mulai</label>
              <TimePicker value={rsStartTime} onChange={setRsStartTime} />
            </div>
            <div>
              <label className="block text-[13px] font-semibold text-zinc-700 mb-1.5">Jam Selesai</label>
              <TimePicker value={rsEndTime || rsStartTime} onChange={setRsEndTime} />
            </div>

            {rsDate && rsStartTime && (
              <div className="px-4 py-3 rounded-2xl bg-accent">
                <p className="text-[14px] font-semibold text-accent-ink capitalize">
                  {format(parseISO(rsDate), 'EEEE, d MMMM yyyy', { locale: id })}
                </p>
                <p className="text-[13px] text-accent-ink/70 mt-0.5 tnum">
                  {rsStartTime}{rsEndTime ? ` → ${rsEndTime}` : ''}
                  {rsEndTime && (() => {
                    const [sh, sm] = rsStartTime.split(':').map(Number)
                    const [eh, em] = rsEndTime.split(':').map(Number)
                    const dur = (eh * 60 + em) - (sh * 60 + sm)
                    if (dur <= 0) return null
                    return ` · ${dur < 60 ? `${dur} mnt` : dur % 60 === 0 ? `${dur / 60} jam` : `${Math.floor(dur / 60)} jam ${dur % 60} mnt`}`
                  })()}
                </p>
              </div>
            )}

            <button
              onClick={saveReschedule}
              disabled={rsSaving || !rsDate || !rsStartTime}
              className="w-full h-12 rounded-2xl bg-zinc-900 text-white font-semibold text-[15px] md:hover:bg-zinc-800 disabled:opacity-40 active:opacity-80"
            >
              {rsSaving ? 'Menyimpan...' : 'Simpan Jadwal Baru'}
            </button>
          </div>
        </div>
      )}

      {/* Nota modal */}
      {showNota && (
        <div className="sheet">
          <div className="sheet-backdrop" onClick={() => setShowNota(false)} />
          <div className="sheet-panel px-5 pt-5 pb-8 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-[17px] font-bold text-zinc-900">Nota Pembayaran</h2>
              <button onClick={() => setShowNota(false)} aria-label="Tutup" className="w-9 h-9 rounded-full bg-zinc-100 flex items-center justify-center text-zinc-500 active:bg-zinc-200">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {(() => {
              // A service paid by one of the booking's packages shows Rp 0 and
              // the sessions left, instead of a "Potongan paket" line.
              const pkgByService = new Map(notaPkgs.filter(cp => cp.service_id).map(cp => [cp.service_id!, cp]))
              const coveringIds = new Set<string>()
              const items = svcList.length
                ? svcList.map(s => {
                    const cp = pkgByService.get(s.id)
                    if (!cp) return { name: s.name, price: s.price }
                    coveringIds.add(cp.id)
                    const left = Math.max(cp.sessions_total - cp.sessions_used, 0)
                    const tag = left > 0
                      ? `Paket · sisa ${left} dari ${cp.sessions_total} sesi`
                      : `Paket selesai · ${cp.sessions_total} sesi telah digunakan`
                    return { name: s.name, price: 0, tag }
                  })
                : [{ name: 'Layanan', price: totalPrice }]
              const subtotal = items.reduce((s, x) => s + x.price, 0)
              const diff = totalPrice - subtotal
              // a package with no service set (e.g. the Festive ones) can't be matched to a line
              const unmatchedPackage = usedPackageCount > coveringIds.size
              return (
                <Nota
                  id="nota-print"
                  title="Nota Pembayaran"
                  refCode={bookingId.slice(-8).toUpperCase()}
                  info={[
                    { label: 'Pelanggan', value: booking.customer?.name ?? '-' },
                    ...(booking.customer?.phone ? [{ label: 'No. Telepon', value: booking.customer.phone }] : []),
                    ...(booking.date ? [{ label: 'Tanggal', value: format(parseISO(booking.date), 'EEE, d MMM yyyy', { locale: id }) }] : []),
                    ...(booking.time ? [{ label: 'Jam', value: booking.time.slice(0, 5) }] : []),
                  ]}
                  itemsLabel="Layanan"
                  items={items}
                  subtotal={diff !== 0 ? subtotal : undefined}
                  adjustment={diff !== 0
                    ? { label: diff < 0 ? (unmatchedPackage ? 'Potongan paket' : 'Diskon') : 'Penyesuaian', amount: diff }
                    : undefined}
                  total={totalPrice}
                  deposit={booking.dp_amount > 0 ? booking.dp_amount : undefined}
                />
              )
            })()}

            <button
              onClick={sendNotaImage}
              disabled={savingNota}
              className="mt-5 flex items-center justify-center gap-2 w-full h-12 rounded-2xl bg-zinc-900 text-white font-semibold text-[15px] md:hover:bg-zinc-800 active:opacity-80 disabled:opacity-50"
            >
              {savingNota ? (
                <div className="w-5 h-5 rounded-full border-2 border-white border-t-transparent animate-spin" />
              ) : (
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8.684 13.342a4 4 0 100-2.684m0 2.684a4 4 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a4 4 0 105.367-5.367 4 4 0 00-5.367 5.367zm0 11.316a4 4 0 105.367 5.367 4 4 0 00-5.367-5.367z" />
                </svg>
              )}
              {savingNota ? 'Mengirim...' : 'Kirim Nota'}
            </button>
          </div>
        </div>
      )}

      {/* Edit services bottom sheet */}
      {showEditServices && (
        <div className="sheet">
          <div className="sheet-backdrop" onClick={() => setShowEditServices(false)} />
          <div className="sheet-panel px-5 pt-5 pb-8 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-[17px] font-bold text-zinc-900">Edit Layanan</h2>
              <button onClick={() => setShowEditServices(false)} aria-label="Tutup" className="w-9 h-9 rounded-full bg-zinc-100 flex items-center justify-center text-zinc-500 active:bg-zinc-200">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="overflow-y-auto flex-1 mb-4 space-y-4">
              {editPackages.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-zinc-500 uppercase tracking-wide mb-2">
                    Paket Aktif
                    {editPackages.length > 1 && <span className="normal-case tracking-normal font-normal text-zinc-400"> · bisa pilih lebih dari satu</span>}
                  </p>
                  <div className="space-y-2">
                    {editPackages.map(cp => {
                      const selected = editUsePackageIds.includes(cp.id)
                      const remaining = cp.sessions_total - cp.sessions_used
                      return (
                        <button
                          key={cp.id}
                          type="button"
                          onClick={() => toggleEditPackage(cp)}
                          className="w-full flex items-center gap-3 p-3 rounded-2xl border text-left active:opacity-80 transition-colors"
                          style={{ borderColor: selected ? '#A9C6FA' : '#E4E4E7', background: selected ? '#D6E6FF' : '#fff' }}
                        >
                          <div className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0"
                            style={{ background: selected ? 'rgba(255,255,255,0.75)' : '#F4F4F5' }}>
                            <svg className="w-4 h-4" style={{ color: selected ? '#0B1B3A' : '#18181B' }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
                            </svg>
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-semibold truncate" style={{ color: selected ? '#0B1B3A' : '#18181B' }}>{cp.package_name}</p>
                            <p className="text-xs mt-0.5" style={{ color: selected ? 'rgba(11,27,58,0.6)' : '#71717A' }}>
                              {remaining} sesi tersisa · {cp.service?.name ?? 'Semua layanan'}
                            </p>
                          </div>
                          <span className="text-[10px] font-bold flex-shrink-0 px-2 py-1 rounded-full"
                            style={{ background: selected ? 'rgba(255,255,255,0.75)' : '#F4F4F5', color: selected ? '#0B1B3A' : '#18181B' }}>
                            {selected ? 'Aktif' : 'Gunakan'}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                  <div className="h-px bg-zinc-100 mt-3" />
                </div>
              )}
              {editPackagesWithoutService > 0 && (
                <p className="rounded-xl bg-amber-50 px-3 py-2 text-[12.5px] leading-snug text-amber-700">
                  Pilih {editPackagesWithoutService} layanan untuk paket &quot;Semua layanan&quot; (1 paket = 1 layanan).
                </p>
              )}
              <div className="space-y-2">
              {allServices.filter(s => {
                const customerGender = booking?.customer?.gender ?? null
                const genderOk = !customerGender || s.gender_target === 'all' || s.gender_target === customerGender
                return (s.is_active && genderOk) || editServiceIds.includes(s.id)
              }).map(s => {
                const selected = editServiceIds.includes(s.id)
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => toggleEditService(s.id)}
                    className="w-full flex items-center gap-3 p-3 rounded-2xl border text-left active:opacity-80 transition-colors"
                    style={{ borderColor: selected ? '#A9C6FA' : '#E4E4E7', background: selected ? '#D6E6FF' : '#fff' }}
                  >
                    <div className="w-5 h-5 rounded-md flex items-center justify-center flex-shrink-0 border-2"
                      style={{ borderColor: selected ? '#0B1B3A' : '#D4D4D8', background: selected ? '#0B1B3A' : 'transparent' }}>
                      {selected && <svg className="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" /></svg>}
                    </div>
                    <span className="text-sm font-semibold text-zinc-900 flex-1">{s.name}</span>
                    {editCoveredServiceIds.has(s.id)
                      ? <span className="text-[11px] font-bold text-violet-700 bg-violet-100 px-2 py-0.5 rounded-full">GRATIS</span>
                      : <span className="text-sm font-semibold" style={{ color: selected ? '#0B1B3A' : '#71717A' }}>{formatPrice(s.price)}</span>
                    }
                  </button>
                )
              })}
              </div>
            </div>
            {editServiceIds.length > 0 && (
              <div className="px-1 mb-3">
                <div className="flex justify-between items-center">
                  <span className="text-sm text-zinc-500">
                    Total baru{!editPriceEditing && editFinalTotal !== editTotal ? ' (diedit)' : ''}
                  </span>
                  {!editPriceEditing ? (
                    <div className="flex items-center gap-2">
                      <span className="text-[16px] font-extrabold text-zinc-900 tnum">{formatPrice(editFinalTotal)}</span>
                      <button
                        type="button"
                        onClick={() => { setEditPriceRaw(String(editFinalTotal)); setEditPriceEditing(true) }}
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
                        value={formatPriceInput(editPriceRaw)}
                        onChange={e => setEditPriceRaw(e.target.value.replace(/\D/g, ''))}
                        className="w-32 text-right px-2.5 py-1.5 rounded-xl border border-accent-line text-base font-bold text-zinc-900 bg-white focus:outline-none focus:ring-4 focus:ring-accent tnum"
                        autoFocus
                      />
                      <button
                        type="button"
                        onClick={() => setEditPriceEditing(false)}
                        className="text-xs text-zinc-400 underline active:text-zinc-600"
                      >
                        Reset
                      </button>
                    </div>
                  )}
                </div>
                {editPriceEditing && editFinalTotal !== editTotal && (
                  <p className="text-xs text-zinc-400 mt-1 text-right">Harga normal: {formatPrice(editTotal)}</p>
                )}
              </div>
            )}
            {editError && <p className="px-1 mb-3 text-sm text-red-500">{editError}</p>}
            <button
              onClick={saveEditServices}
              disabled={savingServices || editServiceIds.length === 0}
              className="w-full h-12 rounded-2xl bg-zinc-900 text-white font-semibold text-[15px] md:hover:bg-zinc-800 disabled:opacity-40 active:opacity-80"
            >
              {savingServices ? 'Menyimpan...' : 'Simpan Layanan'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
