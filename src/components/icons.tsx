// Outline icons shared by the sidebar (tablet) and bottom nav (phone)

type IconProps = { className?: string; strokeWidth?: number }

function Icon({ d, className = 'w-5 h-5', strokeWidth = 1.8 }: IconProps & { d: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={strokeWidth} d={d} />
    </svg>
  )
}

export const OrdersIcon = (p: IconProps) => <Icon {...p} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" />
export const CalendarIcon = (p: IconProps) => <Icon {...p} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
export const CustomersIcon = (p: IconProps) => <Icon {...p} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
export const ServicesIcon = (p: IconProps) => <Icon {...p} d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z" />
export const DashboardIcon = (p: IconProps) => <Icon {...p} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
export const LogoutIcon = (p: IconProps) => <Icon {...p} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
export const PlusIcon = (p: IconProps) => <Icon {...p} d="M12 5v14m7-7H5" />
export const BackIcon = (p: IconProps) => <Icon {...p} d="M15 19l-7-7 7-7" />
export const SearchIcon = (p: IconProps) => <Icon {...p} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />

export const NAV_ITEMS = [
  { key: 'orders', label: 'Pesanan', path: '/orders', Icon: OrdersIcon },
  { key: 'calendar', label: 'Kalender', path: '/calendar', Icon: CalendarIcon },
  { key: 'customers', label: 'Pelanggan', path: '/customers', Icon: CustomersIcon },
  { key: 'services', label: 'Layanan', path: '/services', Icon: ServicesIcon },
  { key: 'dashboard', label: 'Ringkasan', path: '/dashboard', Icon: DashboardIcon },
] as const

/** Which nav item a URL belongs to */
export function navKeyFor(pathname: string): string | null {
  if (pathname === '/' || pathname.startsWith('/orders')) return 'orders'
  if (pathname.startsWith('/calendar')) return 'calendar'
  if (pathname.startsWith('/customers')) return 'customers'
  if (pathname.startsWith('/services') || pathname.startsWith('/packages')) return 'services'
  if (pathname.startsWith('/dashboard')) return 'dashboard'
  return null
}
