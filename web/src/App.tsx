import { useCallback, useEffect, useState } from 'react'
import { ENGINE_BASE_URL } from './lib/api'
import { LANGS, setLang, useI18n, type Lang } from './lib/i18n'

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

type Kit = { id: string; name: string; palette: string[] }
// Scheme ids are shown as the engine names them; translate them when the real UI lands.
const SCHEMES = ['monochrome', 'analogous', 'complementary', 'triadic', 'split']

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
    {colours.map((c) => (
      <span key={c} title={c} style={{ background: c }} className="inline-block size-6 border border-white/60" />
    ))}
  </span>
)

function Kits() {
  const { t } = useI18n()
  const [kits, setKits] = useState<Kit[] | null>(null)
  const [base, setBase] = useState('#e07a1f')
  const [scheme, setScheme] = useState(SCHEMES[0])
  const [palette, setPalette] = useState<string[]>([])
  const [name, setName] = useState('')
  const [failed, setFailed] = useState(false)
  const reload = useCallback(
    () => engine<{ kits: Kit[] }>('/v1/kits').then((j) => setKits(j.kits)).catch(() => setFailed(true)),
    [],
  )
  useEffect(() => { void reload() }, [reload])
  useEffect(() => {
    engine<{ palette: string[] }>('/v1/kits/combine', { method: 'POST', body: JSON.stringify({ base, scheme }) })
      .then((j) => setPalette(j.palette))
      .catch(() => setFailed(true))
  }, [base, scheme])
  const save = () =>
    engine('/v1/kits', { method: 'POST', body: JSON.stringify({ name, palette }) })
      .then(() => { setName(''); return reload() })
      .catch(() => setFailed(true))
  const del = (id: string) =>
    engine(`/v1/kits/${id}`, { method: 'DELETE' }).then(reload).catch(() => setFailed(true))
  return (
    <section className="mt-6 text-white">
      <h2 className="text-[#FFAD00]">{t('kits')}</h2>
      {failed && <p>{t('pluginsError')}</p>}
      {kits?.length === 0 && <p>{t('noKits')}</p>}
      <ul>
        {kits?.map((k) => (
          <li key={k.id} className="flex items-center gap-2">
            <strong>{k.name}</strong> <Swatches colours={k.palette} />
            <button onClick={() => void del(k.id)} className="underline">{t('remove')}</button>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label>{t('baseColour')} <input type="color" value={base} onChange={(e) => setBase(e.target.value)} /></label>
        <label>
          {t('scheme')}{' '}
          <select value={scheme} onChange={(e) => setScheme(e.target.value)} className="text-black">
            {SCHEMES.map((s) => <option key={s}>{s}</option>)}
          </select>
        </label>
        <Swatches colours={palette} />
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t('kitName')} maxLength={40} className="px-1 text-black" />
        <button onClick={() => void save()} disabled={!name.trim() || palette.length < 2} className="underline disabled:opacity-50">
          {t('save')}
        </button>
      </div>
    </section>
  )
}

export default function App() {
  const { lang, t } = useI18n()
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
      <Kits />
      <Plugins />
    </main>
  )
}
