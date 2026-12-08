export const dynamic = 'force-dynamic'

import { NextRequest, NextResponse } from 'next/server'
import { pinError } from '@/lib/pin'

// Checks the Ringkasan PIN. Lives under /api/dashboard (not /api/auth), so
// only someone already logged in can even try a PIN.
export async function POST(req: NextRequest) {
  return pinError(req) ?? NextResponse.json({ ok: true })
}
