'use client'

import { useState, useEffect } from 'react'
import { useRouter, useParams } from 'next/navigation'
import { format, parseISO } from 'date-fns'
import { id } from 'date-fns/locale'
import type { Customer, BookingWithRelations, CustomerPackage } from '@/types'
import { MAPS_LINK } from '@/lib/branch'

function formatPrice(price: number) {
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(price)
}

const WA_ICON = (
  <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
  </svg>
)

export default function CustomerProfilePage() {
  const router = useRouter()
  const { id: customerId } = useParams<{ id: string }>()

  const [customer, setCustomer] = useState<Customer | null>(null)
  const [bookings, setBookings] = useState<BookingWithRelations[]>([])
  const [loading, setLoading] = useState(true)
  const [deleting, setDeleting] = useState(false)

  const [isEditing, setIsEditing] = useState(false)
  const [editName, setEditName] = useState('')
  const [editPhone, setEditPhone] = useState('')
  const [editGender, setEditGender] = useState<'male' | 'female' | ''>('')
  const [saving, setSaving] = useState(false)
  const [editError, setEditError] = useState('')

  const [editingNotes, setEditingNotes] = useState(false)
  const [notesInput, setNotesInput] = useState('')
  const [notesSaving, setNotesSaving] = useState(false)

  const [customerPackages, setCustomerPackages] = useState<CustomerPackage[]>([])

  useEffect(() => {
    async function load() {
      const [custRes, pkgRes] = await Promise.all([
        fetch(`/api/customers/${customerId}`),
        fetch(`/api/customer-packages?customer_id=${customerId}`),
      ])
      if (custRes.ok) {
        const data = await custRes.json()
        setCustomer(data.customer)
        setBookings(data.bookings)
      }
      if (pkgRes.ok) setCustomerPackages(await pkgRes.json())
      setLoading(false)
    }
    load()
  }, [customerId])

  function goToBuatJanji() {
    if (!customer) return
    const params = new URLSearchParams({ customer_id: customerId, customer_name: customer.name })
    if (customer.gender) params.set('customer_gender', customer.gender)
    router.push(`/bookings/new?${params.toString()}`)
  }

  const completedBookings = bookings.filter(b => b.status === 'completed')
  const serviceCount: Record<string, number> = {}
  completedBookings.forEach(b => {
    if (b.service?.name) serviceCount[b.service.name] = (serviceCount[b.service.name] ?? 0) + 1
  })
  const topService = Object.entries(serviceCount).sort((a, b) => b[1] - a[1])[0]?.[0]

  const todayStr = format(new Date(), 'yyyy-MM-dd')
  const upcomingBookings = bookings.filter(b => b.status === 'confirmed' && !!b.date && b.date >= todayStr)
  const nextBooking = upcomingBookings
    .slice()
    .sort((a, b) => a.date!.localeCompare(b.date!) || (a.time ?? '').localeCompare(b.time ?? ''))[0]

  function startEdit() {
    if (!customer) return
    setEditName(customer.name)
    setEditPhone(customer.phone)
    setEditGender(customer.gender ?? '')
    setEditError('')
    setIsEditing(true)
  }

  async function handleSaveEdit() {
    if (!editName.trim()) { setEditError('Nama tidak boleh kosong'); return }
    setSaving(true)
    setEditError('')
    const res = await fetch(`/api/customers/${customerId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: editName.trim(), phone: editPhone.trim(), gender: editGender || null }),
    })
    if (res.ok) {
      setCustomer(await res.json())
      setIsEditing(false)
    } else {
      setEditError('Gagal menyimpan perubahan')
    }
    setSaving(false)
  }

  async function saveNotes() {
    setNotesSaving(true)
    const res = await fetch(`/api/customers/${customerId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ notes: notesInput.trim() || null }),
    })
    if (res.ok) {
      setCustomer(await res.json())
      setEditingNotes(false)
    }
    setNotesSaving(false)
  }

  async function handleDelete() {
    if (!confirm(`Hapus pelanggan "${customer?.name}"? Data tetap tersimpan dan bisa dipulihkan.`)) return
    setDeleting(true)
    await fetch(`/api/customers/${customerId}`, { method: 'DELETE' })
    router.push('/customers')
  }

  async function handleRestore() {
    setDeleting(true)
    await fetch(`/api/customers/${customerId}`, { method: 'POST' })
    const res = await fetch(`/api/customers/${customerId}`)
    if (res.ok) { const data = await res.json(); setCustomer(data.customer) }
    setDeleting(false)
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-[100dvh] bg-white">
        <div className="w-6 h-6 rounded-full border-2 border-zinc-900 border-t-transparent animate-spin" />
      </div>
    )
  }

  if (!customer) {
    return (
      <div className="flex flex-col items-center justify-center h-[100dvh] bg-white gap-3">
        <p className="text-zinc-500">Pelanggan tidak ditemukan</p>
        <button onClick={() => router.push('/customers')} className="h-10 px-4 rounded-full bg-zinc-100 text-[13.5px] font-semibold text-zinc-900">Kembali</button>
      </div>
    )
  }

  const waPhone = customer.phone.replace(/^0/, '62').replace(/[^0-9]/g, '')

  const nextBookingSvcNames = nextBooking
    ? (nextBooking.services?.length ? nextBooking.services.map(s => s.name).join(', ') : nextBooking.service?.name ?? 'Layanan')
    : null

  const waReminderMsg = nextBooking ? encodeURIComponent(
    `Halo ${customer.name},\n` +
    `Kami ingin mengingatkan jadwal treatment kakak pada:\n\n` +
    `📋 Layanan: ${nextBookingSvcNames}\n` +
    (nextBooking.date ? `📅 Tanggal: ${format(parseISO(nextBooking.date), 'EEEE, d MMMM yyyy', { locale: id })}\n` : '') +
    (nextBooking.time ? `⏰ Waktu: ${nextBooking.time.slice(0, 5)}\n` : '') +
    `\n` +
    `Lokasi:\n📍Loome Hair Removal\n${MAPS_LINK}\n\n` +
    `Mohon dibantu konfirmasi dengan memilih salah satu jawaban: Hadir, Batal, Reschedule.\n` +
    `Terimakasih banyak kak! 💚`
  ) : null

  return (
    <div className="flex flex-col h-[100dvh] bg-white">
      <header className="flex-shrink-0 page-narrow pt-4 md:pt-8 pb-1 flex items-center gap-2">
        <button onClick={() => router.back()} aria-label="Kembali" className="w-10 h-10 rounded-full flex items-center justify-center -ml-1 bg-zinc-100 text-zinc-700 active:bg-zinc-200 md:hover:bg-zinc-200">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M15 19l-7-7 7-7" />
          </svg>
        </button>
        <h1 className="sr-only">Profil Pelanggan</h1>
        <div className="flex-1" />
        {customer.is_deleted ? (
          <button onClick={handleRestore} disabled={deleting} className="h-10 px-4 text-[13px] font-semibold text-accent-ink bg-accent rounded-full active:opacity-80 disabled:opacity-50">
            Pulihkan
          </button>
        ) : (
          <>
            <button onClick={startEdit} aria-label="Ubah profil" className="w-10 h-10 rounded-full flex items-center justify-center bg-zinc-100 text-zinc-700 active:bg-zinc-200 md:hover:bg-zinc-200">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
              </svg>
            </button>
            <button onClick={handleDelete} disabled={deleting} aria-label="Hapus pelanggan" className="w-10 h-10 rounded-full flex items-center justify-center bg-red-50 text-red-500 active:bg-red-100 md:hover:bg-red-100 disabled:opacity-50">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
              </svg>
            </button>
          </>
        )}
      </header>

      <div className="flex-1 overflow-y-auto pb-12">
        {/* Profile card */}
        <div className="page-narrow pt-4 pb-6">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-full bg-zinc-100 flex items-center justify-center flex-shrink-0">
              <span className="text-2xl font-extrabold text-zinc-700">{customer.name.charAt(0).toUpperCase()}</span>
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-[26px] font-extrabold tracking-tight leading-tight text-zinc-900">{customer.name}</h2>
                {customer.is_deleted && (
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-red-50 text-red-600">Dihapus</span>
                )}
                {customer.gender && (
                  <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${customer.gender === 'female' ? 'bg-rose-50 text-rose-600' : 'bg-sky-50 text-sky-700'}`}>
                    {customer.gender === 'female' ? '♀ Wanita' : '♂ Pria'}
                  </span>
                )}
              </div>
              <p className="text-[14px] text-zinc-500 mt-1 tnum">{customer.phone}</p>
            </div>
          </div>

          <div className="flex gap-2.5 mt-5">
            <a
              href={waReminderMsg ? `https://wa.me/${waPhone}?text=${waReminderMsg}` : `https://wa.me/${waPhone}`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 flex items-center justify-center gap-2 h-11 rounded-2xl bg-[#25D366] text-white text-[14px] font-semibold active:opacity-80"
            >
              {WA_ICON}
              {waReminderMsg ? 'Reminder WA' : 'WhatsApp'}
            </a>
            <button
              onClick={() => router.push(`/bookings/new?customer_id=${customer.id}&customer_name=${encodeURIComponent(customer.name)}${customer.gender ? `&customer_gender=${customer.gender}` : ''}`)}
              className="flex-1 flex items-center justify-center gap-2 h-11 rounded-2xl bg-zinc-900 text-white text-[14px] font-semibold active:opacity-80"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 4v16m8-8H4" />
              </svg>
              Janji Baru
            </button>
          </div>

          {nextBooking && (
            <div className="mt-3 p-3.5 rounded-2xl bg-accent flex items-center gap-3">
              <svg className="w-5 h-5 text-accent-ink flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
              <div className="flex-1 min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-accent-ink/55">Janji mendatang</p>
                <p className="text-[13px] font-semibold text-accent-ink truncate mt-0.5">
                  {nextBooking.date ? format(parseISO(nextBooking.date), 'd MMM yyyy', { locale: id }) : 'Jadwal TBD'}{nextBooking.time ? ` · ${nextBooking.time.slice(0, 5)}` : ''} · {nextBooking.services?.length ? nextBooking.services.map(s => s.name).join(', ') : nextBooking.service?.name}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Stats */}
        <div className="grid grid-cols-3 gap-2.5 page-narrow pb-6">
          <div className="rounded-[20px] border border-zinc-200/70 p-3.5">
            <p className="text-[24px] font-extrabold text-zinc-900 leading-none tnum">{completedBookings.length}</p>
            <p className="text-[12px] text-zinc-500 mt-1.5">Kunjungan</p>
          </div>
          <div className="rounded-[20px] border border-zinc-200/70 p-3.5">
            <p className="text-[24px] font-extrabold text-zinc-900 leading-none tnum">{upcomingBookings.length}</p>
            <p className="text-[12px] text-zinc-500 mt-1.5">Mendatang</p>
          </div>
          <div className="rounded-[20px] border border-zinc-200/70 p-3.5 min-w-0">
            <p className="text-[13px] font-bold text-zinc-900 leading-tight line-clamp-2">{topService ?? '—'}</p>
            <p className="text-[12px] text-zinc-500 mt-1.5">Favorit</p>
          </div>
        </div>

        {/* Admin notes */}
        <div className="page-narrow py-5 border-t border-zinc-100">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-[15px] font-bold text-zinc-900">Catatan Admin</h3>
            {!editingNotes && (
              <button
                onClick={() => { setNotesInput(customer.notes ?? ''); setEditingNotes(true) }}
                className="h-8 px-3 rounded-full bg-zinc-100 text-[12px] text-zinc-700 font-semibold active:bg-zinc-200"
              >
                {customer.notes ? 'Edit' : '+ Tambah'}
              </button>
            )}
          </div>
          {editingNotes ? (
            <div className="space-y-2">
              <textarea
                value={notesInput}
                onChange={e => setNotesInput(e.target.value)}
                rows={3}
                autoFocus
                className="field text-[14px] resize-none"
                placeholder="Contoh: kulit sensitif, alergi X, referral dari Y..."
              />
              <div className="flex gap-2">
                <button
                  onClick={saveNotes}
                  disabled={notesSaving}
                  className="flex-1 h-10 rounded-2xl bg-zinc-900 text-white text-[14px] font-semibold disabled:opacity-50 active:opacity-80"
                >
                  {notesSaving ? 'Menyimpan...' : 'Simpan'}
                </button>
                <button
                  onClick={() => setEditingNotes(false)}
                  className="px-5 h-10 rounded-2xl border border-zinc-200 text-[14px] font-semibold text-zinc-600 active:bg-zinc-50"
                >
                  Batal
                </button>
              </div>
            </div>
          ) : customer.notes ? (
            <p className="text-[14px] text-zinc-700 leading-relaxed whitespace-pre-wrap">{customer.notes}</p>
          ) : (
            <p className="text-sm text-zinc-400">Belum ada catatan</p>
          )}
        </div>

        {/* Active packages */}
        {customerPackages.filter(cp => cp.status === 'active').length > 0 && (
          <div className="page-narrow py-5 border-t border-zinc-100">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-[15px] font-bold text-zinc-900">Paket Aktif</h3>
              <button onClick={goToBuatJanji} className="h-8 px-3 rounded-full bg-violet-50 text-[12px] text-violet-700 font-semibold active:bg-violet-100">+ Beli Paket</button>
            </div>
            <div className="space-y-2">
              {customerPackages.filter(cp => cp.status === 'active').map(cp => {
                const remaining = cp.sessions_total - cp.sessions_used
                const pct = Math.round((cp.sessions_used / cp.sessions_total) * 100)
                return (
                  <div key={cp.id} className="p-4 rounded-[20px] border border-zinc-200/80 bg-white">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-zinc-900 truncate">{cp.package_name}</p>
                        <p className="text-xs text-zinc-500 mt-0.5">
                          {cp.service?.name ? `${cp.service.name} · ` : ''}
                          Dibeli {format(parseISO(cp.purchased_at.slice(0, 10)), 'd MMM yyyy', { locale: id })}
                        </p>
                      </div>
                      <span className="text-[12px] font-bold px-2 py-0.5 rounded-full bg-violet-100 text-violet-700 flex-shrink-0 tnum">{remaining} sesi</span>
                    </div>
                    <div className="mt-2.5">
                      <div className="flex items-center justify-between text-[10px] text-zinc-400 mb-1">
                        <span>{cp.sessions_used} digunakan</span>
                        <span>{cp.sessions_total} total</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-zinc-100 overflow-hidden">
                        <div className="h-full rounded-full bg-violet-500" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {customerPackages.filter(cp => cp.status === 'active').length === 0 && (
          <div className="page-narrow py-5 border-t border-zinc-100">
            <div className="flex items-center justify-between mb-1">
              <h3 className="text-[15px] font-bold text-zinc-900">Paket</h3>
              <button onClick={goToBuatJanji} className="h-8 px-3 rounded-full bg-violet-50 text-[12px] text-violet-700 font-semibold active:bg-violet-100">+ Beli Paket</button>
            </div>
            <p className="text-[13px] text-zinc-400 py-2">Tidak ada paket aktif</p>
          </div>
        )}

        {/* Session history — bookings and package purchases merged, newest first */}
        <div className="page-narrow py-5 border-t border-zinc-100">
          <h3 className="text-[15px] font-bold text-zinc-900 mb-3">Riwayat Kunjungan</h3>
          {(() => {
            type TimelineItem =
              | { kind: 'booking'; sortKey: string; booking: BookingWithRelations }
              | { kind: 'package'; sortKey: string; pkg: CustomerPackage }

            const bookingItems: TimelineItem[] = bookings.map(b => ({
              kind: 'booking',
              sortKey: b.date ? `${b.date}T${b.time ?? '00:00:00'}` : '9999-12-31T99:99:99',
              booking: b,
            }))
            const packageItems: TimelineItem[] = customerPackages.map(cp => ({
              kind: 'package',
              sortKey: cp.purchased_at,
              pkg: cp,
            }))
            const timeline = [...bookingItems, ...packageItems].sort((a, b) => b.sortKey.localeCompare(a.sortKey))

            if (timeline.length === 0) {
              return <p className="text-sm text-zinc-400 text-center py-8">Belum ada kunjungan</p>
            }

            return (
              <div className="space-y-2">
                {timeline.map(item => {
                  if (item.kind === 'booking') {
                    const b = item.booking
                    return (
                      <button
                        key={`b-${b.id}`}
                        onClick={() => router.push(`/bookings/${b.id}`)}
                        className="w-full flex items-center gap-3 p-3 rounded-2xl border border-zinc-200/80 bg-white active:bg-zinc-50 md:hover:border-zinc-300 transition-colors text-left"
                      >
                        <div className="flex flex-col items-center w-10 flex-shrink-0">
                          {b.date ? (
                            <>
                              <span className="text-[10.5px] font-bold text-zinc-400 tracking-wide">
                                {format(parseISO(b.date), 'MMM', { locale: id }).toUpperCase()}
                              </span>
                              <span className="text-lg font-bold text-zinc-900 leading-none">
                                {format(parseISO(b.date), 'd')}
                              </span>
                              <span className="text-[10px] text-zinc-400">
                                {format(parseISO(b.date), 'yyyy')}
                              </span>
                            </>
                          ) : (
                            <span className="text-[10.5px] font-bold text-amber-500 text-center leading-tight">TBD</span>
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-semibold text-zinc-900 truncate">{b.service?.name ?? 'Layanan dihapus'}</p>
                          <p className="text-xs text-zinc-500 mt-0.5">
                            {b.time?.slice(0, 5) ?? 'Jadwal TBD'}
                            {b.custom_price != null ? ` · ${formatPrice(b.custom_price)}` : b.service?.price ? ` · ${formatPrice(b.service.price)}` : ''}
                          </p>
                        </div>
                        <span
                          className="text-[10.5px] font-semibold px-2 py-0.5 rounded-full flex-shrink-0"
                          style={{
                            background: b.status === 'confirmed' ? '#D6E6FF' : b.status === 'completed' ? '#ECFDF5' : '#FEF2F2',
                            color: b.status === 'confirmed' ? '#0B1B3A' : b.status === 'completed' ? '#047857' : '#DC2626',
                          }}
                        >
                          {b.status === 'confirmed' ? 'Konfirmasi' : b.status === 'completed' ? 'Selesai' : 'Batal'}
                        </span>
                      </button>
                    )
                  }

                  const cp = item.pkg
                  const purchaseDate = cp.purchased_at.slice(0, 10)
                  const badge = cp.status === 'cancelled'
                    ? { bg: '#FEF2F2', text: '#DC2626', label: 'Dibatalkan' }
                    : cp.status === 'expired'
                      ? { bg: '#F4F4F5', text: '#71717A', label: 'Kadaluarsa' }
                      : { bg: '#EDE9FE', text: '#6D28D9', label: 'Paket' }
                  return (
                    <div
                      key={`p-${cp.id}`}
                      className="w-full flex items-center gap-3 p-3 rounded-2xl border border-violet-200/60 bg-violet-50/40 text-left"
                    >
                      <div className="flex flex-col items-center w-10 flex-shrink-0">
                        <span className="text-[10.5px] font-bold text-violet-500 tracking-wide">
                          {format(parseISO(purchaseDate), 'MMM', { locale: id }).toUpperCase()}
                        </span>
                        <span className="text-lg font-bold text-zinc-900 leading-none">
                          {format(parseISO(purchaseDate), 'd')}
                        </span>
                        <span className="text-[10px] text-zinc-400">
                          {format(parseISO(purchaseDate), 'yyyy')}
                        </span>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-zinc-900 truncate">Beli Paket: {cp.package_name}</p>
                        <p className={`text-xs mt-0.5 ${cp.status === 'cancelled' ? 'line-through text-zinc-400' : 'text-zinc-500'}`}>
                          {formatPrice(cp.paid_price)}
                        </p>
                      </div>
                      <span
                        className="text-[10.5px] font-semibold px-2 py-0.5 rounded-full flex-shrink-0"
                        style={{ background: badge.bg, color: badge.text }}
                      >
                        {badge.label}
                      </span>
                    </div>
                  )
                })}
              </div>
            )
          })()}
        </div>
      </div>


      {/* Edit drawer */}
      {isEditing && (
        <div className="sheet">
          <div className="sheet-backdrop" onClick={() => setIsEditing(false)} />
          <div className="sheet-panel px-5 pt-5 pb-8 space-y-4">
            <div className="flex items-center justify-between mb-1">
              <h2 className="text-[17px] font-bold text-zinc-900">Edit Profil</h2>
              <button onClick={() => setIsEditing(false)} aria-label="Tutup" className="w-9 h-9 rounded-full bg-zinc-100 flex items-center justify-center text-zinc-500 active:bg-zinc-200">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div>
              <label className="block text-[13px] font-semibold text-zinc-700 mb-1.5">Nama</label>
              <input
                type="text"
                value={editName}
                onChange={e => setEditName(e.target.value)}
                className="field"
                placeholder="Nama pelanggan"
              />
            </div>
            <div>
              <label className="block text-[13px] font-semibold text-zinc-700 mb-1.5">No. HP</label>
              <input
                type="tel"
                value={editPhone}
                onChange={e => setEditPhone(e.target.value)}
                className="field"
                placeholder="08xxxxxxxxxx"
              />
            </div>
            <div>
              <label className="block text-[13px] font-semibold text-zinc-700 mb-1.5">Jenis Kelamin</label>
              <div className="grid grid-cols-2 gap-2">
                {(['female', 'male'] as const).map(g => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setEditGender(editGender === g ? '' : g)}
                    className="flex items-center justify-center gap-2 h-12 rounded-2xl border text-[14px] font-semibold transition-all active:opacity-80"
                    style={{
                      borderColor: editGender === g ? '#A9C6FA' : '#E4E4E7',
                      background: editGender === g ? '#D6E6FF' : '#fff',
                      color: editGender === g ? '#0B1B3A' : '#71717A',
                    }}
                  >
                    <span>{g === 'female' ? '♀' : '♂'}</span>
                    {g === 'female' ? 'Wanita' : 'Pria'}
                  </button>
                ))}
              </div>
            </div>
            {editError && <p className="text-sm text-red-500">{editError}</p>}
            <button
              onClick={handleSaveEdit}
              disabled={saving}
              className="w-full h-12 rounded-2xl bg-zinc-900 text-white font-semibold text-[15px] md:hover:bg-zinc-800 disabled:opacity-60 active:opacity-80"
            >
              {saving ? 'Menyimpan...' : 'Simpan Perubahan'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
