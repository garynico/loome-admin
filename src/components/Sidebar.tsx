'use client'

import Link from 'next/link'
import Image from 'next/image'
import { usePathname, useRouter } from 'next/navigation'
import { NAV_ITEMS, navKeyFor, LogoutIcon, PlusIcon } from './icons'
import BranchTag from './BranchTag'

// Tablet navigation: a slim icon rail on portrait tablets (md), a full
// sidebar with labels on landscape tablets and wider screens (lg).
export default function Sidebar() {
  const pathname = usePathname()
  const router = useRouter()
  const active = navKeyFor(pathname)

  async function handleLogout() {
    await fetch('/api/auth/logout', { method: 'POST' })
    router.push('/login')
  }

  return (
    <aside className="hidden md:flex fixed inset-y-0 left-0 z-30 w-20 lg:w-60 flex-col bg-white border-r border-zinc-200/70 px-3 lg:px-4 py-6">
      <Link href="/orders" className="flex justify-center lg:justify-start lg:px-2">
        <Image src="/icon.png" alt="Loome" width={44} height={44} className="lg:hidden rounded-xl" />
        <Image src="/brand/logo-black.png" alt="Loome Laser Hair Removal" width={150} height={49} className="hidden lg:block h-9 w-auto" priority />
      </Link>
      <div className="mt-3 flex justify-center lg:justify-start lg:px-2">
        <span className="lg:hidden"><BranchTag compact /></span>
        <span className="hidden lg:block"><BranchTag /></span>
      </div>

      <Link
        href="/bookings/new"
        className="mt-7 h-12 lg:h-11 rounded-2xl bg-zinc-900 text-white text-[14px] font-semibold flex items-center justify-center gap-2 shadow-lg shadow-zinc-900/15 active:scale-[0.98] transition-transform"
        title="Buat Janji"
      >
        <PlusIcon className="w-5 h-5 lg:w-[18px] lg:h-[18px]" strokeWidth={2.4} />
        <span className="hidden lg:inline">Buat Janji</span>
      </Link>

      <nav className="mt-6 space-y-1">
        {NAV_ITEMS.map(({ key, label, path, Icon }) => {
          const isActive = active === key
          return (
            <Link
              key={key}
              href={path}
              className={`flex flex-col lg:flex-row items-center gap-1 lg:gap-3 py-2.5 lg:py-0 lg:h-11 lg:px-3 rounded-xl transition-colors ${
                isActive ? 'bg-accent text-accent-ink' : 'text-zinc-500 hover:bg-zinc-50 active:bg-zinc-100'
              }`}
            >
              <Icon className="w-5 h-5 flex-shrink-0" strokeWidth={isActive ? 2.1 : 1.8} />
              <span className={`text-[10px] lg:text-[14px] ${isActive ? 'font-bold' : 'font-semibold'}`}>{label}</span>
            </Link>
          )
        })}
      </nav>

      <button
        onClick={handleLogout}
        className="mt-auto flex flex-col lg:flex-row items-center gap-1 lg:gap-3 py-2.5 lg:py-0 lg:h-11 lg:px-3 rounded-xl text-zinc-400 hover:bg-zinc-50 active:bg-zinc-100"
      >
        <LogoutIcon className="w-5 h-5" />
        <span className="text-[10px] lg:text-[14px] font-semibold">Keluar</span>
      </button>
    </aside>
  )
}
