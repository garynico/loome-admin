'use client'

import { useState, useEffect } from 'react'
import { useRouter, useParams } from 'next/navigation'
import type { Service } from '@/types'

function formatPrice(price: number) {
  if (!price) return ''
  return new Intl.NumberFormat('id-ID').format(price)
}

export default function EditServicePage() {
  const router = useRouter()
  const { id: serviceId } = useParams<{ id: string }>()

  const [name, setName] = useState('')
  const [priceRaw, setPriceRaw] = useState('')
  const [genderTarget, setGenderTarget] = useState<'all' | 'female' | 'male'>('all')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    async function load() {
      const res = await fetch('/api/services')
      if (res.ok) {
        const services: Service[] = await res.json()
        const s = services.find(x => x.id === serviceId)
        if (s) {
          setName(s.name)
          setPriceRaw(String(s.price))
          setGenderTarget(s.gender_target ?? 'all')
        }
      }
      setLoading(false)
    }
    load()
  }, [serviceId])

  function handlePriceChange(val: string) {
    setPriceRaw(val.replace(/\D/g, ''))
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const price = Number(priceRaw)
    if (!name.trim() || !price) {
      setError('Nama dan harga wajib diisi')
      return
    }
    setSaving(true)
    setError('')

    const res = await fetch(`/api/services/${serviceId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: name.trim(), price, gender_target: genderTarget }),
    })

    if (res.ok) {
      router.push('/services')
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
        <h1 className="page-title mt-4">Edit Layanan</h1>
      </header>

      <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto page-narrow pt-6 pb-12 space-y-5">
        <div>
          <label className="block text-[13px] font-semibold text-zinc-700 mb-1.5">Nama Layanan</label>
          <input
            type="text"
            value={name}
            onChange={e => setName(e.target.value)}
            className="field"
            placeholder="Contoh: Underarm, Full Leg, Bikini..."
            required
          />
        </div>

        <div>
          <label className="block text-[13px] font-semibold text-zinc-700 mb-1.5">Harga (IDR)</label>
          <div className="relative">
            <span className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-500 text-sm font-medium">Rp</span>
            <input
              type="text"
              inputMode="numeric"
              value={priceRaw ? formatPrice(Number(priceRaw)) : ''}
              onChange={e => handlePriceChange(e.target.value)}
              className="field pl-10"
              placeholder="150.000"
              required
            />
          </div>
        </div>

        <div>
          <label className="block text-[13px] font-semibold text-zinc-700 mb-1.5">Untuk Gender</label>
          <div className="grid grid-cols-3 gap-2">
            {(['all', 'female', 'male'] as const).map(g => (
              <button
                key={g}
                type="button"
                onClick={() => setGenderTarget(g)}
                className="py-2.5 rounded-xl border text-sm font-semibold transition-all active:opacity-80"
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

        {name && priceRaw && (
          <div className="p-4 rounded-2xl bg-[#F4F4F5]">
            <p className="text-xs font-semibold text-[#18181B] uppercase tracking-wide mb-2">Preview</p>
            <p className="text-sm font-semibold text-zinc-900">{name}</p>
            <p className="text-sm text-zinc-600">Rp {formatPrice(Number(priceRaw))}</p>
          </div>
        )}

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
