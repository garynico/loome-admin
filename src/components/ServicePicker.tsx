'use client'

import { useState } from 'react'
import type { Service } from '@/types'

const GENDER_TAG: Record<Service['gender_target'], string> = { female: '♀', male: '♂', all: '' }

function formatRp(n: number) {
  return new Intl.NumberFormat('id-ID').format(n)
}

// A service dropdown you can search by name. A plain <select> got too long to
// scan once there were dozens of services. The gender mark and price help tell
// apart services that share a name (e.g. "Underarms" for women and for men).
export default function ServicePicker({ services, value, onChange }: {
  services: Service[]
  value: string
  onChange: (serviceId: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')

  const selected = services.find(s => s.id === value)
  const q = query.trim().toLowerCase()
  const matches = q ? services.filter(s => s.name.toLowerCase().includes(q)) : services

  function pick(serviceId: string) {
    onChange(serviceId)
    setOpen(false)
    setQuery('')
  }

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        aria-expanded={open}
        className="field flex items-center justify-between gap-2 text-left"
      >
        <span className={`truncate ${selected ? 'text-zinc-900' : 'text-zinc-400'}`}>
          {selected ? selected.name : '— Pilih layanan —'}
        </span>
        <svg className={`w-4 h-4 flex-shrink-0 text-zinc-400 transition-transform ${open ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {open && (
        <div className="mt-2 rounded-2xl border border-zinc-200/80 bg-white overflow-hidden">
          <div className="p-2 border-b border-zinc-100">
            <input
              type="text"
              value={query}
              onChange={e => setQuery(e.target.value)}
              className="field py-2.5 text-[14px]"
              placeholder="Cari layanan..."
              autoFocus
            />
          </div>
          <div className="max-h-60 overflow-y-auto">
            {matches.map(s => (
              <button
                key={s.id}
                type="button"
                onClick={() => pick(s.id)}
                className="w-full flex items-center gap-2 px-4 py-2.5 text-left border-b border-zinc-100/70 last:border-0 active:bg-zinc-50 md:hover:bg-zinc-50"
                style={s.id === value ? { background: '#D6E6FF' } : undefined}
              >
                <span className="flex-1 min-w-0 text-[14px] font-semibold text-zinc-900 truncate">{s.name}</span>
                {GENDER_TAG[s.gender_target] && (
                  <span className="text-[12px] text-zinc-400 flex-shrink-0">{GENDER_TAG[s.gender_target]}</span>
                )}
                <span className="text-[12.5px] text-zinc-500 tnum flex-shrink-0">{formatRp(s.price)}</span>
              </button>
            ))}
            {matches.length === 0 && (
              <p className="px-4 py-6 text-center text-sm text-zinc-400">Tidak ada layanan &quot;{query.trim()}&quot;</p>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
