// Shared revenue maths for the Ringkasan endpoints. These mirror exactly how
// the dashboard used to add things up in the browser, so the numbers don't
// change — only where they are worked out.

export type SvcRow = { id: string; name: string; price: number; gender_target: string }

export type BookingRow = {
  service_id: string | null
  service_ids: string[] | null
  custom_price: number | null
}

// A booking's services: its service_ids list, falling back to the single
// service_id for older bookings. Services that were deleted are skipped.
export function bookingServices(b: BookingRow, svcById: Map<string, SvcRow>): SvcRow[] {
  const ids = b.service_ids ?? (b.service_id ? [b.service_id] : [])
  const list = ids.map(id => svcById.get(id)).filter((s): s is SvcRow => !!s)
  if (list.length) return list
  const single = b.service_id ? svcById.get(b.service_id) : undefined
  return single ? [single] : []
}

// What the customer paid: the custom price if one was set, otherwise the sum
// of the services' list prices.
export function bookingTotal(b: BookingRow, svcById: Map<string, SvcRow>): number {
  return b.custom_price ?? bookingServices(b, svcById).reduce((sum, s) => sum + s.price, 0)
}

// "2026-12" → { start: "2026-12-01", end: "2027-01-01" } (end is exclusive).
export function monthRange(month: string) {
  const [y, m] = month.split('-').map(Number)
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`
  return { start: `${month}-01`, end: `${next}-01` }
}

export function shiftMonth(month: string, delta: number) {
  const [y, m] = month.split('-').map(Number)
  const total = y * 12 + (m - 1) + delta
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`
}

export function isMonth(s: string | null): s is string {
  return !!s && /^\d{4}-(0[1-9]|1[0-2])$/.test(s)
}
