export const dynamic = 'force-dynamic'

import { NextRequest, NextResponse } from 'next/server'
import { supabase, fetchAllRows } from '@/lib/supabase'
import { pinError } from '@/lib/pin'
import { bookingServices, bookingTotal, isMonth, monthRange, shiftMonth, type BookingRow, type SvcRow } from '@/lib/revenue'

type MonthBooking = BookingRow & {
  id: string
  date: string
  time: string | null
  status: string
  linked_package_id: string | null
  customer: { name: string } | null
}

type MonthPackage = {
  id: string
  purchased_at: string
  paid_price: number
  status: string
  package_name: string
  customer: { name: string } | null
}

// Everything Ringkasan shows for one month: revenue, counts, top services
// and the transaction list. Reads only that month (plus the month before,
// for the "vs last month" figure).
export async function GET(req: NextRequest) {
  const denied = pinError(req)
  if (denied) return denied

  const month = req.nextUrl.searchParams.get('month')
  if (!isMonth(month)) return NextResponse.json({ error: 'month=YYYY-MM is required' }, { status: 400 })

  const cur = monthRange(month)
  const prev = monthRange(shiftMonth(month, -1))
  // Package purchase times are stored in UTC; compare them in UTC too.
  const utc = (d: string) => `${d}T00:00:00Z`

  const [svcRes, bookingsRes, prevBookingsRes, pkgRes, prevPkgRes] = await Promise.all([
    supabase.from('services').select('id, name, price, gender_target'),
    fetchAllRows(() =>
      supabase.from('bookings')
        .select('id, date, time, status, custom_price, service_id, service_ids, linked_package_id, customer:customers(name)')
        .gte('date', cur.start).lt('date', cur.end)
        .order('date').order('time').order('id')
    ),
    fetchAllRows<BookingRow & { id: string }>(() =>
      supabase.from('bookings')
        .select('id, custom_price, service_id, service_ids')
        .eq('status', 'completed')
        .gte('date', prev.start).lt('date', prev.end)
        .order('id')
    ),
    fetchAllRows(() =>
      supabase.from('customer_packages')
        .select('id, purchased_at, paid_price, status, package_name, customer:customers(name)')
        .gte('purchased_at', utc(cur.start)).lt('purchased_at', utc(cur.end))
        .order('purchased_at').order('id')
    ),
    fetchAllRows<{ id: string; paid_price: number }>(() =>
      supabase.from('customer_packages')
        .select('id, paid_price')
        .neq('status', 'cancelled')
        .gte('purchased_at', utc(prev.start)).lt('purchased_at', utc(prev.end))
        .order('id')
    ),
  ])
  const err = svcRes.error ?? bookingsRes.error ?? prevBookingsRes.error ?? pkgRes.error ?? prevPkgRes.error
  if (err) return NextResponse.json({ error: err.message }, { status: 500 })

  const svcById = new Map((svcRes.data as SvcRow[]).map(s => [s.id, s]))
  // Without generated database types the library thinks each joined
  // customer is a list; it is a single row.
  const bookings = bookingsRes.data as unknown as MonthBooking[]
  const monthPackages = pkgRes.data as unknown as MonthPackage[]
  const completed = bookings.filter(b => b.status === 'completed')
  const confirmedCount = bookings.filter(b => b.status === 'confirmed').length
  const cancelledCount = bookings.filter(b => b.status === 'cancelled').length
  const monthPkgs = monthPackages.filter(p => p.status !== 'cancelled')

  const bookingRev = completed.reduce((sum, b) => sum + bookingTotal(b, svcById), 0)
  const pkgRev = monthPkgs.reduce((sum, p) => sum + p.paid_price, 0)
  const totalRev = bookingRev + pkgRev
  const avg = completed.length > 0 ? Math.round(bookingRev / completed.length) : 0
  const totalBooked = completed.length + cancelledCount
  const cancelRate = totalBooked > 0 ? Math.round((cancelledCount / totalBooked) * 100) : 0

  const prevRev =
    prevBookingsRes.data.reduce((sum, b) => sum + bookingTotal(b, svcById), 0) +
    prevPkgRes.data.reduce((sum, p) => sum + p.paid_price, 0)
  const momGrowth = prevRev > 0 ? Math.round(((totalRev - prevRev) / prevRev) * 100) : null

  // Services done this month, keyed by id: the men's and women's versions of
  // a service share a name.
  const svcMap = new Map<string, { id: string; name: string; gender: string; count: number; revenue: number }>()
  for (const b of completed) {
    for (const s of bookingServices(b, svcById)) {
      const row = svcMap.get(s.id) ?? { id: s.id, name: s.name, gender: s.gender_target, count: 0, revenue: 0 }
      row.count++
      row.revenue += s.price
      svcMap.set(s.id, row)
    }
  }
  const svcAll = Array.from(svcMap.values()).sort((a, b) => b.count - a.count || b.revenue - a.revenue)

  // A package bought this month alongside a visit this month is shown merged
  // into that visit's line instead of as its own transaction.
  const monthPkgById = new Map(monthPackages.map(p => [p.id, p]))
  const mergedPackageIds = new Set<string>()
  const bookingTxns = completed.map(b => {
    const linkedPkg = b.linked_package_id ? monthPkgById.get(b.linked_package_id) ?? null : null
    if (linkedPkg) mergedPackageIds.add(linkedPkg.id)
    const svcs = bookingServices(b, svcById)
    const svcLabel = svcs.length ? svcs.map(s => s.name).join(', ') : 'Layanan'
    return {
      id: b.id,
      type: 'booking' as const,
      customerName: b.customer?.name ?? '—',
      label: linkedPkg ? `${svcLabel} + Beli Paket: ${linkedPkg.package_name}` : svcLabel,
      amount: bookingTotal(b, svcById) + (linkedPkg?.paid_price ?? 0),
      date: b.date,
      sortKey: b.date + (b.time ?? '99:99'),
    }
  })
  const pkgTxns = monthPkgs
    .filter(p => !mergedPackageIds.has(p.id))
    .map(p => ({
      id: p.id,
      type: 'package' as const,
      customerName: p.customer?.name ?? '—',
      label: p.package_name,
      amount: p.paid_price,
      date: p.purchased_at.slice(0, 10),
      sortKey: p.purchased_at,
    }))
  const transactions = [...bookingTxns, ...pkgTxns]
    .sort((a, b) => b.sortKey.localeCompare(a.sortKey))
    .map(({ sortKey: _sortKey, ...t }) => t)

  return NextResponse.json({
    month,
    totalRev, bookingRev, pkgRev, avg,
    completedCount: completed.length,
    confirmedCount,
    cancelledCount,
    cancelRate,
    pkgCount: monthPkgs.length,
    momGrowth,
    svcTop: svcAll.slice(0, 10),
    svcTotal: svcAll.length,
    transactions,
  })
}
