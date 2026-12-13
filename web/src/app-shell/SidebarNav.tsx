import {
  LayoutDashboard,
  FolderKanban,
  Kanban,
  FolderOpen,
  FileText,
  Sparkles,
  SlidersHorizontal,
  Settings, Wrench, Library } from 'lucide-react'
import { NavItem } from '@/components/ui'
import { useI18n } from '@/lib/i18n'

interface SidebarNavProps {
  layoutId?: string
  ariaLabel?: string
  onNavigate?: () => void
}

export function SidebarNav({
  layoutId = 'sidebar-nav-pill',
  ariaLabel,
  onNavigate,
}: SidebarNavProps) {
  const { t } = useI18n()

  return (
    <nav aria-label={ariaLabel ?? t('mainNavigation')} className="flex flex-col gap-5">
      <div className="space-y-1">
        <p className="eyebrow px-3 pb-1">{t('navStudio')}</p>
        <NavItem
          to="/app"
          end
          label={t('navDashboard')}
          icon={<LayoutDashboard className="w-4 h-4" />}
          layoutId={layoutId}
          onNavigate={onNavigate}
        />
        <NavItem
          to="/app/projects"
          label={t('navProjects')}
          icon={<FolderKanban className="w-4 h-4" />}
          layoutId={layoutId}
          onNavigate={onNavigate}
        />
      </div>

      <div className="space-y-1">
        <p className="eyebrow px-3 pb-1">{t('navCreate')}</p>
        <NavItem
          to="/app/suite"
          label={t('navCreativeSuite')}
          icon={<Sparkles className="w-4 h-4" />}
          layoutId={layoutId}
          onNavigate={onNavigate}
        />
        <NavItem
          to="/app/tools"
          label={t('navTools')}
          icon={<Wrench className="w-4 h-4" />}
          layoutId={layoutId}
          onNavigate={onNavigate}
        />
        <NavItem
          to="/app/archive"
          label={t('navArchive')}
          icon={<Library className="w-4 h-4" />}
          layoutId={layoutId}
          onNavigate={onNavigate}
        />
      </div>

      <div className="space-y-1">
        <p className="eyebrow px-3 pb-1">{t('navProduction')}</p>
        <NavItem
          to="/app/production"
          label={t('navProduction')}
          icon={<Kanban className="w-4 h-4" />}
          layoutId={layoutId}
          onNavigate={onNavigate}
        />
        <NavItem
          to="/app/media"
          label={t('navMedia')}
          icon={<FolderOpen className="w-4 h-4" />}
          layoutId={layoutId}
          onNavigate={onNavigate}
        />
        <NavItem
          to="/app/scripts"
          label={t('navScripts')}
          icon={<FileText className="w-4 h-4" />}
          layoutId={layoutId}
          onNavigate={onNavigate}
        />
        <NavItem
          to="/app/timeline"
          label={t('navTimeline')}
          icon={<SlidersHorizontal className="w-4 h-4" />}
          layoutId={layoutId}
          onNavigate={onNavigate}
        />
      </div>

      <div className="space-y-1 pt-2 border-t border-line">
        <NavItem
          to="/app/settings"
          label={t('navSettings')}
          icon={<Settings className="w-4 h-4" />}
          layoutId={layoutId}
          onNavigate={onNavigate}
        />
      </div>
    </nav>
  )
}
