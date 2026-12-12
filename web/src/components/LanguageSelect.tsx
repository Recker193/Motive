import { Select } from '@/components/ui'
import { LANGS, setLang, useI18n, type Lang } from '@/lib/i18n'

/** One language picker, shared by Settings and the sidebar footer. */
export function LanguageSelect({ className }: { className?: string }) {
  const { lang, t } = useI18n()
  return (
    <Select
      aria-label={t('language')}
      value={lang}
      onChange={(event) => setLang(event.target.value as Lang)}
      className={className}
    >
      {Object.entries(LANGS).map(([code, name]) => (
        <option key={code} value={code}>
          {name}
        </option>
      ))}
    </Select>
  )
}
