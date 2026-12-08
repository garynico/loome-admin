export const dynamic = 'force-dynamic'

import { NextRequest, NextResponse } from 'next/server'
import { supabase, fetchAllRows } from '@/lib/supabase'
import { parsePackageIds } from '@/lib/packages'

async function attachServices(bookings: Record<string, unknown>[]) {
  const allIds = Array.from(new Set(bookings.flatMap(b => (b.service_ids as string[] | null) ?? [])))
  const serviceMap: Record<string, unknown> = {}
  if (allIds.length > 0) {
    const { data } = await supabase.from('services').select('*').in('id', allIds)
    for (const s of data ?? []) serviceMap[(s as { id: string }).id] = s
  }
  return bookings.map(b => {
    const ids = (b.service_ids as string[] | null) ?? (b.service_id ? [b.service_id as string] : [])
    const services = ids.map(id => serviceMap[id]).filter(Boolean)
    return { ...b, services: services.length ? services : (b.service ? [b.service] : []) }
  })
}

const BOOKING_SELECT = '*, customer:customers(*), service:services(*), linked_package:customer_packages!linked_package_id(id, package_name, paid_price)'
const DAY = /^\d{4}-\d{2}-\d{2}$/

function intParam(v: string | null, min: number, max: number, fallback: number) {
  const n = Number(v)
  return Number.isInteger(n) && n >= min && n <= max ? n : fallback
}

// Pesanan loads only what it shows: bookings still to do, plus everything
// from the last few weeks ("recent"). Older finished/cancelled bookings come
// in pages ("older") when someone taps "load more". The two views split the
// table exactly, so no booking is in both or in neither.
async function recentBookings(since: string) {
  return fetchAllRows(() =>
    supabase.from('bookings')
      .select(BOOKING_SELECT)
      .or(`status.eq.confirmed,date.gte.${since},and(date.is.null,status.neq.cancelled)`)
      .order('date').order('time').order('id')
  )
}

async function olderBookings(since: string, offset: number, limit: number) {
  return supabase.from('bookings')
    .select(BOOKING_SELECT)
    .in('status', ['completed', 'cancelled'])
    .or(`date.lt.${since},and(date.is.null,status.eq.cancelled)`)
    .order('date', { ascending: false, nullsFirst: false })
    .order('time', { ascending: false })
    .order('id', { ascending: false })
    .range(offset, offset + limit - 1)
}

// Search across all bookings by customer name or service name, newest first.
// Very common words (a popular service) are capped to the newest results so
// a search never downloads the whole table; `capped` says when that happened.
const SEARCH_LIMIT = 200

async function searchBookings(q: string) {
  // Treat % _ and \ in what was typed as plain characters, not wildcards.
  const pattern = `%${q.slice(0, 60).replace(/[%_\\]/g, m => '\\' + m)}%`
  const { data: svcs, error: svcErr } = await supabase.from('services').select('id').ilike('name', pattern)
  if (svcErr) return { data: [], error: svcErr, capped: false }
  const svcIds = (svcs ?? []).map(s => s.id as string)

  const byCustomer = supabase.from('bookings')
    .select(BOOKING_SELECT.replace('customer:customers(*)', 'customer:customers!inner(*)'))
    .ilike('customer.name', pattern)
    .order('date', { ascending: false, nullsFirst: true })
    .limit(SEARCH_LIMIT + 1)
  const byService = svcIds.length
    ? supabase.from('bookings')
        .select(BOOKING_SELECT)
        // service_ids is a JSON list, so check "contains this id" per service.
        .or([`service_id.in.(${svcIds.join(',')})`, ...svcIds.map(id => `service_ids.cs.["${id}"]`)].join(','))
        .order('date', { ascending: false, nullsFirst: true })
        .limit(SEARCH_LIMIT + 1)
    : null

  const [a, b] = await Promise.all([byCustomer, byService ?? Promise.resolve({ data: [], error: null })])
  const error = a.error ?? b.error
  if (error) return { data: [], error, capped: false }
  const seen = new Set<string>()
  const rows = ([...(a.data ?? []), ...(b.data ?? [])] as { id: string; date: string | null }[])
    .filter(r => {
      if (seen.has(r.id)) return false
      seen.add(r.id)
      return true
    })
    // newest first; bookings without a date yet go on top
    .sort((x, y) => (y.date ?? '9999').localeCompare(x.date ?? '9999'))
  return { data: rows.slice(0, SEARCH_LIMIT), error: null, capped: rows.length > SEARCH_LIMIT }
}

