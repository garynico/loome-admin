export const dynamic = 'force-dynamic'

import { NextRequest, NextResponse } from 'next/server'
import { supabase } from '@/lib/supabase'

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

  const count = () => supabase.from('bookings').select('id', { count: 'exact', head: true })
  const results = await Promise.all([
    count(),
    count().eq('status', 'confirmed').gte('date', today),
    count().is('date', null).neq('status', 'cancelled'),
    count().eq('status', 'completed'),
    count().eq('status', 'cancelled'),
    count().in('status', ['completed', 'cancelled']).not('date', 'is', null),
    count().in('status', ['completed', 'cancelled']).or(`date.lt.${since},and(date.is.null,status.eq.cancelled)`),
  ])
  const failed = results.find(r => r.error)
  if (failed?.error) return NextResponse.json({ error: failed.error.message }, { status: 500 })

  const [all, upcoming, unscheduled, completed, cancelled, history, older] = results.map(r => r.count ?? 0)
  return NextResponse.json({ all, upcoming, unscheduled, completed, cancelled, history, older })
}
