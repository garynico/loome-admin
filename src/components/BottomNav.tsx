'use client'

import Link from 'next/link'
import { NAV_ITEMS, PlusIcon } from './icons'

// Phone navigation. Tablets use the Sidebar instead.
export default function BottomNav({ active }: { active: string }) {
  const [orders, calendar, customers, services] = NAV_ITEMS
  const left = [orders, calendar]
  const right = [customers, services]

  const item = ({ key, label, path, Icon }: (typeof NAV_ITEMS)[number]) => {
    const isActive = active === key
    return (
      <Link key={key} href={path} className="flex flex-col items-center gap-1 w-16 py-1">
        <Icon className={`w-[22px] h-[22px] ${isActive ? 'text-zinc-900' : 'text-zinc-400'}`} strokeWidth={isActive ? 2.2 : 1.8} />
        <span className={`text-[10px] ${isActive ? 'font-bold text-zinc-900' : 'font-semibold text-zinc-400'}`}>{label}</span>
      </Link>
    )
  }

  return (
    <nav
      className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/90 backdrop-blur-xl border-t border-zinc-200/70"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      <div className="flex items-center justify-around h-16 px-2 max-w-[480px] mx-auto">
        {left.map(item)}
        <Link
          href="/bookings/new"
          aria-label="Buat Janji"
          className="w-12 h-12 rounded-2xl bg-zinc-900 flex items-center justify-center shadow-lg shadow-zinc-900/25 active:scale-95 transition-transform flex-shrink-0"
        >
          <PlusIcon className="w-6 h-6 text-white" strokeWidth={2.4} />
        </Link>
        {right.map(item)}
      </div>
    </nav>
  )
}