export async function GET(req: NextRequest) {
  const view = req.nextUrl.searchParams.get('view')
  const since = req.nextUrl.searchParams.get('since')
  const q = req.nextUrl.searchParams.get('q')?.trim()

  if (q) {
    const { data, error, capped } = await searchBookings(q)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json(await attachServices(data as Record<string, unknown>[]), {
      headers: capped ? { 'X-Search-Capped': String(SEARCH_LIMIT) } : undefined,
    })
  }

  if (view === 'recent' || view === 'older') {
    if (!since || !DAY.test(since)) return NextResponse.json({ error: 'since=YYYY-MM-DD is required' }, { status: 400 })
    const { data, error } = view === 'recent'
      ? await recentBookings(since)
      : await olderBookings(
          since,
          intParam(req.nextUrl.searchParams.get('offset'), 0, 1_000_000, 0),
          intParam(req.nextUrl.searchParams.get('limit'), 1, 200, 100),
        )
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json(await attachServices((data ?? []) as Record<string, unknown>[]))
  }

  const date = req.nextUrl.searchParams.get('date')
  const month = req.nextUrl.searchParams.get('month')
  const customerId = req.nextUrl.searchParams.get('customer_id')

  const { data, error } = await fetchAllRows(() => {
    let query = supabase
      .from('bookings')
      .select(BOOKING_SELECT)
      .order('date')
      .order('time')
      .order('id')

    if (date) {
      query = query.eq('date', date)
    } else if (month) {
      const [year, mon] = month.split('-')
      const start = `${year}-${mon}-01`
      const end = new Date(Number(year), Number(mon), 0).toISOString().split('T')[0]
      query = query.gte('date', start).lte('date', end)
    }

    if (customerId) {
      query = query.eq('customer_id', customerId)
    }
    return query
  })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(await attachServices(data as Record<string, unknown>[]))
}

export async function POST(req: NextRequest) {
  const body = await req.json()
  const { customer_id, service_ids, date, time, duration_minutes, notes, custom_price, dp_amount } = body

  const ids: string[] = Array.isArray(service_ids) && service_ids.length > 0 ? service_ids : []
  if (!customer_id || ids.length === 0) {
    return NextResponse.json({ error: 'customer_id and at least one service are required' }, { status: 400 })
  }

  const { linked_package_id } = body
  const packageIds = parsePackageIds(body) ?? []

  const { data, error } = await supabase
    .from('bookings')
    .insert({
      customer_id,
      service_id: ids[0],
      service_ids: ids,
      date: date || null,
      time: time || null,
      duration_minutes: duration_minutes || null,
      notes: notes || null,
      custom_price: custom_price ?? null,
      dp_amount: dp_amount ?? 0,
      customer_package_id: packageIds[0] ?? null,
      customer_package_ids: packageIds,
      linked_package_id: linked_package_id || null,
    })
    .select('*, customer:customers(*), service:services(*), linked_package:customer_packages!linked_package_id(id, package_name, paid_price)')
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // Atomically deduct one session from each package used
  await Promise.all(packageIds.map(pkgId =>
    supabase.rpc('adjust_package_sessions', { pkg_id: pkgId, delta: 1 })
  ))

  const [enriched] = await attachServices([data as Record<string, unknown>])
  return NextResponse.json(enriched, { status: 201 })
}

