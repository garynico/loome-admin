export const dynamic = 'force-dynamic'

import { NextRequest, NextResponse } from 'next/server'
import { supabase, fetchAllRows } from '@/lib/supabase'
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

  const [svcRes, completedRes, pkgRes, outstandingRes] = await Promise.all([
    supabase.from('services').select('id, name, price, gender_target'),
    fetchAllRows<BookingRow & { id: string; date: string | null }>(() =>
      supabase.from('bookings')
        .select('id, date, custom_price, service_id, service_ids')
        .eq('status', 'completed')
        .order('id')
    ),
    fetchAllRows<{ id: string; purchased_at: string; paid_price: number }>(() =>
      supabase.from('customer_packages')
        .select('id, purchased_at, paid_price')
        .neq('status', 'cancelled')
        .order('id')
    ),
    fetchAllRows(() =>
      supabase.from('bookings')
        .select('id, dp_amount, custom_price, service_id, service_ids, customer:customers(name)')
        .gt('dp_amount', 0)
        .not('status', 'in', '(completed,cancelled)')
        .order('date')
        .order('time')
        .order('id')
    ),
  ])
  const err = svcRes.error ?? completedRes.error ?? pkgRes.error ?? outstandingRes.error
  if (err) return NextResponse.json({ error: err.message }, { status: 500 })

  const svcById = new Map((svcRes.data as SvcRow[]).map(s => [s.id, s]))

  const trendMonths = Array.from({ length: 6 }, (_, i) => shiftMonth(current, i - 5))
  const byMonth = new Map(trendMonths.map(m => [m, 0]))
  let allTimeRev = 0

  for (const b of completedRes.data) {
    const total = bookingTotal(b, svcById)
    allTimeRev += total
    const m = b.date?.slice(0, 7)
    if (m && byMonth.has(m)) byMonth.set(m, byMonth.get(m)! + total)
  }
  for (const p of pkgRes.data) {
    allTimeRev += p.paid_price
    const m = p.purchased_at.slice(0, 7)
    if (byMonth.has(m)) byMonth.set(m, byMonth.get(m)! + p.paid_price)
  }

  type OutstandingRow = BookingRow & { id: string; dp_amount: number; customer: { name: string } | null }
  const outstanding = (outstandingRes.data as unknown as OutstandingRow[]).map(b => ({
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
