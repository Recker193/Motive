import { Link } from 'react-router-dom'
import { BrandMark } from './BrandMark'
import { SidebarNav } from './SidebarNav'
import { LanguageSelect } from '@/components/LanguageSelect'
import { useI18n } from '@/lib/i18n'

export function Sidebar() {
  const { t } = useI18n()

  return (
    <aside className="hidden lg:flex lg:sticky lg:top-0 lg:h-screen shrink-0 flex-col w-64 bg-panel/85 backdrop-blur-sm border-r border-line">
      <div className="px-6 py-5 border-b border-line">
        <Link to="/app" className="inline-flex rounded-lg">
          <BrandMark className="text-xl" />
        </Link>
        <p className="eyebrow mt-2">{t('workspace')}</p>
      </div>
      <div className="flex-1 p-4 overflow-y-auto">
        <SidebarNav layoutId="desktop-sidebar-pill" />
      </div>
      <div className="p-4 border-t border-line space-y-2.5">
        <LanguageSelect />
        <div className="rounded-xl border border-line bg-card/70 px-3.5 py-2.5 shadow-soft">
          <div className="flex items-center gap-2">
            <span className="size-2 rounded-full bg-success" aria-hidden="true" />
            <span className="text-xs font-semibold text-ink-strong">{t('localStudio')}</span>
          </div>
          <p className="mt-0.5 font-mono text-[0.6875rem] text-ink-muted">{t('saved')}</p>
        </div>
        <Link
          to="/"
          className="block px-2 text-xs text-ink-muted hover:text-accent-ink transition-colors"
        >
          ← {t('overview')}
        </Link>
      </div>
    </aside>
  )
}
