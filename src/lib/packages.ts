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

// Which of a booking's services its chosen packages pay for. A package tied to
// one service covers that service. A package for "all services" (no service_id)
// covers one service of the staff's choosing: the first picked services that no
// service-specific package already covers, one per such package. `serviceIds`
// must be in the order they were picked.
export function coveredServiceIds(
  serviceIds: string[],
  chosenPackages: { service_id: string | null }[],
): Set<string> {
  const covered = new Set<string>()
  for (const p of chosenPackages) if (p.service_id) covered.add(p.service_id)
  let open = chosenPackages.filter(p => !p.service_id).length
  for (const id of serviceIds) {
    if (open === 0) break
    if (!covered.has(id)) { covered.add(id); open-- }
  }
  return covered
}

// How many of the chosen "all services" packages have no service to cover yet.
export function uncoveredAnyPackages(
  serviceIds: string[],
  chosenPackages: { service_id: string | null }[],
): number {
  const specific = new Set(chosenPackages.map(p => p.service_id).filter((x): x is string => !!x))
  const free = serviceIds.filter(id => !specific.has(id)).length
  const anyCount = chosenPackages.filter(p => !p.service_id).length
  return Math.max(anyCount - free, 0)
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
