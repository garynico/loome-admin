import { createClient, SupabaseClient } from '@supabase/supabase-js'

let _client: SupabaseClient | null = null

export function getSupabase(): SupabaseClient {
  if (!_client) {
    _client = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    )
  }
  return _client
}

// Convenience proxy so existing code can use `supabase.from(...)` without changes
export const supabase = new Proxy({} as SupabaseClient, {
  get(_target, prop: string | symbol) {
    const client = getSupabase()
    const value = (client as unknown as Record<string | symbol, unknown>)[prop]
    return typeof value === 'function' ? value.bind(client) : value
  },
})

// Supabase's API returns at most 1,000 rows per request (the project's
// "Max rows" setting) and silently drops the rest — no error. Any list that
// can grow past that (all bookings, all customers) must page through it.
//
// `build` must return a FRESH query on every call (a query can only be run
// once) and end with a unique sort such as .order('id'), so rows can't
// shift between pages and get skipped or repeated.
const PAGE_SIZE = 1000

export async function fetchAllRows<T>(
  build: () => { range(from: number, to: number): PromiseLike<{ data: T[] | null; error: { message: string } | null }> }
): Promise<{ data: T[]; error: { message: string } | null }> {
  const rows: T[] = []
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await build().range(from, from + PAGE_SIZE - 1)
    if (error) return { data: rows, error }
    rows.push(...(data ?? []))
    if (!data || data.length < PAGE_SIZE) return { data: rows, error: null }
  }
}
