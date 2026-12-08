export const dynamic = 'force-dynamic'

import { NextRequest, NextResponse } from 'next/server'
import { change, dbError, rows } from '@/lib/db'

type Customer = { id: string; name: string; [key: string]: unknown }
type LastBooking = { customer_id: string; date: string; service_ids: string[] | null; service_id: string | null; custom_price: number | null }

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams.get('q')
  const followup = req.nextUrl.searchParams.get('followup')

  try {
    if (followup === 'true') {
      const [customers, bookings, services] = await Promise.all([
        rows<Customer>('select * from customers where is_deleted = false order by name, id'),
        rows<LastBooking>(
          `select customer_id, date, service_ids, service_id, custom_price from bookings
           where status <> 'cancelled' and date is not null
           order by date desc, id`,
        ),
        rows<{ id: string; name: string; price: number }>('select id, name, price from services'),
      ])

      const serviceMap = new Map(services.map(s => [s.id, { name: s.name, price: s.price }]))

      // Last non-cancelled booking per customer
      const lastBooking = new Map<string, LastBooking>()
      for (const b of bookings) {
        if (!lastBooking.has(b.customer_id)) lastBooking.set(b.customer_id, b)
      }

      const cutoff = new Date()
      cutoff.setDate(cutoff.getDate() - 30)
      const cutoffStr = cutoff.toISOString().split('T')[0]

      const result = customers
        .filter(c => {
          const lb = lastBooking.get(c.id)
          return lb && lb.date < cutoffStr
        })
        .map(c => {
          const lb = lastBooking.get(c.id)!
          const ids = lb.service_ids?.length ? lb.service_ids : lb.service_id ? [lb.service_id] : []
          const svcs = ids.map(id => serviceMap.get(id)).filter(Boolean) as { name: string; price: number }[]
          const price = lb.custom_price ?? svcs.reduce((s, x) => s + x.price, 0)
          return {
            ...c,
            last_booking_date: lb.date,
            last_service: svcs.map(s => s.name).join(', ') || null,
            last_price: price || null,
          }
        })
        .sort((a, b) => a.last_booking_date.localeCompare(b.last_booking_date))

      return NextResponse.json(result)
    }

    const data = q
      ? await rows(
          `select * from customers where is_deleted = false and (name ilike $1 or phone ilike $1) order by name, id`,
          [`%${q}%`],
        )
      : await rows('select * from customers where is_deleted = false order by name, id')
    return NextResponse.json(data)
  } catch (e) {
    return dbError(e)
  }
}

export async function POST(req: NextRequest) {
  const body = await req.json()
  const { name, phone, gender } = body

  if (!name?.trim() || !phone?.trim()) {
    return NextResponse.json({ error: 'Name and phone are required' }, { status: 400 })
  }

  try {
    const data = await change(
      'insert into customers (name, phone, gender) values ($1, $2, $3) returning *',
      'select * from w',
      [name.trim(), phone.trim(), gender ?? null],
    )
    return NextResponse.json(data, { status: 201 })
  } catch (e) {
    return dbError(e)
  }
}
