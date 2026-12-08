import { SignJWT, jwtVerify } from 'jose'

// Each branch's copy sets its own login in its Vercel project settings
// (ADMIN_USERNAME / ADMIN_PASSWORD), so nothing secret lives in the code.
const COOKIE_NAME = 'loome-admin-token'

// Compares two strings in constant time, so the time a wrong guess takes
// doesn't reveal how many characters were right. Plain JS on purpose: this
// file is also loaded by the middleware, where Node's crypto isn't available.
export function safeEqual(a: string, b: string) {
  let diff = a.length ^ b.length
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0)
  }
  return diff === 0
}

function getSecret() {
  const secret = process.env.AUTH_SECRET
  if (!secret) throw new Error('AUTH_SECRET env var is not set')
  return new TextEncoder().encode(secret)
}

export function loginConfigured() {
  return !!process.env.ADMIN_USERNAME && !!process.env.ADMIN_PASSWORD
}

export function checkCredentials(username: unknown, password: unknown) {
  const user = process.env.ADMIN_USERNAME
  const pass = process.env.ADMIN_PASSWORD
  if (!user || !pass || typeof username !== 'string' || typeof password !== 'string') return false
  // Evaluate both so a wrong username takes as long as a wrong password.
  const userOk = safeEqual(username, user)
  const passOk = safeEqual(password, pass)
  return userOk && passOk
}

export async function signToken(): Promise<string> {
  return new SignJWT({ admin: true })
    .setProtectedHeader({ alg: 'HS256' })
    .setExpirationTime('30d')
    .setIssuedAt()
    .sign(getSecret())
}

export async function verifyToken(token: string): Promise<boolean> {
  try {
    const { payload } = await jwtVerify(token, getSecret())
    return payload.admin === true
  } catch {
    return false
  }
}

export { COOKIE_NAME }
