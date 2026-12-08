export const dynamic = 'force-dynamic'

import { NextRequest, NextResponse } from 'next/server'
import { dbError, embed, rows as queryRows, servicesByIds } from '@/lib/db'
import { pinError } from '@/lib/pin'
import * as XLSX from 'xlsx'

function bookingTotal(b: Record<string, unknown>): number {
  const services = (b.services as { price: number }[] | null) ?? []
  const service = b.service as { price: number } | null
  const svcList = services.length ? services : service ? [service] : []
  return (b.custom_price as number | null) ?? svcList.reduce((s, x) => s + x.price, 0)
}

function formatIDR(n: number): string {
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(n)
}

export async function GET(req: NextRequest) {
  const denied = pinError(req)
  if (denied) return denied

  const month = req.nextUrl.searchParams.get('month') ?? new Date().toISOString().slice(0, 7)

  const [year, mon] = month.split('-')
  const startDate = `${year}-${mon}-01`
  const endDate = new Date(Number(year), Number(mon), 0).toISOString().split('T')[0]

  let rawBookings: Record<string, unknown>[]
  let pkgs: Record<string, unknown>[]
  const serviceMap: Record<string, { id: string; name: string; price: number }> = {}
  try {
    // Completed bookings for the month
    rawBookings = await queryRows(
      `select b.*,
         ${embed('customers', 'b.customer_id')} as customer,
         ${embed('services', 'b.service_id')} as service
       from bookings b
       where b.status = 'completed' and b.date >= $1 and b.date <= $2
       order by b.date, b.time`,
      [startDate, endDate],
    )

    // Attach multi-services
    const allIds = Array.from(new Set(rawBookings.flatMap(b => (b.service_ids as string[] | null) ?? [])))
    for (const s of await servicesByIds(allIds)) serviceMap[s.id as string] = s as { id: string; name: string; price: number }

    // Non-cancelled package purchases for the month
    pkgs = await queryRows(
      `select cp.*, ${embed('customers', 'cp.customer_id')} as customer
       from customer_packages cp
       where cp.status <> 'cancelled' and cp.purchased_at >= $1::timestamptz and cp.purchased_at <= $2::timestamptz
       order by cp.purchased_at`,
      [startDate, endDate + 'T23:59:59'],
    )
  } catch (e) {
    return dbError(e)
  }

  const bookings = rawBookings.map(b => {
    const ids = (b.service_ids as string[] | null) ?? (b.service_id ? [b.service_id as string] : [])
    const services = ids.map(id => serviceMap[id]).filter(Boolean)
    return { ...b, services: services.length ? services : (b.service ? [b.service] : []) }
  })

  // Build rows
  const rows: (string | number)[][] = []

  let no = 1

  for (const b of bookings) {
    const bk = b as Record<string, unknown>
    const services = bk.services as { name: string }[] | undefined
    const service = bk.service as { name: string } | null
    const svcLabel = services?.length
      ? services.map(s => s.name).join(', ')
      : (service?.name ?? 'Layanan')
    const customer = bk.customer as { name: string } | null
    const total = bookingTotal(bk)
    rows.push([
      no++,
      bk.date as string,
      bk.time ? (bk.time as string).slice(0, 5) : '',
      customer?.name ?? '—',
      svcLabel,
      'Kunjungan',
      total,
      formatIDR(total),
    ])
  }

  for (const p of pkgs) {
    const pkg = p as Record<string, unknown>
    const customer = pkg.customer as { name: string } | null
    const purchasedAt = (pkg.purchased_at as string).slice(0, 10)
    const amount = pkg.paid_price as number
    rows.push([
      no++,
      purchasedAt,
      '',
      customer?.name ?? '—',
      pkg.package_name as string,
      'Paket',
      amount,
      formatIDR(amount),
    ])
  }

  // Sort all rows by date then time
  rows.sort((a, b) => {
    const dateA = `${a[1]}${a[2]}`
    const dateB = `${b[1]}${b[2]}`
    return dateA.localeCompare(dateB)
  })

  // Re-number after sort
  rows.forEach((r, i) => { r[0] = i + 1 })

  const totalRevenue = rows.reduce((sum, r) => sum + (r[6] as number), 0)

  const headers = ['No', 'Tanggal', 'Waktu', 'Pelanggan', 'Layanan / Paket', 'Tipe', 'Harga (IDR)', 'Harga (Format)']

  const wsData = [headers, ...rows]

  const ws = XLSX.utils.aoa_to_sheet(wsData)

  // Column widths
  ws['!cols'] = [
    { wch: 5 },   // No
    { wch: 12 },  // Tanggal
    { wch: 8 },   // Waktu
    { wch: 25 },  // Pelanggan
    { wch: 35 },  // Layanan
    { wch: 12 },  // Tipe
    { wch: 15 },  // Harga IDR
    { wch: 20 },  // Harga Format
  ]

  // Total row
  const totalRow = ['', '', '', '', '', 'TOTAL', totalRevenue, formatIDR(totalRevenue)]
  XLSX.utils.sheet_add_aoa(ws, [totalRow], { origin: -1 })

  const wb = XLSX.utils.book_new()
  const sheetName = `Revenue ${month}`
  XLSX.utils.book_append_sheet(wb, ws, sheetName)

  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' })

  const monthLabel = new Date(Number(year), Number(mon) - 1, 1)
    .toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })

  return new NextResponse(buf, {
    status: 200,
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="Revenue ${monthLabel}.xlsx"`,
    },
  })
}
