import { LayoutDashboard, FolderKanban, Settings } from 'lucide-react'
import { NavItem } from '@/components/ui'

export function SidebarNav() {
  return (
    <nav aria-label="Main navigation" className="flex flex-col gap-1">
      <NavItem
        to="/"
        label="Dashboard"
        icon={<LayoutDashboard className="w-5 h-5" />}
      />
      <NavItem
        to="/projects"
        label="Projects"
        icon={<FolderKanban className="w-5 h-5" />}
      />
      <NavItem
        to="/settings"
        label="Settings"
        icon={<Settings className="w-5 h-5" />}
      />
    </nav>
  )
}
