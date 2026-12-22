import { useState } from 'react'
import type { FormEvent } from 'react'
import { ApiError, login, register } from '../api/api'

const field = 'mt-1.5 w-full rounded-2xl border border-line bg-cream px-4 py-3 text-[15px] outline-none focus:border-ink'

/** Prijava i registracija */
export function AuthPage({ onSignedIn }: { onSignedIn: () => void }) {
  const [isNew, setIsNew] = useState(false)
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [sending, setSending] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setSending(true)
    setError(null)
    try {
      if (isNew) await register(username.trim(), email.trim(), password)
      else await login(username, password)
      onSignedIn()
    } catch (e) {
      const known = e instanceof ApiError && [401, 409].includes(e.status)
      const invalid = e instanceof ApiError && e.status === 422
      setError(known ? e.message : invalid ? 'Provjeri unesene podatke.' : 'Server ne odgovara. Provjeri da li backend radi.')
      setSending(false)
    }
  }

  return (
    <main className="grid min-h-screen place-items-center p-6">
      <div className="w-full max-w-105">
        <div className="mb-7 flex items-center justify-center gap-2.5 font-display text-4xl font-bold">
          <span className="relative size-10 rounded-full bg-ink after:absolute after:inset-3.5 after:rounded-full after:bg-coral" />
          vinyl
        </div>

        <form onSubmit={submit} className="rounded-[28px] border border-line bg-paper p-7">
          <h1 className="mb-5 font-display text-2xl font-bold">{isNew ? 'Napravi nalog' : 'Prijavi se'}</h1>

          <label className="mb-4 block text-sm font-semibold">
            {isNew ? 'Korisničko ime' : 'Korisničko ime ili email'}
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className={field}
              autoComplete="username"
              autoCapitalize="none"
              required
              autoFocus
              {...(isNew && { pattern: '[A-Za-z0-9_]{3,30}', title: '3 do 30 znakova: slova bez kvačica, brojevi i _' })}
            />
            {isNew && <span className="mt-1.5 block text-xs font-normal text-muted">3–30 znakova: slova bez kvačica, brojevi i _. Ne može se kasnije promijeniti.</span>}
          </label>

          {isNew && (
            <label className="mb-4 block text-sm font-semibold">
              Email
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={field} autoComplete="email" maxLength={255} required />
            </label>
          )}

          <label className="mb-5 block text-sm font-semibold">
            Lozinka
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={field}
              autoComplete={isNew ? 'new-password' : 'current-password'}
              required
              {...(isNew && { minLength: 8, maxLength: 72 })}
            />
            {isNew && <span className="mt-1.5 block text-xs font-normal text-muted">Najmanje 8 znakova.</span>}
          </label>

          {error && <p role="alert" className="mb-4 text-sm font-medium text-coral">{error}</p>}

          <button type="submit" disabled={sending} className="w-full cursor-pointer rounded-full bg-coral py-3.5 font-semibold text-white disabled:cursor-default disabled:opacity-50">
            {isNew ? 'Registruj se' : 'Prijavi se'}
          </button>
        </form>

        <p className="mt-5 text-center text-sm text-muted">
          {isNew ? 'Već imaš nalog?' : 'Nemaš nalog?'}{' '}
          <button
            type="button"
            onClick={() => {
              setIsNew(!isNew)
              setError(null)
            }}
            className="cursor-pointer font-semibold text-ink underline"
          >
            {isNew ? 'Prijavi se' : 'Registruj se'}
          </button>
        </p>
      </div>
    </main>
  )
}
