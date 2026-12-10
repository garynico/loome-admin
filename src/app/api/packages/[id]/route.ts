export const dynamic = 'force-dynamic'

import { NextRequest, NextResponse } from 'next/server'
import { change, db, dbError, embed, notFound, row, setClause } from '@/lib/db'

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const body = await req.json()
  const { name, service_id, sessions, price, is_active, gender_target } = body
  // A package covers exactly one service, so it can't be cleared
  if (service_id !== undefined && !service_id) {
    return NextResponse.json({ error: 'Pilih satu layanan yang dicakup paket ini' }, { status: 400 })
  }
  const updates: Record<string, unknown> = {}
  if (name !== undefined) updates.name = name.trim()
  if (service_id !== undefined) updates.service_id = service_id
  if (sessions !== undefined) updates.sessions = Number(sessions)
  if (price !== undefined) updates.price = Number(price)
  if (is_active !== undefined) updates.is_active = is_active
  if (gender_target !== undefined) updates.gender_target = gender_target || 'all'

  try {
    const set = setClause(updates, 2)
    const select = (alias: string) => `select ${alias}.*, ${embed('services', `${alias}.service_id`)} as service`
    const data = set.params.length
      ? await change(`update packages set ${set.sql} where id = $1 returning *`, `${select('w')} from w`, [params.id, ...set.params])
      : await row(`${select('p')} from packages p where p.id = $1`, [params.id])
    if (!data) return notFound('Paket')
    return NextResponse.json(data)
  } catch (e) {
    return dbError(e)
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  try {
    await db().query('update packages set is_active = false where id = $1', [params.id])
    return NextResponse.json({ ok: true })
  } catch (e) {
    return dbError(e)
  }
}
