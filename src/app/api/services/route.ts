export const dynamic = 'force-dynamic'

import { NextRequest, NextResponse } from 'next/server'
import { change, dbError, rows } from '@/lib/db'

export async function GET() {
  try {
    return NextResponse.json(await rows('select * from services where is_active = true order by name'))
  } catch (e) {
    return dbError(e)
  }
}

export async function POST(req: NextRequest) {
  const body = await req.json()
  const { name, price, gender_target } = body

  if (!name?.trim() || !price) {
    return NextResponse.json({ error: 'Name and price are required' }, { status: 400 })
  }

  try {
    const data = await change(
      'insert into services (name, price, gender_target) values ($1, $2, $3) returning *',
      'select * from w',
      [name.trim(), Number(price), gender_target ?? 'all'],
    )
    return NextResponse.json(data, { status: 201 })
  } catch (e) {
    return dbError(e)
  }
}
