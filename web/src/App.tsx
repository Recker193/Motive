import { LANGS, setLang, useI18n, type Lang } from './lib/i18n'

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
    </main>
  )
}
