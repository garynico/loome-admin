import { NextRequest, NextResponse } from 'next/server'
import { safeEqual } from './auth'
import { PIN_HEADER } from './pin-header'

// The Ringkasan (revenue) PIN lives in the server setting DASHBOARD_PIN, so
// it never ships inside the page's code. The dashboard sends the PIN the
// user typed in the PIN_HEADER header with every revenue request.

// Returns an error response when the request may not see revenue numbers,
// or null when the PIN is right.
export function pinError(req: NextRequest): NextResponse | null {
  const pin = process.env.DASHBOARD_PIN
  if (!pin) {
    return NextResponse.json({ error: 'PIN belum diatur. Isi DASHBOARD_PIN di pengaturan Vercel.' }, { status: 503 })
  }
  if (!safeEqual(req.headers.get(PIN_HEADER) ?? '', pin)) {
    return NextResponse.json({ error: 'PIN salah' }, { status: 401 })
  }
  return null
}
