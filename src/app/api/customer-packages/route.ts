export const dynamic = 'force-dynamic'

import { NextRequest, NextResponse } from 'next/server'
import { supabase, fetchAllRows } from '@/lib/supabase'
import { bookingPackageIds } from '@/lib/packages'

export async function GET(req: NextRequest) {
  const customerId = req.nextUrl.searchParams.get('customer_id')
  const status = req.nextUrl.searchParams.get('status')

  const { data, error } = await fetchAllRows(() => {
    let query = supabase
      .from('customer_packages')
      .select('*, service:services(*), customer:customers(*), package:packages(gender_target)')
      .order('purchased_at', { ascending: true })
      .order('id')
    if (customerId) query = query.eq('customer_id', customerId)
    if (status) query = query.eq('status', status)
    return query
  })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // Attach last confirmed booking date per customer_package. Filter by
  // "used any package" (plus the customer, when given) rather than listing
  // every package id: that list would grow the request URL without limit.
  const lastUsedMap: Record<string, string> = {}
  if (data.length > 0) {
    const { data: bookings } = await fetchAllRows(() => {
      let query = supabase
        .from('bookings')
        .select('customer_package_id, customer_package_ids, date')
        .neq('customer_package_ids', '{}')
        .neq('status', 'cancelled')
        .not('date', 'is', null)
        .order('date', { ascending: false })
        .order('id')
      if (customerId) query = query.eq('customer_id', customerId)
      return query
    })
    for (const b of bookings) {
      for (const pkgId of bookingPackageIds(b)) {
        if (!lastUsedMap[pkgId]) lastUsedMap[pkgId] = b.date
      }
    }
  }

  const enriched = data.map((cp: Record<string, unknown>) => ({
    ...cp,
    last_booking_date: lastUsedMap[cp.id as string] ?? null,
  }))
  return NextResponse.json(enriched)
}

export async function POST(req: NextRequest) {
  const { customer_id, package_id, paid_price, notes } = await req.json()
  if (!customer_id || !package_id) {
    return NextResponse.json({ error: 'customer_id and package_id are required' }, { status: 400 })
  }

  const { data: pkg, error: pkgErr } = await supabase
    .from('packages')
    .select('*')
    .eq('id', package_id)
    .single()

  if (pkgErr || !pkg) {
    return NextResponse.json({ error: 'Package not found' }, { status: 404 })
  }

  const { data, error } = await supabase
    .from('customer_packages')
    .insert({
      customer_id,
      package_id,
      package_name: pkg.name,
      service_id: pkg.service_id,
      sessions_total: pkg.sessions,
      sessions_used: 0,
      paid_price: paid_price ?? pkg.price,
      notes: notes || null,
    })
    .select('*, service:services(*)')
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data, { status: 201 })
}
