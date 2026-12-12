import { useEffect, useState } from 'react'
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
      <Plugins />
    </main>
  )
}
