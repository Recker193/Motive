import { useCallback, useEffect, useState } from 'react'
import { ENGINE_BASE_URL } from './lib/api'
import { LANGS, setLang, useI18n, type Lang } from './lib/i18n'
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
    <section className="mt-6 text-white">
      <h2 className="text-[#FFAD00]">{t('plugins')}</h2>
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

type Kit = { id: string; name: string; palette: string[]; builtin?: boolean; style?: { layouts: string[] } | null }
// Scheme ids are shown as the engine names them; translate them when the real UI lands.
const SCHEMES = ['monochrome', 'analogous', 'complementary', 'triadic', 'split']
const QUICK = [
  '#e63946', '#f46036', '#ffb400', '#a7c957', '#2f6b4f', '#00e5ff', '#1d4ed8', '#7b2fff',
  '#ff3cac', '#8b5a2b', '#f3e6d3', '#ffffff', '#9a9a9a', '#3a3a3a', '#111111', '#0b0d1a',
]
const HEX = /^#[0-9a-f]{6}$/i

async function engine<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(`${ENGINE_BASE_URL}${path}`, {
    ...init,
    headers: init?.body ? { 'Content-Type': 'application/json' } : undefined,
  })
  if (!r.ok) throw new Error(String(r.status))
  return r.json()
}

const Swatches = ({ colours }: { colours: string[] }) => (
  <span className="inline-flex">
    {colours.map((c, i) => (
      <span key={i} title={c} style={{ background: c }} className="inline-block size-6 border border-white/60" />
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
          className={`size-6 border ${c === value.toLowerCase() ? 'border-2 border-white' : 'border-white/40'}`}
        />
      ))}
      <input type="color" aria-label={t('pickColour')} value={value} onChange={(e) => onChange(e.target.value)} />
      <input
        key={value} // remount when the colour changes elsewhere; typing a full hex remounts once
        defaultValue={value}
        maxLength={7}
        aria-label="hex"
        onChange={(e) => HEX.test(e.target.value) && onChange(e.target.value.toLowerCase())}
        className="w-24 px-1 text-black"
      />
    </div>
  )
}

function Kits() {
  const { t } = useI18n()
  const [kits, setKits] = useState<Kit[] | null>(null)
  const [palette, setPalette] = useState<string[]>([])
  const [selected, setSelected] = useState(0)
  const [scheme, setScheme] = useState(SCHEMES[0])
  const [name, setName] = useState('')
  const [failed, setFailed] = useState(false)
  const fail = () => setFailed(true)
  const reload = useCallback(
    () => engine<{ kits: Kit[] }>('/v1/kits').then((j) => setKits(j.kits)).catch(fail),
    [],
  )
  useEffect(() => { void reload() }, [reload])
  const generate = (base: string, s: string) =>
    engine<{ palette: string[] }>('/v1/kits/combine', { method: 'POST', body: JSON.stringify({ base, scheme: s }) })
      .then((j) => { setPalette(j.palette); setSelected(0) })
      .catch(fail)
  // First palette on mount only; `generate` just calls setters.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void generate('#e07a1f', SCHEMES[0]) }, [])
  const colour = palette[selected] ?? '#000000'
  const edit = (c: string) => setPalette(palette.map((p, i) => (i === selected ? c : p)))
  const save = () =>
    engine('/v1/kits', { method: 'POST', body: JSON.stringify({ name, palette }) })
      .then(() => { setName(''); return reload() })
      .catch(fail)
  const del = (id: string) => engine(`/v1/kits/${id}`, { method: 'DELETE' }).then(reload).catch(fail)
  return (
    <section className="mt-6 text-white">
      <h2 className="text-[#FFAD00]">{t('kits')}</h2>
      {failed && <p>{t('pluginsError')}</p>}
      <ul>
        {kits?.map((k) => (
          <li key={k.id} className="flex flex-wrap items-center gap-2">
            <strong>{k.name}</strong> <Swatches colours={k.palette} />
            {k.builtin && <em>{t('template')}{k.style?.layouts.length ? ` · ${k.style.layouts.length} ${t('layouts')}` : ''}</em>}
            <button onClick={() => { setPalette(k.palette); setSelected(0) }} className="underline">{t('editCopy')}</button>
            {!k.builtin && <button onClick={() => void del(k.id)} className="underline">{t('remove')}</button>}
          </li>
        ))}
      </ul>
      {kits && !kits.some((k) => !k.builtin) && <p>{t('noKits')}</p>}
      <div className="mt-3 flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex">
            {palette.map((c, i) => (
              <button
                key={i}
                type="button"
                title={c}
                aria-label={c}
                onClick={() => setSelected(i)}
                style={{ background: c }}
                className={`size-8 border ${i === selected ? 'border-2 border-white' : 'border-white/40'}`}
              />
            ))}
          </span>
          <button disabled={palette.length >= 6} onClick={() => { setPalette([...palette, colour]); setSelected(palette.length) }} className="underline disabled:opacity-50">{t('addColour')}</button>
          <button disabled={palette.length <= 2} onClick={() => { setPalette(palette.filter((_, i) => i !== selected)); setSelected(0) }} className="underline disabled:opacity-50">{t('removeColour')}</button>
          <label>
            {t('scheme')}{' '}
            <select
              value={scheme}
              onChange={(e) => { setScheme(e.target.value); void generate(colour, e.target.value) }}
              className="text-black"
            >
              {SCHEMES.map((s) => <option key={s}>{s}</option>)}
            </select>
          </label>
        </div>
        <ColourChooser value={colour} onChange={edit} />
        <div className="flex gap-2">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t('kitName')} maxLength={40} className="px-1 text-black" />
          <button onClick={() => void save()} disabled={!name.trim() || palette.length < 2} className="underline disabled:opacity-50">{t('save')}</button>
        </div>
      </div>
    </section>
  )
}

const TABS = [
  ['files', 'tabFiles'], ['tasks', 'tabTasks'], ['kits', 'tabKits'], ['integrations', 'tabIntegrations'],
] as const

function Shell() {
  const { lang, t } = useI18n()
  const { projectId, view, setView } = useSession()
  return (
    <main className="min-h-screen bg-[#8B5A2B] p-8">
      <h1 className="text-[#FFAD00]">Motive</h1>
      <p className="text-white">{t('tagline')}</p>
      <label className="mt-4 block text-white">
        {t('language')}{' '}
        <select value={lang} onChange={(e) => setLang(e.target.value as Lang)} className="text-black">
          {Object.entries(LANGS).map(([k, name]) => (
            <option key={k} value={k}>{name}</option>
          ))}
        </select>
      </label>
      {projectId === null && <LoginBar />}
      <nav className="mt-4 flex gap-3 text-white" aria-label="windows">
        {TABS.map(([id, key]) => (
          <button key={id} onClick={() => setView(id)} aria-current={view === id} className={view === id ? 'font-bold underline' : ''}>{t(key)}</button>
        ))}
      </nav>
      {view === 'files' && <Files />}
      {view === 'tasks' && <Tasks />}
      {view === 'kits' && <Kits />}
      {view === 'integrations' && <Plugins />}
      <QuickDrop />
      <Reminders />
      <ChatDock />
    </main>
  )
}

export default function App() {
  return (
    <SessionProvider>
      <Shell />
    </SessionProvider>
  )
}
