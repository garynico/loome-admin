'use client'

import { usePathname } from 'next/navigation'
import Sidebar from './Sidebar'

// Tablets and up get a fixed sidebar; phones keep each page's bottom nav.
export default function AppFrame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  if (pathname === '/login') return <>{children}</>

  return (
    <>
      <Sidebar />
      <div className="md:pl-20 lg:pl-60">{children}</div>
    </>
  )
}
