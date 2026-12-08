import type { Metadata, Viewport } from 'next'
import { Plus_Jakarta_Sans } from 'next/font/google'
import AppFrame from '@/components/AppFrame'
import { BRANCH_NAME } from '@/lib/branch'
import './globals.css'

const font = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
})

export const metadata: Metadata = {
  title: `Loome Admin · ${BRANCH_NAME}`,
  description: 'Loome Laser Hair Removal — Admin Panel',
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: '#ffffff',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className={font.variable}>
      <body>
        <AppFrame>{children}</AppFrame>
      </body>
    </html>
  )
}
