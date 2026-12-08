export const dynamic = 'force-dynamic'

import { NextRequest, NextResponse } from 'next/server'
import { change, db, dbError, embed, notFound, row, rows, servicesByIds, setClause } from '@/lib/db'

async function attachServices(bookings: Record<string, unknown>[]) {
  const allIds = Array.from(new Set(bookings.flatMap(b => (b.service_ids as string[] | null) ?? [])))
  const serviceMap: Record<string, unknown> = {}
  for (const s of await servicesByIds(allIds)) serviceMap[(s as { id: string }).id] = s
  return bookings.map(b => {
    const ids = (b.service_ids as string[] | null) ?? (b.service_id ? [b.service_id as string] : [])
    const services = ids.map(id => serviceMap[id]).filter(Boolean)
    return { ...b, services: services.length ? services : (b.service ? [b.service] : []) }
  })
}

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  let customer: Record<string, unknown> | null
  try {
    customer = await row('select * from customers where id = $1', [params.id])
  } catch (e) {
    return dbError(e, 404)
  }
  if (!customer) return notFound('Pelanggan')

  try {
    const bookings = await rows(
      `select b.*, ${embed('services', 'b.service_id')} as service
       from bookings b where b.customer_id = $1
       order by b.date desc, b.time desc`,
      [params.id],
    )
    const enriched = await attachServices(bookings)
    return NextResponse.json({ customer, bookings: enriched })
  } catch (e) {
    return dbError(e)
  }
}

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const body = await req.json()
  const { name, phone, gender, notes } = body

  const updates: Record<string, unknown> = {}
  if (name !== undefined) updates.name = name
  if (phone !== undefined) updates.phone = phone
  if (gender !== undefined) updates.gender = gender
  if (notes !== undefined) updates.notes = notes

  try {
    const set = setClause(updates, 2)
    const data = set.params.length
      ? await change(`update customers set ${set.sql} where id = $1 returning *`, 'select * from w', [params.id, ...set.params])
      : await row('select * from customers where id = $1', [params.id])
    if (!data) return notFound('Pelanggan')
    return NextResponse.json(data)
  } catch (e) {
    return dbError(e)
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  try {
    await db().query('update customers set is_deleted = true where id = $1', [params.id])
    return NextResponse.json({ ok: true })
  } catch (e) {
    return dbError(e)
  }
}

export async function POST(_req: NextRequest, { params }: { params: { id: string } }) {
  // Restore a soft-deleted customer
  try {
    await db().query('update customers set is_deleted = false where id = $1', [params.id])
    return NextResponse.json({ ok: true })
  } catch (e) {
    return dbError(e)
  }
}
