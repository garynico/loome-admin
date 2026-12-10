export const dynamic = 'force-dynamic'

import { NextRequest, NextResponse } from 'next/server'
import { adjustSessionsQuery, bookingColumns, changeQuery, db, dbError, rows, servicesByIds } from '@/lib/db'
import { parsePackageIds } from '@/lib/packages'

async function attachServices(bookings: Record<string, unknown>[]) {
  const allIds = Array.from(new Set(bookings.flatMap(b => (b.service_ids as string[] | null) ?? [])))
  const serviceMap: Record<string, unknown> = {}
  for (const s of await servicesByIds(allIds)) serviceMap[(s as { id: string }).id] = s
  return bookings.map(b => {
    const ids = (b.service_ids as string[] | null) ?? (b.service_id ? [b.service_id as string] : [])
    const services = ids.map(id => serviceMap[id]).filter(Boolean)
    return { ...b, services: services.length ? services : (b.service ? [b.service] : []) }
  })
}

const BOOKING_COLUMNS = bookingColumns('b')
const DAY = /^\d{4}-\d{2}-\d{2}$/

function intParam(v: string | null, min: number, max: number, fallback: number) {
  const n = Number(v)
  return Number.isInteger(n) && n >= min && n <= max ? n : fallback
}

// Pesanan loads only what it shows: bookings still to do, plus everything
// from the last few weeks ("recent"). Older finished/cancelled bookings come
// in pages ("older") when someone taps "load more". The two views split the
// table exactly, so no booking is in both or in neither.
function recentBookings(since: string) {
  return rows(
    `select ${BOOKING_COLUMNS} from bookings b
     where b.status = 'confirmed' or b.date >= $1 or (b.date is null and b.status <> 'cancelled')
     order by b.date, b.time, b.id`,
    [since],
  )
}

function olderBookings(since: string, offset: number, limit: number) {
  return rows(
    `select ${BOOKING_COLUMNS} from bookings b
     where b.status in ('completed', 'cancelled')
       and (b.date < $1 or (b.date is null and b.status = 'cancelled'))
     order by b.date desc nulls last, b.time desc, b.id desc
     offset $2 limit $3`,
    [since, offset, limit],
  )
}

// Search across all bookings by customer name or service name, newest first.
// Very common words (a popular service) are capped to the newest results so
// a search never downloads the whole table; `capped` says when that happened.
const SEARCH_LIMIT = 200

async function searchBookings(q: string) {
  // Treat % _ and \ in what was typed as plain characters, not wildcards.
  const pattern = `%${q.slice(0, 60).replace(/[%_\\]/g, m => '\\' + m)}%`
  const svcIds = (await rows<{ id: string }>('select id from services where name ilike $1', [pattern])).map(s => s.id)

  const [a, b] = await Promise.all([
    rows<{ id: string; date: string | null }>(
      `select ${BOOKING_COLUMNS} from bookings b
       join customers c on c.id = b.customer_id
       where c.name ilike $1
       order by b.date desc nulls first, b.id
       limit $2`,
      [pattern, SEARCH_LIMIT + 1],
    ),
    svcIds.length
      ? rows<{ id: string; date: string | null }>(
          // service_ids is a JSON list: ?| means "contains any of these ids".
          `select ${BOOKING_COLUMNS} from bookings b
           where b.service_id::text = any($1::text[]) or b.service_ids ?| $1::text[]
           order by b.date desc nulls first, b.id
           limit $2`,
          [svcIds, SEARCH_LIMIT + 1],
        )
      : Promise.resolve([]),
  ])
  const seen = new Set<string>()
  const merged = [...a, ...b]
    .filter(r => {
      if (seen.has(r.id)) return false
      seen.add(r.id)
      return true
    })
    // newest first; bookings without a date yet go on top
    .sort((x, y) => (y.date ?? '9999').localeCompare(x.date ?? '9999'))
  return { data: merged.slice(0, SEARCH_LIMIT), capped: merged.length > SEARCH_LIMIT }
}

export async function GET(req: NextRequest) {
  const view = req.nextUrl.searchParams.get('view')
  const since = req.nextUrl.searchParams.get('since')
  const q = req.nextUrl.searchParams.get('q')?.trim()

  try {
    if (q) {
      const { data, capped } = await searchBookings(q)
      return NextResponse.json(await attachServices(data as Record<string, unknown>[]), {
        headers: capped ? { 'X-Search-Capped': String(SEARCH_LIMIT) } : undefined,
      })
    }

    if (view === 'recent' || view === 'older') {
      if (!since || !DAY.test(since)) return NextResponse.json({ error: 'since=YYYY-MM-DD is required' }, { status: 400 })
      const data = view === 'recent'
        ? await recentBookings(since)
        : await olderBookings(
            since,
            intParam(req.nextUrl.searchParams.get('offset'), 0, 1_000_000, 0),
            intParam(req.nextUrl.searchParams.get('limit'), 1, 200, 100),
          )
      return NextResponse.json(await attachServices(data))
    }

    const date = req.nextUrl.searchParams.get('date')
    const month = req.nextUrl.searchParams.get('month')
    const customerId = req.nextUrl.searchParams.get('customer_id')

    const where: string[] = []
    const params: unknown[] = []
    if (date) {
      params.push(date)
      where.push(`b.date = $${params.length}`)
    } else if (month) {
      const [year, mon] = month.split('-')
      const start = `${year}-${mon}-01`
      const end = new Date(Number(year), Number(mon), 0).toISOString().split('T')[0]
      params.push(start, end)
      where.push(`b.date >= $${params.length - 1}`, `b.date <= $${params.length}`)
    }
    if (customerId) {
      params.push(customerId)
      where.push(`b.customer_id = $${params.length}`)
    }

    const data = await rows(
      `select ${BOOKING_COLUMNS} from bookings b
       ${where.length ? `where ${where.join(' and ')}` : ''}
       order by b.date, b.time, b.id`,
      params,
    )
    return NextResponse.json(await attachServices(data))
  } catch (e) {
    return dbError(e)
  }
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

  // A down payment is part of the total, so it can't be negative or exceed it
  const dp = Number(dp_amount ?? 0)
  if (!Number.isFinite(dp) || dp < 0) {
    return NextResponse.json({ error: 'DP tidak valid' }, { status: 400 })
  }
  if (custom_price != null && dp > Number(custom_price)) {
    return NextResponse.json({ error: 'DP tidak boleh lebih besar dari total' }, { status: 400 })
  }

  try {
    // The booking and the session taken from each package it uses are saved
    // together: either all of it is saved or none of it.
    const [inserted] = await db().transaction([
      changeQuery(
        `insert into bookings
           (customer_id, service_id, service_ids, date, time, duration_minutes, notes,
            custom_price, dp_amount, customer_package_id, customer_package_ids, linked_package_id)
         values ($1, $2, $3::jsonb, $4, $5, $6, $7, $8, $9, $10, $11::uuid[], $12)
         returning *`,
        `select ${bookingColumns('w')} from w`,
        [
          customer_id,
          ids[0],
          JSON.stringify(ids),
          date || null,
          time || null,
          duration_minutes || null,
          notes || null,
          custom_price ?? null,
          dp_amount ?? 0,
          packageIds[0] ?? null,
          packageIds,
          linked_package_id || null,
        ],
      ),
      ...packageIds.map(pkgId => adjustSessionsQuery(pkgId, 1)),
    ])
    const data = (inserted as { j: Record<string, unknown> }[])[0].j

    const [enriched] = await attachServices([data])
    return NextResponse.json(enriched, { status: 201 })
  } catch (e) {
    return dbError(e)
  }
}
