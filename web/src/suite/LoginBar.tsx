import { useState } from 'react'
import { useI18n } from '../lib/toolsI18n'
import { useSession } from './session'

export function LoginBar() {
  const { t } = useI18n()
  const { signIn } = useSession()
  const [user, setUser] = useState('')
  const [pass, setPass] = useState('')
  const [error, setError] = useState('')
  return (
    <form
      className="mt-4 flex flex-wrap items-center gap-2 text-white"
      onSubmit={(e) => { e.preventDefault(); signIn(user, pass).catch((x: Error) => setError(x.message)) }}
    >
      <span>{t('signInFirst')}</span>
      <input value={user} onChange={(e) => setUser(e.target.value)} placeholder={t('username')} autoComplete="username" className="px-1 text-black" />
      <input type="password" value={pass} onChange={(e) => setPass(e.target.value)} placeholder={t('password')} autoComplete="current-password" className="px-1 text-black" />
      <button className="underline" disabled={!user || !pass}>{t('signIn')}</button>
      {error && <span role="alert">{error}</span>}
    </form>
  )
}
