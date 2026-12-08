export const dynamic = 'force-dynamic'

import { NextRequest, NextResponse } from 'next/server'
import { change, db, dbError, notFound, row, setClause } from '@/lib/db'

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const body = await req.json()
  const { name, price, duration_minutes, is_active, gender_target } = body

  const updates: Record<string, unknown> = {}
  if (name !== undefined) updates.name = name.trim()
  if (price !== undefined) updates.price = Number(price)
  if (duration_minutes !== undefined) updates.duration_minutes = Number(duration_minutes)
  if (is_active !== undefined) updates.is_active = is_active
  if (gender_target !== undefined) updates.gender_target = gender_target

  try {
    const set = setClause(updates, 2)
    const data = set.params.length
      ? await change(`update services set ${set.sql} where id = $1 returning *`, 'select * from w', [params.id, ...set.params])
      : await row('select * from services where id = $1', [params.id])
    if (!data) return notFound('Layanan')
    return NextResponse.json(data)
  } catch (e) {
    return dbError(e)
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  try {
    await db().query('update services set is_active = false where id = $1', [params.id])
    return NextResponse.json({ ok: true })
  } catch (e) {
    return dbError(e)
  }
}
