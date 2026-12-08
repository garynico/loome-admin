'use client'

import { useState, useEffect } from 'react'
import { useRouter, useParams } from 'next/navigation'
import type { Service, Package } from '@/types'

function formatPrice(price: number) {
  if (!price) return ''
  return new Intl.NumberFormat('id-ID').format(price)
}

export default function EditPackagePage() {
  const router = useRouter()
  const { id: packageId } = useParams<{ id: string }>()
  const [services, setServices] = useState<Service[]>([])
  const [name, setName] = useState('')
  const [serviceId, setServiceId] = useState('')
  const [genderTarget, setGenderTarget] = useState<'male' | 'female' | 'all'>('all')
  const [sessions, setSessions] = useState('')
  const [priceRaw, setPriceRaw] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    async function load() {
      const [svcRes, pkgRes] = await Promise.all([
        fetch('/api/services'),
        fetch('/api/packages'),
      ])
      if (svcRes.ok) setServices(await svcRes.json())
      if (pkgRes.ok) {
        const pkgs: Package[] = await pkgRes.json()
        const pkg = pkgs.find(p => p.id === packageId)
        if (pkg) {
          setName(pkg.name)
          setServiceId(pkg.service_id ?? '')
          setGenderTarget(pkg.gender_target ?? 'all')
          setSessions(String(pkg.sessions))
          setPriceRaw(String(pkg.price))
        }
      }
      setLoading(false)
    }
    load()
  }, [packageId])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const price = Number(priceRaw)
    const sess = Number(sessions)
    if (!name.trim() || !sess || !price) {
      setError('Nama, jumlah sesi, dan harga wajib diisi')
      return
    }
    setSaving(true)
    setError('')
    const res = await fetch(`/api/packages/${packageId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: name.trim(), service_id: serviceId || null, sessions: sess, price, gender_target: genderTarget }),
    })
    if (res.ok) {
      router.push('/services?tab=packages')
    } else {
      const data = await res.json()
      setError(data.error ?? 'Terjadi kesalahan')
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-[100dvh] bg-white">
        <div className="w-6 h-6 rounded-full border-2 border-zinc-900 border-t-transparent animate-spin" />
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
        <h1 className="page-title mt-4">Edit Paket</h1>
      </header>

      <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto page-narrow pt-6 pb-12 space-y-5">
        <div>
          <label className="block text-[13px] font-semibold text-zinc-700 mb-1.5">Nama Paket</label>
          <input
            type="text"
            value={name}
            onChange={e => setName(e.target.value)}
            className="field"
            placeholder="Contoh: Brazilian 12x, Full Leg 10x..."
            required
          />
        </div>

        <div>
          <label className="block text-[13px] font-semibold text-zinc-700 mb-1.5">Gender Paket</label>
          <div className="grid grid-cols-3 gap-2">
            {(['all', 'female', 'male'] as const).map(g => (
              <button
                key={g}
                type="button"
                onClick={() => { setGenderTarget(g); setServiceId('') }}
                className="flex items-center justify-center gap-1.5 h-12 rounded-2xl border text-[14px] font-semibold transition-all active:opacity-80"
                style={{
                  borderColor: genderTarget === g ? '#A9C6FA' : '#E4E4E7',
                  background: genderTarget === g ? '#D6E6FF' : '#fff',
                  color: genderTarget === g ? '#0B1B3A' : '#71717A',
                }}
              >
                {g === 'all' ? 'Semua' : g === 'female' ? '♀ Wanita' : '♂ Pria'}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-[13px] font-semibold text-zinc-700 mb-1.5">Layanan yang Dicakup</label>
          <select
            value={serviceId}
            onChange={e => setServiceId(e.target.value)}
            className="field"
          >
            <option value="">— Pilih layanan (opsional) —</option>
            {services
              .filter(s => genderTarget === 'all' || s.gender_target === 'all' || s.gender_target === genderTarget)
              .map(s => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
          </select>
        </div>

        <div>
          <label className="block text-[13px] font-semibold text-zinc-700 mb-1.5">Jumlah Sesi</label>
          <input
            type="number"
            inputMode="numeric"
            value={sessions}
            onChange={e => setSessions(e.target.value)}
            className="field"
            placeholder="12"
            min={1}
            required
          />
        </div>

        <div>
          <label className="block text-[13px] font-semibold text-zinc-700 mb-1.5">Harga Paket (IDR)</label>
          <div className="relative">
            <span className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-500 text-sm font-medium">Rp</span>
            <input
              type="text"
              inputMode="numeric"
              value={priceRaw ? formatPrice(Number(priceRaw)) : ''}
              onChange={e => setPriceRaw(e.target.value.replace(/\D/g, ''))}
              className="field pl-10"
              placeholder="1.800.000"
              required
            />
          </div>
        </div>

        {error && <p className="text-sm text-red-500">{error}</p>}

        <button
          type="submit"
          disabled={saving}
          className="w-full h-12 rounded-2xl bg-zinc-900 text-white font-semibold text-[15px] md:hover:bg-zinc-800 disabled:opacity-60 active:opacity-80"
        >
          {saving ? 'Menyimpan...' : 'Simpan Perubahan'}
        </button>
      </form>
    </div>
  )
}
