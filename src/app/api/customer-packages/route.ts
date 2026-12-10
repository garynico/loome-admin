export const dynamic = 'force-dynamic'

import { NextRequest, NextResponse } from 'next/server'
import { change, dbError, embed, row, rows } from '@/lib/db'
import { bookingPackageIds } from '@/lib/packages'

export async function GET(req: NextRequest) {
  const customerId = req.nextUrl.searchParams.get('customer_id')
  const status = req.nextUrl.searchParams.get('status')

  try {
    const where: string[] = []
    const params: unknown[] = []
    if (customerId) { params.push(customerId); where.push(`cp.customer_id = $${params.length}`) }
    if (status) { params.push(status); where.push(`cp.status = $${params.length}`) }

    // A purchase copies the package's service when it is bought. A package that
    // was given its service afterwards leaves older purchases blank, so fall
    // back to the package's own service.
    const serviceOf = 'coalesce(cp.service_id, (select pk.service_id from packages pk where pk.id = cp.package_id))'

    const data = await rows(
      `select cp.*,
         ${embed('services', serviceOf)} as service,
         ${embed('customers', 'cp.customer_id')} as customer,
         ${embed('packages', 'cp.package_id', 'gender_target')} as package
       from customer_packages cp
       ${where.length ? `where ${where.join(' and ')}` : ''}
       order by cp.purchased_at, cp.id`,
      params,
    )

    // Attach last confirmed booking date per customer_package. Filter by
    // "used any package" (plus the customer, when given) rather than listing
    // every package id.
    const lastUsedMap: Record<string, string> = {}
    if (data.length > 0) {
      const bookings = await rows<{ customer_package_id: string | null; customer_package_ids: string[] | null; date: string }>(
        `select customer_package_id, customer_package_ids, date from bookings
         where customer_package_ids <> '{}' and status <> 'cancelled' and date is not null
         ${customerId ? 'and customer_id = $1' : ''}
         order by date desc, id`,
        customerId ? [customerId] : [],
      )
      for (const b of bookings) {
        for (const pkgId of bookingPackageIds(b)) {
          if (!lastUsedMap[pkgId]) lastUsedMap[pkgId] = b.date
        }
      }
    }

    const enriched = data.map(cp => ({
      ...cp,
      service_id: cp.service_id ?? (cp.service as { id: string } | null)?.id ?? null,
      last_booking_date: lastUsedMap[cp.id as string] ?? null,
    }))
    return NextResponse.json(enriched)
  } catch (e) {
    return dbError(e)
  }
}

export async function POST(req: NextRequest) {
  const { customer_id, package_id, paid_price, notes } = await req.json()
  if (!customer_id || !package_id) {
    return NextResponse.json({ error: 'customer_id and package_id are required' }, { status: 400 })
  }

  let pkg: { name: string; service_id: string | null; sessions: number; price: number } | null = null
  try {
    pkg = await row('select * from packages where id = $1', [package_id])
  } catch {
    pkg = null
  }
  if (!pkg) {
    return NextResponse.json({ error: 'Package not found' }, { status: 404 })
  }
  // A package covers exactly one service; without it a purchase can't tell what it pays for
  if (!pkg.service_id) {
    return NextResponse.json(
      { error: 'Paket ini belum punya layanan. Isi dulu di Layanan → Paket → Edit.' },
      { status: 400 },
    )
  }

  try {
    const data = await change(
      `insert into customer_packages
         (customer_id, package_id, package_name, service_id, sessions_total, sessions_used, paid_price, notes)
       values ($1, $2, $3, $4, $5, 0, $6, $7) returning *`,
      `select w.*, ${embed('services', 'w.service_id')} as service from w`,
      [customer_id, package_id, pkg.name, pkg.service_id, pkg.sessions, paid_price ?? pkg.price, notes || null],
    )
    return NextResponse.json(data, { status: 201 })
  } catch (e) {
    return dbError(e)
  }
}
