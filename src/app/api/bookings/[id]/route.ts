export const dynamic = 'force-dynamic'

import { NextRequest, NextResponse } from 'next/server'
import { supabase } from '@/lib/supabase'
import { bookingPackageIds, parsePackageIds } from '@/lib/packages'

async function attachServices(booking: Record<string, unknown>) {
  const ids = (booking.service_ids as string[] | null) ?? (booking.service_id ? [booking.service_id as string] : [])
  if (ids.length === 0) return { ...booking, services: [] }
  const { data } = await supabase.from('services').select('*').in('id', ids)
  const serviceMap = Object.fromEntries((data ?? []).map((s: Record<string, unknown>) => [s.id as string, s]))
  return { ...booking, services: ids.map(id => serviceMap[id]).filter(Boolean) }
}

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const { data, error } = await supabase
    .from('bookings')
    .select('*, customer:customers(*), service:services(*)')
    .eq('id', params.id)
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 404 })
  return NextResponse.json(await attachServices(data as Record<string, unknown>))
}

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const body = await req.json()
  const { status, notes, date, time, service_ids, service_id, duration_minutes, custom_price, dp_amount } = body
  const packageIds = parsePackageIds(body)

  const updates: Record<string, unknown> = {}
  if (status !== undefined) updates.status = status
  if (notes !== undefined) updates.notes = notes
  if (date !== undefined) updates.date = date
  if (time !== undefined) updates.time = time
  if (duration_minutes !== undefined) updates.duration_minutes = duration_minutes
  if (custom_price !== undefined) updates.custom_price = custom_price
  if (dp_amount !== undefined) updates.dp_amount = dp_amount
  if (packageIds !== undefined) {
    updates.customer_package_ids = packageIds
    updates.customer_package_id = packageIds[0] ?? null
  }
  if (service_ids !== undefined) {
    const ids: string[] = Array.isArray(service_ids) ? service_ids : []
    updates.service_ids = ids
    updates.service_id = ids[0] ?? null
  } else if (service_id !== undefined) {
    updates.service_id = service_id
  }

  // Fetch current booking before updating
  const { data: current } = await supabase
    .from('bookings')
    .select('status, customer_package_id, customer_package_ids')
    .eq('id', params.id)
    .single()

  const { data, error } = await supabase
    .from('bookings')
    .update(updates)
    .eq('id', params.id)
    .select('*, customer:customers(*), service:services(*)')
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // Handle package session changes. A non-cancelled booking holds one
  // session on each of its packages; compare what it held before vs after
  // this update and apply only the difference per package. This covers
  // adding/removing packages, cancelling, reconfirming, and any mix of them.
  if (current) {
    const oldIds = bookingPackageIds(current)
    const newIds = packageIds ?? oldIds
    const wasHolding = current.status !== 'cancelled'
    const isHolding = (status ?? current.status) !== 'cancelled'

    const deltas = new Map<string, number>()
    if (wasHolding) for (const pkgId of oldIds) deltas.set(pkgId, (deltas.get(pkgId) ?? 0) - 1)
    if (isHolding) for (const pkgId of newIds) deltas.set(pkgId, (deltas.get(pkgId) ?? 0) + 1)

    await Promise.all(
      Array.from(deltas)
        .filter(([, delta]) => delta !== 0)
        .map(([pkgId, delta]) => supabase.rpc('adjust_package_sessions', { pkg_id: pkgId, delta }))
    )
  }

  return NextResponse.json(await attachServices(data as Record<string, unknown>))
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const { data: current } = await supabase
    .from('bookings')
    .select('status, customer_package_id, customer_package_ids')
    .eq('id', params.id)
    .single()

  const { error } = await supabase.from('bookings').delete().eq('id', params.id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // Restore package sessions unless booking was already cancelled (cancel already restored them)
  if (current && current.status !== 'cancelled') {
    await Promise.all(bookingPackageIds(current).map(pkgId =>
      supabase.rpc('adjust_package_sessions', { pkg_id: pkgId, delta: -1 })
    ))
  }

  return NextResponse.json({ ok: true })
}
