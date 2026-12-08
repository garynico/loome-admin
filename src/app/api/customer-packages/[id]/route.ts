export const dynamic = 'force-dynamic'

import { NextRequest, NextResponse } from 'next/server'
import { change, db, dbError, embed, notFound, row, setClause } from '@/lib/db'

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const { sessions_used, status, notes } = await req.json()
  const updates: Record<string, unknown> = {}
  if (sessions_used !== undefined) updates.sessions_used = sessions_used
  if (status !== undefined) updates.status = status
  if (notes !== undefined) updates.notes = notes

  try {
    const set = setClause(updates, 2)
    const select = (alias: string) => `select ${alias}.*, ${embed('services', `${alias}.service_id`)} as service`
    const data = set.params.length
      ? await change(`update customer_packages set ${set.sql} where id = $1 returning *`, `${select('w')} from w`, [params.id, ...set.params])
      : await row(`${select('cp')} from customer_packages cp where cp.id = $1`, [params.id])
    if (!data) return notFound('Paket pelanggan')
    return NextResponse.json(data)
  } catch (e) {
    return dbError(e)
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  try {
    await db().query('delete from customer_packages where id = $1', [params.id])
    return NextResponse.json({ ok: true })
  } catch (e) {
    return dbError(e)
  }
}
