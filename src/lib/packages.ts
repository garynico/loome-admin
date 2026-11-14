// A booking can consume a session from several customer packages at once
// (e.g. a customer with an "Underarm" package and a "Full Leg" package
// doing both in one visit). The list lives in bookings.customer_package_ids;
// customer_package_id is kept in sync with its first entry for older rows
// and anything that still reads the single column.
export function bookingPackageIds(b: {
  customer_package_ids?: string[] | null
  customer_package_id?: string | null
}): string[] {
  if (b.customer_package_ids && b.customer_package_ids.length > 0) return b.customer_package_ids
  return b.customer_package_id ? [b.customer_package_id] : []
}

// Normalises a request body's package selection (new array field, or the
// legacy single field) into a de-duplicated list, or undefined when the
// body didn't mention packages at all.
export function parsePackageIds(body: {
  customer_package_ids?: unknown
  customer_package_id?: unknown
}): string[] | undefined {
  if (body.customer_package_ids !== undefined) {
    const raw = Array.isArray(body.customer_package_ids) ? body.customer_package_ids : []
    return Array.from(new Set(raw.filter((x): x is string => typeof x === 'string' && x.length > 0)))
  }
  if (body.customer_package_id !== undefined) {
    return typeof body.customer_package_id === 'string' && body.customer_package_id ? [body.customer_package_id] : []
  }
  return undefined
}
