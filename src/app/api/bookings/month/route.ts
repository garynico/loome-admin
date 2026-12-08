export const dynamic = 'force-dynamic'

import { NextRequest, NextResponse } from 'next/server'
import { dbError, rows } from '@/lib/db'

export async function GET(req: NextRequest) {
  const month = req.nextUrl.searchParams.get('month')
  if (!month) return NextResponse.json({ error: 'month required' }, { status: 400 })

  const [year, mon] = month.split('-')
  const start = `${year}-${mon.padStart(2, '0')}-01`
  const lastDay = new Date(Number(year), Number(mon), 0).getDate()
  const end = `${year}-${mon.padStart(2, '0')}-${lastDay}`

  try {
    return NextResponse.json(
      await rows('select date from bookings where date >= $1 and date <= $2 order by date', [start, end]),
    )
  } catch (e) {
    return dbError(e)
  }
}
