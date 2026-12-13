import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { apiJson, createProject, getAuthToken, login, type Project } from '../lib/api'

type Session = {
  projectId: number | null
  view: string
  setView: (v: string) => void
  /** Bumps whenever files or tasks change, so lists reload. */
  version: number
  refresh: () => void
  signIn: (user: string, pass: string) => Promise<void>
}
const Ctx = createContext<Session | null>(null)

/** The user's first project, created when they have none. */
async function findProject(): Promise<number> {
  const { items } = await apiJson<{ items: Project[] }>('/projects')
  return items[0]?.id ?? (await createProject({ title: 'My project', description: '' })).id
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [projectId, setProjectId] = useState<number | null>(null)
  const [view, setView] = useState('kits')
  const [version, setVersion] = useState(0)
  const refresh = useCallback(() => setVersion((v) => v + 1), [])
  const signIn = useCallback(async (user: string, pass: string) => {
    await login(user, pass)
    setProjectId(await findProject())
  }, [])
  // Already signed in elsewhere in the app (same token): reuse that session instead of asking again.
  useEffect(() => {
    if (getAuthToken()) findProject().then(setProjectId, () => undefined) // expired token: sign-in box stays
  }, [])
  const value = useMemo(() => ({ projectId, view, setView, version, refresh, signIn }), [projectId, view, version, refresh, signIn])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useSession() {
  const s = useContext(Ctx)
  if (!s) throw new Error('useSession outside SessionProvider')
  return s
}
