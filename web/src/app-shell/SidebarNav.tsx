import {
  LayoutDashboard,
  FolderKanban,
  Kanban,
  FolderOpen,
  FileText,
  Sparkles,
  SlidersHorizontal,
  Settings,
} from 'lucide-react'
import { NavItem } from '@/components/ui'

interface SidebarNavProps {
  layoutId?: string
  ariaLabel?: string
  onNavigate?: () => void
}

export function SidebarNav({
  layoutId = 'sidebar-nav-pill',
  ariaLabel = 'Main navigation',
  onNavigate,
}: SidebarNavProps) {
  return (
    <nav aria-label={ariaLabel} className="flex flex-col gap-5">
      <div className="space-y-1">
        <p className="eyebrow px-3 pb-1">Studio</p>
        <NavItem
          to="/app"
          end
          label="Dashboard"
          icon={<LayoutDashboard className="w-4 h-4" />}
          layoutId={layoutId}
          onNavigate={onNavigate}
        />
        <NavItem
          to="/app/projects"
          label="Projects"
          icon={<FolderKanban className="w-4 h-4" />}
          layoutId={layoutId}
          onNavigate={onNavigate}
        />
      </div>

      <div className="space-y-1">
        <p className="eyebrow px-3 pb-1">Create</p>
        <NavItem
          to="/app/suite"
          label="Creative suite"
          icon={<Sparkles className="w-4 h-4" />}
          layoutId={layoutId}
          onNavigate={onNavigate}
        />
      </div>

      <div className="space-y-1">
        <p className="eyebrow px-3 pb-1">Production</p>
        <NavItem
          to="/app/production"
          label="Production"
          icon={<Kanban className="w-4 h-4" />}
          layoutId={layoutId}
          onNavigate={onNavigate}
        />
        <NavItem
          to="/app/media"
          label="Media Library"
          icon={<FolderOpen className="w-4 h-4" />}
          layoutId={layoutId}
          onNavigate={onNavigate}
        />
        <NavItem
          to="/app/scripts"
          label="Scripts"
          icon={<FileText className="w-4 h-4" />}
          layoutId={layoutId}
          onNavigate={onNavigate}
        />
        <NavItem
          to="/app/timeline"
          label="Timeline"
          icon={<SlidersHorizontal className="w-4 h-4" />}
          layoutId={layoutId}
          onNavigate={onNavigate}
        />
      </div>

      <div className="space-y-1 pt-2 border-t border-line">
        <NavItem
          to="/app/settings"
          label="Settings"
          icon={<Settings className="w-4 h-4" />}
          layoutId={layoutId}
          onNavigate={onNavigate}
        />
      </div>
    </nav>
  )
}
