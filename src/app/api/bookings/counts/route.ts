export const dynamic = 'force-dynamic'

import { NextRequest, NextResponse } from 'next/server'
import { dbError, row } from '@/lib/db'

const DAY = /^\d{4}-\d{2}-\d{2}$/

// Tab counts for Pesanan, counted by the database so the page doesn't need
// every booking just to show the numbers. `today` comes from the browser
// (the shop's local date); `since` is where Pesanan's "recent" view starts,
// and `older` is how many bookings sit before it, for the "load more" button.
export async function GET(req: NextRequest) {
  const today = req.nextUrl.searchParams.get('today')
  const since = req.nextUrl.searchParams.get('since')
  if (!today || !DAY.test(today) || !since || !DAY.test(since)) {
    return NextResponse.json({ error: 'today and since (YYYY-MM-DD) are required' }, { status: 400 })
  }

  try {
    const counts = await row(
      `select
         count(*)::int as "all",
         count(*) filter (where status = 'confirmed' and date >= $1)::int as upcoming,
         count(*) filter (where date is null and status <> 'cancelled')::int as unscheduled,
         count(*) filter (where status = 'completed')::int as completed,
         count(*) filter (where status = 'cancelled')::int as cancelled,
         count(*) filter (where status in ('completed', 'cancelled') and date is not null)::int as history,
         count(*) filter (where status in ('completed', 'cancelled')
                            and (date < $2 or (date is null and status = 'cancelled')))::int as older
       from bookings`,
      [today, since],
    )
    return NextResponse.json(counts)
  } catch (e) {
    return dbError(e)
  }
}
