import { neon, type NeonQueryFunction } from '@neondatabase/serverless'
import { NextResponse } from 'next/server'

// Neon over HTTP: every query is one web request and no connection is kept
// open, so the database can go to sleep 5 minutes after the last use. That
// keeps it inside the free plan's monthly compute hours.
let _sql: NeonQueryFunction<false, false> | null = null

export function db(): NeonQueryFunction<false, false> {
  if (!_sql) {
    const url = process.env.DATABASE_URL
    if (!url) throw new Error('DATABASE_URL is not set')
    // Next.js stores web requests made on the server and replays the stored
    // answer for an identical request later. Query results must always be
    // fresh, so these requests are never stored.
    _sql = neon(url, { fetchOptions: { cache: 'no-store' } })
  }
  return _sql
}

export type Row = Record<string, unknown>

// Rows are turned into JSON by Postgres itself (to_json), the same way the
// old Supabase API did. Dates, times and timestamps therefore arrive as the
// exact same text as before: no JavaScript Date objects, no timezone shifts.
const asJson = (query: string) => `select to_json(t) as j from (${query}) t`

export async function rows<T = Row>(query: string, params: unknown[] = []): Promise<T[]> {
  const res = (await db().query(asJson(query), params)) as { j: T }[]
  return res.map(r => r.j)
}

export async function row<T = Row>(query: string, params: unknown[] = []): Promise<T | null> {
  const [first] = await rows<T>(query, params)
  return first ?? null
}

// An insert/update/delete written as `... returning *`, whose rows are then
// shaped by `select`, which reads them from `w`.
export function changeQuery(change: string, select: string, params: unknown[] = []) {
  return db().query(`with w as (${change}) ${asJson(select)}`, params)
}

export async function change<T = Row>(change: string, select: string, params: unknown[] = []): Promise<T | null> {
  const res = (await changeQuery(change, select, params)) as { j: T }[]
  return res[0]?.j ?? null
}

// A related row embedded as an object (or null), like Supabase's
// `customer:customers(*)`. `fk` is the column holding the related id.
export function embed(table: string, fk: string, cols = '*') {
  return `(select to_json(x) from (select ${cols} from ${table} where id = ${fk}) x)`
}

// Every booking with its customer, main service and the package bought
// alongside it, as the booking screens expect.
export function bookingColumns(alias: string) {
  return `${alias}.*,
    ${embed('customers', `${alias}.customer_id`)} as customer,
    ${embed('services', `${alias}.service_id`)} as service,
    ${embed('customer_packages', `${alias}.linked_package_id`, 'id, package_name, paid_price')} as linked_package`
}

// `col = $n, ...` for an update. Column names come from the route's own code,
// never from the request. JSON columns are sent as JSON text.
export function setClause(updates: Row, firstParam: number, jsonColumns: string[] = []) {
  const keys = Object.keys(updates)
  for (const k of keys) if (!/^[a-z_]+$/.test(k)) throw new Error(`Bad column name: ${k}`)
  return {
    sql: keys.map((k, i) => `${k} = $${firstParam + i}`).join(', '),
    params: keys.map(k => (jsonColumns.includes(k) ? JSON.stringify(updates[k]) : updates[k])),
  }
}

// Sessions held by a booking on a customer's package, via the database's own
// function so the count can't go wrong when two people save at once.
export function adjustSessionsQuery(pkgId: string, delta: number) {
  return db().query('select adjust_package_sessions($1::uuid, $2::int)', [pkgId, delta])
}

export async function servicesByIds(ids: string[]): Promise<Row[]> {
  if (ids.length === 0) return []
  return rows('select * from services where id::text = any($1::text[])', [ids])
}

export function dbError(e: unknown, status = 500) {
  return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status })
}

export function notFound(what = 'Data') {
  return NextResponse.json({ error: `${what} tidak ditemukan` }, { status: 404 })
}
