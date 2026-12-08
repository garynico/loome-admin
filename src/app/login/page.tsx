'use client'

import { useState } from 'react'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import BranchTag from '@/components/BranchTag'

export default function LoginPage() {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const router = useRouter()

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError('')

    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    })

    if (res.ok) {
      router.push('/calendar')
    } else {
      const body = await res.json().catch(() => ({}))
      setError(res.status === 503 && body.error ? body.error : 'Username atau password salah')
      setLoading(false)
    }
  }

  const input =
    'w-full h-12 px-4 rounded-2xl bg-zinc-100 text-[15px] text-zinc-900 placeholder:text-zinc-400 border border-transparent focus:outline-none focus:bg-white focus:border-accent-line focus:ring-4 focus:ring-accent transition-colors'

  return (
    <div className="min-h-[100dvh] bg-white md:bg-zinc-50 flex flex-col items-center justify-center px-6">
      <div className="w-full max-w-sm md:max-w-md md:bg-white md:border md:border-zinc-200/70 md:rounded-[28px] md:p-10">
        <Image
          src="/brand/logo-black.png"
          alt="Loome Laser Hair Removal"
          width={900}
          height={292}
          className="h-12 w-auto"
          priority
        />
        <BranchTag className="mt-3 mb-9" />

        <h1 className="text-[28px] font-extrabold tracking-tight leading-none text-zinc-900">
          Selamat datang
        </h1>
        <p className="text-[14px] text-zinc-500 mt-2 mb-8">
          Masuk ke Admin Panel Loome
        </p>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label htmlFor="username" className="block text-[13px] font-semibold text-zinc-700 mb-1.5">
              Username
            </label>
            <input
              id="username"
              type="text"
              value={username}
              onChange={e => setUsername(e.target.value)}
              className={input}
              placeholder="Username"
              autoComplete="username"
              required
            />
          </div>

          <div>
            <label htmlFor="password" className="block text-[13px] font-semibold text-zinc-700 mb-1.5">
              Password
            </label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              className={input}
              placeholder="Password"
              autoComplete="current-password"
              required
            />
          </div>

          {error && (
            <p className="text-[13px] font-medium text-red-600 bg-red-50 rounded-xl px-3 py-2">{error}</p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full h-12 !mt-6 rounded-2xl bg-zinc-900 text-white font-semibold text-[15px] disabled:opacity-60 active:opacity-80 md:hover:bg-zinc-800 transition-colors"
          >
            {loading ? 'Masuk...' : 'Masuk'}
          </button>
        </form>
      </div>
    </div>
  )
}
