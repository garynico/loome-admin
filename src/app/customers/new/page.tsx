'use client'

import { useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Suspense } from 'react'

function NewCustomerForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const redirectTo = searchParams.get('redirect')

  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [gender, setGender] = useState<'male' | 'female' | ''>('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError('')

    const res = await fetch('/api/customers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, phone, gender: gender || null }),
    })

    if (res.ok) {
      const customer = await res.json()
      if (redirectTo === 'booking') {
        router.push(`/bookings/new?customer_id=${customer.id}&customer_name=${encodeURIComponent(customer.name)}${customer.gender ? `&customer_gender=${customer.gender}` : ''}`)
      } else {
        router.push(`/customers/${customer.id}`)
      }
    } else {
      const data = await res.json()
      setError(data.error ?? 'Terjadi kesalahan')
      setLoading(false)
    }
  }

  return (
    <div className="flex flex-col h-[100dvh] bg-white">
      <header className="flex-shrink-0 page-narrow pt-4 md:pt-8 pb-1">
        <button onClick={() => router.back()} aria-label="Kembali" className="w-10 h-10 -ml-1 rounded-full bg-zinc-100 flex items-center justify-center text-zinc-700 active:bg-zinc-200 md:hover:bg-zinc-200">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M15 19l-7-7 7-7" />
          </svg>
        </button>
        <h1 className="page-title mt-4">Pelanggan Baru</h1>
      </header>

      <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto page-narrow pt-6 pb-12 space-y-5">
        <div>
          <label className="block text-[13px] font-semibold text-zinc-700 mb-1.5">Nama Lengkap</label>
          <input
            type="text"
            value={name}
            onChange={e => setName(e.target.value)}
            className="field"
            placeholder="Nama pelanggan"
            required
          />
        </div>

        <div>
          <label className="block text-[13px] font-semibold text-zinc-700 mb-1.5">Nomor WhatsApp</label>
          <input
            type="tel"
            value={phone}
            onChange={e => setPhone(e.target.value)}
            className="field"
            placeholder="08xxxxxxxxxx"
            required
          />
          <p className="text-xs text-zinc-400 mt-1.5">Format: 08xxxxxxxxxx atau +62xxxxxxxxx</p>
        </div>

        <div>
          <label className="block text-[13px] font-semibold text-zinc-700 mb-1.5">Jenis Kelamin</label>
          <div className="grid grid-cols-2 gap-2">
            {(['female', 'male'] as const).map(g => (
              <button
                key={g}
                type="button"
                onClick={() => setGender(gender === g ? '' : g)}
                className="flex items-center justify-center gap-2 h-12 rounded-2xl border text-[14px] font-semibold transition-all active:opacity-80"
                style={{
                  borderColor: gender === g ? '#A9C6FA' : '#E4E4E7',
                  background: gender === g ? '#D6E6FF' : '#fff',
                  color: gender === g ? '#0B1B3A' : '#71717A',
                }}
              >
                <span>{g === 'female' ? '♀' : '♂'}</span>
                {g === 'female' ? 'Wanita' : 'Pria'}
              </button>
            ))}
          </div>
        </div>

        {error && <p className="text-sm text-red-500">{error}</p>}

        <button
          type="submit"
          disabled={loading}
          className="w-full h-12 rounded-2xl bg-zinc-900 text-white font-semibold text-[15px] md:hover:bg-zinc-800 disabled:opacity-60 active:opacity-80"
        >
          {loading ? 'Menyimpan...' : 'Simpan Pelanggan'}
        </button>
      </form>
    </div>
  )
}

export default function NewCustomerPage() {
  return (
    <Suspense>
      <NewCustomerForm />
    </Suspense>
  )
}
