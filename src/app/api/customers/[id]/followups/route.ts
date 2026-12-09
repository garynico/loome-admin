export const dynamic = 'force-dynamic'

import { NextRequest, NextResponse } from 'next/server'
import { change, dbError } from '@/lib/db'

// Staff tapped WA on Perlu Follow Up: remember it, so the list can show
// "Sudah di-WA" and move the customer below the ones not contacted yet.
export async function POST(_req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const data = await change(
      'insert into customer_followups (customer_id) values ($1) returning *',
      'select * from w',
      [params.id],
    )
    return NextResponse.json(data, { status: 201 })
  } catch (e) {
    return dbError(e)
  }
}
