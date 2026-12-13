import { useCallback, useEffect, useState } from 'react'
import { ENGINE_BASE_URL } from './lib/api'
import { useI18n } from './lib/toolsI18n'
import { ChatDock } from './suite/ChatDock'
import { Files } from './suite/Files'
import { LoginBar } from './suite/LoginBar'
import { QuickDrop } from './suite/QuickDrop'
import { SessionProvider, useSession } from './suite/session'
import { Reminders, Tasks } from './suite/Tasks'

type Plugin = { id: string; name: string; description: string }

function Plugins() {
  const { t } = useI18n()
  const [plugins, setPlugins] = useState<Plugin[] | 'error' | null>(null)
  useEffect(() => {
    fetch(`${ENGINE_BASE_URL}/v1/plugins`)
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((j: { plugins: Plugin[] }) => setPlugins(j.plugins))
      .catch(() => setPlugins('error'))
  }, [])
  return (
    <section className="mt-6 text-ink">
      <h2 className="font-display text-lg font-semibold text-ink-strong">{t('plugins')}</h2>
      {plugins === 'error' && <p>{t('pluginsError')}</p>}
      {Array.isArray(plugins) && plugins.length === 0 && <p>{t('noPlugins')}</p>}
      {Array.isArray(plugins) && (
        <ul>
          {plugins.map((p) => (
            <li key={p.id}>
              <strong>{p.name}</strong> {p.description}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

type Kit = {
  id: string; name: string; palette: string[]; roles?: string[]; builtin?: boolean
  accent?: string | null; subaccent?: string | null; background?: string | null; ink?: string | null; mood?: string[]
  style?: { layouts: string[] } | null
}
type Target = number | 'accent' | 'subaccent' | 'background' | 'ink'
type Draft = { palette: string[]; roles: string[]; accent: string; subaccent: string; background: string; ink: string; mood: string }
// Scheme ids are shown as the engine names them; translate them when the real UI lands.
const SCHEMES = ['monochrome', 'analogous', 'complementary', 'triadic', 'split']
const ROLES = ['main', 'secondary', 'tertiary'] as const
const EXTRAS = ['accent', 'subaccent', 'background', 'ink'] as const
const QUICK = [
  '#e63946', '#f46036', '#ffb400', '#a7c957', '#2f6b4f', '#00e5ff', '#1d4ed8', '#7b2fff',
  '#ff3cac', '#8b5a2b', '#f3e6d3', '#ffffff', '#9a9a9a', '#3a3a3a', '#111111', '#0b0d1a',
]
const HEX = /^#[0-9a-f]{6}$/i
const EMPTY: Draft = { palette: [], roles: [], accent: '', subaccent: '', background: '', ink: '', mood: '' }

async function engine<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(`${ENGINE_BASE_URL}${path}`, {
    ...init,
    headers: init?.body ? { 'Content-Type': 'application/json' } : undefined,
  })
  if (!r.ok) {
    // The engine explains rule violations ("a kit needs 1-2 main, ..."): show that, not the status.
    const body = (await r.json().catch(() => null)) as { error?: { message?: string } } | null
    throw new Error(body?.error?.message ?? String(r.status))
  }
  return r.json()
}

const Swatches = ({ colours }: { colours: string[] }) => (
  <span className="inline-flex">
    {colours.map((c, i) => (
      <span key={i} title={c} style={{ background: c }} className="inline-block size-6 border border-line-strong" />
    ))}
  </span>
)

/** Quick swatches, the native picker and a hex box, all editing one colour. */
function ColourChooser({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  const { t } = useI18n()
  return (
    <div className="flex flex-wrap items-center gap-1" role="group" aria-label={t('pickColour')}>
      {QUICK.map((c) => (
        <button
          key={c}
          type="button"
          title={c}
          aria-label={c}
          onClick={() => onChange(c)}
          style={{ background: c }}
          className={`size-6 border ${c === value.toLowerCase() ? 'border-2 border-accent' : 'border-line-strong'}`}
        />
      ))}
      <input type="color" aria-label={t('pickColour')} value={HEX.test(value) ? value : '#000000'} onChange={(e) => onChange(e.target.value)} />
      <input
        key={value} // remount when the colour changes elsewhere; typing a full hex remounts once
        defaultValue={value}
        maxLength={7}
        aria-label="hex"
        onChange={(e) => HEX.test(e.target.value) && onChange(e.target.value.toLowerCase())}
        className="w-24 px-1 text-ink"
      />
    </div>
  )
}

function Kits() {
  const { t } = useI18n()
  const [kits, setKits] = useState<Kit[] | null>(null)
  const [d, setD] = useState<Draft>(EMPTY)
  const [target, setTarget] = useState<Target>(0)
  const [scheme, setScheme] = useState(SCHEMES[0])
  const [name, setName] = useState('')
  const [failed, setFailed] = useState(false)
  const [image, setImage] = useState('')
  const [problem, setProblem] = useState('')
  const fail = () => setFailed(true)
  const reload = useCallback(
    () => engine<{ kits: Kit[] }>('/v1/kits').then((j) => setKits(j.kits)).catch(fail),
    [],
  )
  useEffect(() => { void reload() }, [reload])
  const generate = (base: string, s: string) =>
    engine<{ palette: string[]; roles: string[] }>('/v1/kits/combine', { method: 'POST', body: JSON.stringify({ base, scheme: s }) })
      .then((j) => { setD((x) => ({ ...x, palette: j.palette, roles: j.roles })); setTarget(0) })
      .catch(fail)
  // First palette on mount only; `generate` just calls setters.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void generate('#e07a1f', SCHEMES[0]) }, [])

  // The payload the engine validates and previews; empty extras are left out.
  const payload = () => ({
    name: name.trim() || 'Untitled kit',
    palette: d.palette,
    roles: d.roles,
    ...Object.fromEntries(EXTRAS.filter((k) => d[k]).map((k) => [k, d[k]])),
    mood: d.mood.split(',').map((m) => m.trim()).filter(Boolean),
  })
  // Live preview: re-drawn by the engine (same renderer as posters) 300 ms after the last edit.
  useEffect(() => {
    if (d.palette.length === 0) return
    const id = setTimeout(() => {
      engine<{ image: string }>('/v1/kits/preview', { method: 'POST', body: JSON.stringify({ draft: payload() }) })
        .then((j) => { setImage(`data:image/png;base64,${j.image}`); setProblem('') })
        .catch((e: Error) => setProblem(e.message))
    }, 300)
    return () => clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d, name])

  const colour = typeof target === 'number' ? (d.palette[target] ?? '#000000') : (d[target] || '#000000')
  const edit = (c: string) =>
    setD((x) => typeof target === 'number'
      ? { ...x, palette: x.palette.map((p, i) => (i === target ? c : p)) }
      : { ...x, [target]: c })
  const load = (k: Kit) => {
    setD({
      palette: k.palette, roles: k.roles ?? [], accent: k.accent ?? '', subaccent: k.subaccent ?? '',
      background: k.background ?? '', ink: k.ink ?? '', mood: (k.mood ?? []).join(', '),
    })
    setTarget(0)
  }
  const counts = ROLES.map((r) => d.roles.filter((x) => x === r).length)
  const save = () =>
    engine('/v1/kits', { method: 'POST', body: JSON.stringify(payload()) })
      .then(() => { setName(''); return reload() })
      .catch((e: Error) => setProblem(e.message))
  const del = (id: string) => engine(`/v1/kits/${id}`, { method: 'DELETE' }).then(reload).catch(fail)
  return (
    <section className="mt-6 text-ink">
      <h2 className="font-display text-lg font-semibold text-ink-strong">{t('kits')}</h2>
      {failed && <p>{t('pluginsError')}</p>}
      <ul>
        {kits?.map((k) => (
          <li key={k.id} className="flex flex-wrap items-center gap-2">
            <strong>{k.name}</strong> <Swatches colours={k.palette} />
            {k.builtin && <em>{t('template')}{k.style?.layouts.length ? ` · ${k.style.layouts.length} ${t('layouts')}` : ''}</em>}
            <button onClick={() => load(k)} className="underline">{t('editCopy')}</button>
            {!k.builtin && <button onClick={() => void del(k.id)} className="underline">{t('remove')}</button>}
          </li>
        ))}
      </ul>
      {kits && !kits.some((k) => !k.builtin) && <p>{t('noKits')}</p>}
      <div className="mt-3 flex flex-wrap gap-6">
        <div className="flex min-w-80 flex-col gap-2">
          <p className="text-sm">{t('kitRule')}</p>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex">
              {d.palette.map((c, i) => (
                <button key={i} type="button" title={`${c} · ${d.roles[i] ?? ''}`} aria-label={c} onClick={() => setTarget(i)}
                  style={{ background: c }} className={`size-8 border ${i === target ? 'border-2 border-accent' : 'border-line-strong'}`} />
              ))}
            </span>
            <button disabled={d.palette.length >= 6} className="underline disabled:opacity-50"
              onClick={() => { setD({ ...d, palette: [...d.palette, colour], roles: [...d.roles, 'secondary'] }); setTarget(d.palette.length) }}>{t('addColour')}</button>
            <button disabled={d.palette.length <= 3 || typeof target !== 'number'} className="underline disabled:opacity-50"
              onClick={() => { setD({ ...d, palette: d.palette.filter((_, i) => i !== target), roles: d.roles.filter((_, i) => i !== target) }); setTarget(0) }}>{t('removeColour')}</button>
            <label>
              {t('scheme')}{' '}
              <select value={scheme} onChange={(e) => { setScheme(e.target.value); void generate(colour, e.target.value) }} className="text-ink">
                {SCHEMES.map((x) => <option key={x}>{x}</option>)}
              </select>
            </label>
          </div>
          {typeof target === 'number' && d.roles[target] !== undefined && (
            <label>
              {t('role')}{' '}
              <select value={d.roles[target]} className="text-ink" onChange={(e) => setD({ ...d, roles: d.roles.map((r, i) => (i === target ? e.target.value : r)) })}>
                {ROLES.map((r) => <option key={r} value={r}>{t(r)}</option>)}
              </select>{' '}
              <span className="text-sm">{ROLES.map((r, i) => `${t(r)} ${counts[i]}`).join(' · ')}</span>
            </label>
          )}
          <div className="flex flex-wrap gap-2">
            {EXTRAS.map((k) => (
              <button key={k} type="button" onClick={() => setTarget(k)}
                className={`flex items-center gap-1 border px-1 ${target === k ? 'border-2 border-accent' : 'border-line-strong'}`}>
                <span style={{ background: d[k] || 'transparent' }} className="inline-block size-4 border border-line-strong" />{t(k)}
              </button>
            ))}
          </div>
          <ColourChooser value={colour} onChange={edit} />
          <input value={d.mood} onChange={(e) => setD({ ...d, mood: e.target.value })} placeholder={t('mood')} className="px-1 text-ink" />
          <div className="flex gap-2">
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t('kitName')} maxLength={40} className="px-1 text-ink" />
            <button onClick={() => void save()} disabled={!name.trim() || !!problem} className="underline disabled:opacity-50">{t('save')}</button>
          </div>
        </div>
        <figure className="grow basis-96">
          <figcaption>{t('preview')}</figcaption>
          {problem && <p role="alert" className="text-danger">{problem}</p>}
          {image && <img src={image} alt={t('preview')} className={`w-full max-w-3xl ${problem ? 'opacity-40' : ''}`} />}
        </figure>
      </div>
    </section>
  )
}

type Preview = { id: number; app: string; name: string; width: number; height: number; at: number }

/** Pictures pushed by bridges in other apps (Krita, Inkscape, Resolve, ...); refreshed every 2 s. */
function Previews() {
  const { t } = useI18n()
  const [items, setItems] = useState<Preview[] | null>(null)
  useEffect(() => {
    const load = () => engine<{ previews: Preview[] }>('/v1/previews').then((j) => setItems(j.previews)).catch(() => setItems([]))
    void load()
    const id = setInterval(load, 2000)
    return () => clearInterval(id)
  }, [])
  const clear = () => engine('/v1/previews', { method: 'DELETE' }).then(() => setItems([])).catch(() => {})
  return (
    <section className="mt-6 text-ink">
      <h2 className="font-display text-lg font-semibold text-ink-strong">{t('tabPreviews')}</h2>
      {items?.length === 0 && <p>{t('previewsEmpty')}</p>}
      {!!items?.length && <button onClick={() => void clear()} className="underline">{t('previewsClear')}</button>}
      <ul className="mt-2 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {items?.map((p) => (
          <li key={p.id}>
            <img src={`${ENGINE_BASE_URL}/v1/previews/${p.id}/image`} alt={p.name} className="w-full bg-sunken" />
            <p className="text-sm">{p.name} · {t('previewsFrom')} {p.app} · {p.width}×{p.height}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}

const TABS = [
  ['files', 'tabFiles'], ['tasks', 'tabTasks'], ['kits', 'tabKits'], ['previews', 'tabPreviews'], ['integrations', 'tabIntegrations'],
] as const

function Shell() {
  const { t } = useI18n()
  const { projectId, view, setView } = useSession()
  // Lives inside the app shell (which has the language switch), so it is just a panel.
  return (
    <div className="rounded-2xl border border-line bg-card p-6 text-ink shadow-soft [&_input:not([type=color])]:rounded [&_input:not([type=color])]:border [&_input:not([type=color])]:border-line-strong [&_input:not([type=color])]:bg-panel [&_select]:border [&_select]:border-line-strong [&_select]:bg-panel [&_select]:px-2 [&_input]:placeholder:text-ink-muted [&_select]:rounded">
      {projectId === null && <LoginBar />}
      <nav className="mt-4 flex gap-3 text-ink" aria-label="windows">
        {TABS.map(([id, key]) => (
          <button key={id} onClick={() => setView(id)} aria-current={view === id} className={view === id ? 'font-bold underline' : ''}>{t(key)}</button>
        ))}
      </nav>
      {view === 'files' && <Files />}
      {view === 'tasks' && <Tasks />}
      {view === 'kits' && <Kits />}
      {view === 'previews' && <Previews />}
      {view === 'integrations' && <Plugins />}
      <QuickDrop />
      <Reminders />
      <ChatDock />
    </div>
  )
}

export default function App() {
  return (
    <SessionProvider>
      <Shell />
    </SessionProvider>
  )
}
