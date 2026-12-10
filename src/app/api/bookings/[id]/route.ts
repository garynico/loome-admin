export const dynamic = 'force-dynamic'

import { NextRequest, NextResponse } from 'next/server'
import { adjustSessionsQuery, changeQuery, db, dbError, embed, notFound, row, servicesByIds, setClause } from '@/lib/db'
import { bookingPackageIds, parsePackageIds } from '@/lib/packages'

async function attachServices(booking: Record<string, unknown>) {
  const ids = (booking.service_ids as string[] | null) ?? (booking.service_id ? [booking.service_id as string] : [])
  if (ids.length === 0) return { ...booking, services: [] }
  const data = await servicesByIds(ids)
  const serviceMap = Object.fromEntries(data.map(s => [s.id as string, s]))
  return { ...booking, services: ids.map(id => serviceMap[id]).filter(Boolean) }
}

const withCustomerAndService = (alias: string) =>
  `select ${alias}.*,
     ${embed('customers', `${alias}.customer_id`)} as customer,
     ${embed('services', `${alias}.service_id`)} as service`

type Current = {
  status: string
  customer_package_id: string | null
  customer_package_ids: string[] | null
  custom_price: number | null
  dp_amount: number | null
}

function currentBooking(id: string) {
  return row<Current>(
    'select status, customer_package_id, customer_package_ids, custom_price, dp_amount from bookings where id = $1',
    [id],
  )
}

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  let data: Record<string, unknown> | null
  try {
    data = await row(`${withCustomerAndService('b')} from bookings b where b.id = $1`, [params.id])
  } catch (e) {
    return dbError(e, 404)
  }
  if (!data) return notFound('Pesanan')
  try {
    return NextResponse.json(await attachServices(data))
  } catch (e) {
    return dbError(e)
  }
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

  try {
    // Booking as it was before this update
    const current = await currentBooking(params.id)
    if (!current) return notFound('Pesanan')

    // A down payment is part of the total: it can't be negative or exceed it,
    // whether the DP is raised or the total is lowered below the DP received.
    if (custom_price !== undefined || dp_amount !== undefined) {
      const price = custom_price !== undefined ? custom_price : current.custom_price
      const dp = Number((dp_amount !== undefined ? dp_amount : current.dp_amount) ?? 0)
      if (!Number.isFinite(dp) || dp < 0) {
        return NextResponse.json({ error: 'DP tidak valid' }, { status: 400 })
      }
      if (price != null && dp > Number(price)) {
        const error = dp_amount !== undefined
          ? 'DP tidak boleh lebih besar dari total'
          : `Total tidak boleh di bawah DP yang sudah diterima (Rp ${dp.toLocaleString('id-ID')})`
        return NextResponse.json({ error }, { status: 400 })
      }
    }

    // Package sessions: a non-cancelled booking holds one session on each of
    // its packages; compare what it held before vs after this update and
    // apply only the difference per package. This covers adding/removing
    // packages, cancelling, reconfirming, and any mix of them.
    const oldIds = bookingPackageIds(current)
    const newIds = packageIds ?? oldIds
    const wasHolding = current.status !== 'cancelled'
    const isHolding = (status ?? current.status) !== 'cancelled'
    const deltas = new Map<string, number>()
    if (wasHolding) for (const pkgId of oldIds) deltas.set(pkgId, (deltas.get(pkgId) ?? 0) - 1)
    if (isHolding) for (const pkgId of newIds) deltas.set(pkgId, (deltas.get(pkgId) ?? 0) + 1)
    const adjustments = Array.from(deltas)
      .filter(([, delta]) => delta !== 0)
      .map(([pkgId, delta]) => adjustSessionsQuery(pkgId, delta))

    // The booking change and its package sessions are saved together.
    const set = setClause(updates, 2, ['service_ids'])
    const select = `${withCustomerAndService('w')} from w`
    const [updated] = await db().transaction([
      set.params.length
        ? changeQuery(`update bookings set ${set.sql} where id = $1 returning *`, select, [params.id, ...set.params])
        : changeQuery('select * from bookings where id = $1', select, [params.id]),
      ...adjustments,
    ])
    const data = (updated as { j: Record<string, unknown> }[])[0]?.j
    if (!data) return notFound('Pesanan')

    return NextResponse.json(await attachServices(data))
  } catch (e) {
    return dbError(e)
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const current = await currentBooking(params.id)

    // Give back package sessions unless the booking was already cancelled
    // (cancelling already gave them back). Saved together with the delete.
    await db().transaction([
      db().query('delete from bookings where id = $1', [params.id]),
      ...(current && current.status !== 'cancelled'
        ? bookingPackageIds(current).map(pkgId => adjustSessionsQuery(pkgId, -1))
        : []),
    ])

    return NextResponse.json({ ok: true })
  } catch (e) {
    return dbError(e)
  }
}
