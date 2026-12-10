export const dynamic = 'force-dynamic'

import { NextRequest, NextResponse } from 'next/server'
import { change, dbError, embed, rows } from '@/lib/db'

export async function GET() {
  try {
    const data = await rows(
      `select p.*, ${embed('services', 'p.service_id')} as service
       from packages p where p.is_active = true order by p.name`,
    )
    return NextResponse.json(data)
  } catch (e) {
    return dbError(e)
  }
}

export async function POST(req: NextRequest) {
  const { name, service_id, sessions, price, gender_target } = await req.json()
  if (!name?.trim() || !sessions || !price) {
    return NextResponse.json({ error: 'Name, sessions and price are required' }, { status: 400 })
  }
  // A package covers exactly one service
  if (!service_id) {
    return NextResponse.json({ error: 'Pilih satu layanan yang dicakup paket ini' }, { status: 400 })
  }
  try {
    const data = await change(
      `insert into packages (name, service_id, sessions, price, gender_target)
       values ($1, $2, $3, $4, $5) returning *`,
      `select w.*, ${embed('services', 'w.service_id')} as service from w`,
      [name.trim(), service_id, Number(sessions), Number(price), gender_target || 'all'],
    )
    return NextResponse.json(data, { status: 201 })
  } catch (e) {
    return dbError(e)
  }
}
