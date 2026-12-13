import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { BrandMark } from '@/app-shell/BrandMark'
import { Button, Card, Field, Input } from '@/components/ui'
import { login, register } from '@/lib/api'
import { usePageTitle } from '@/lib/usePageTitle'

const DOCS = 'https://github.com/Recker193/Motive/blob/main/docs'

/** One page for both: /signup creates an account, /login signs in. Either way the user lands in the app. */
export function AuthPage({ mode }: { mode: 'signup' | 'login' }) {
  const signup = mode === 'signup'
  usePageTitle(signup ? 'Sign up' : 'Log in')
  const navigate = useNavigate()
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      if (signup) await register({ username, email, password, display_name: displayName || undefined })
      await login(username, password)
      navigate('/app')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md space-y-6">
        <Link to="/" className="inline-flex" aria-label="Motive home">
          <BrandMark />
        </Link>
        <Card tone="card" className="p-6">
          <h1 className="font-display text-2xl text-ink-strong mb-1">{signup ? 'Create your account' : 'Welcome back'}</h1>
          <p className="text-sm text-ink-muted mb-5">
            {signup ? 'Save projects, files and tasks, and unlock the Pro tools archive.' : 'Log in with your username or email.'}
          </p>
          <form onSubmit={submit} className="space-y-4">
            <Field id="auth-username" label={signup ? 'Username' : 'Username or email'} hint={signup ? '3–30 letters, numbers or _' : undefined}>
              {({ describedBy }) => (
                <Input id="auth-username" value={username} onChange={(e) => setUsername(e.target.value)} required
                  autoComplete="username" aria-describedby={describedBy} />
              )}
            </Field>
            {signup && (
              <>
                <Field id="auth-email" label="Email">
                  {({ describedBy }) => (
                    <Input id="auth-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required
                      autoComplete="email" aria-describedby={describedBy} />
                  )}
                </Field>
                <Field id="auth-name" label="Display name" optional>
                  {({ describedBy }) => (
                    <Input id="auth-name" value={displayName} onChange={(e) => setDisplayName(e.target.value)}
                      autoComplete="name" aria-describedby={describedBy} />
                  )}
                </Field>
              </>
            )}
            <Field id="auth-password" label="Password" hint={signup ? 'At least 8 characters' : undefined}>
              {({ describedBy }) => (
                <Input id="auth-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)}
                  required minLength={signup ? 8 : 1} autoComplete={signup ? 'new-password' : 'current-password'}
                  aria-describedby={describedBy} />
              )}
            </Field>
            {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
            <Button type="submit" variant="primary" disabled={busy} className="w-full">
              {busy ? 'Please wait…' : signup ? 'Sign up' : 'Log in'}
            </Button>
          </form>
          {signup && (
            <p className="text-xs text-ink-muted mt-4">
              By signing up you agree to the{' '}
              <a className="underline" href={`${DOCS}/TERMS.md`} target="_blank" rel="noreferrer">Terms</a> and have read the{' '}
              <a className="underline" href={`${DOCS}/PRIVACY.md`} target="_blank" rel="noreferrer">Privacy Policy</a>.
            </p>
          )}
        </Card>
        <p className="text-sm text-ink-muted text-center">
          {signup ? 'Already have an account? ' : 'New here? '}
          <Link className="underline text-ink-strong" to={signup ? '/login' : '/signup'}>
            {signup ? 'Log in' : 'Sign up'}
          </Link>
        </p>
      </div>
    </main>
  )
}
