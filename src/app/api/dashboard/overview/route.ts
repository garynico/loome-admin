export const dynamic = 'force-dynamic'

import { NextRequest, NextResponse } from 'next/server'
import { dbError, embed, rows } from '@/lib/db'
import { pinError } from '@/lib/pin'
import { bookingTotal, isMonth, shiftMonth, type BookingRow, type SvcRow } from '@/lib/revenue'

// The parts of Ringkasan that don't depend on the chosen month: the 6-month
// trend, the all-time total and unpaid balances. Only the few columns the
// sums need are read, instead of every booking with its customer attached.
export async function GET(req: NextRequest) {
  const denied = pinError(req)
  if (denied) return denied

  // The browser says which month it is, so the trend follows the shop's
  // local date rather than the server's clock.
  const current = req.nextUrl.searchParams.get('current')
  if (!isMonth(current)) return NextResponse.json({ error: 'current=YYYY-MM is required' }, { status: 400 })

  type OutstandingRow = BookingRow & { id: string; dp_amount: number; customer: { name: string } | null }

  let services: SvcRow[], completed: (BookingRow & { id: string; date: string | null })[]
  let packages: { id: string; purchased_at: string; paid_price: number }[], outstandingRows: OutstandingRow[]
  try {
    ;[services, completed, packages, outstandingRows] = await Promise.all([
      rows<SvcRow>('select id, name, price, gender_target from services'),
      rows<BookingRow & { id: string; date: string | null }>(
        `select id, date, custom_price, service_id, service_ids from bookings where status = 'completed' order by id`,
      ),
      rows<{ id: string; purchased_at: string; paid_price: number }>(
        `select id, purchased_at, paid_price from customer_packages where status <> 'cancelled' order by id`,
      ),
      rows<OutstandingRow>(
        `select b.id, b.dp_amount, b.custom_price, b.service_id, b.service_ids,
           ${embed('customers', 'b.customer_id', 'name')} as customer
         from bookings b
         where b.dp_amount > 0 and not (b.status in ('completed', 'cancelled'))
         order by b.date, b.time, b.id`,
      ),
    ])
  } catch (e) {
    return dbError(e)
  }

  const svcById = new Map(services.map(s => [s.id, s]))

  const trendMonths = Array.from({ length: 6 }, (_, i) => shiftMonth(current, i - 5))
  const byMonth = new Map(trendMonths.map(m => [m, 0]))
  let allTimeRev = 0

  for (const b of completed) {
    const total = bookingTotal(b, svcById)
    allTimeRev += total
    const m = b.date?.slice(0, 7)
    if (m && byMonth.has(m)) byMonth.set(m, byMonth.get(m)! + total)
  }
  for (const p of packages) {
    allTimeRev += p.paid_price
    const m = p.purchased_at.slice(0, 7)
    if (byMonth.has(m)) byMonth.set(m, byMonth.get(m)! + p.paid_price)
  }

  const outstanding = outstandingRows.map(b => ({
    id: b.id,
    name: b.customer?.name ?? '',
    amount: bookingTotal(b, svcById) - b.dp_amount,
  }))

  return NextResponse.json({
    trend: trendMonths.map(month => ({ month, revenue: byMonth.get(month)! })),
    allTimeRev,
    outstanding: {
      count: outstanding.length,
      total: outstanding.reduce((sum, o) => sum + o.amount, 0),
      top: outstanding.slice(0, 3),
    },
  })
}
