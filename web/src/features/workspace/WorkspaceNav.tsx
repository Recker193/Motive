import { NavLink } from 'react-router-dom'
import { motion } from 'motion/react'
import {
  Box,
  Compass,
  FolderOpen,
  FileText,
  Kanban,
  PenTool,
  SlidersHorizontal,
  Users,
} from 'lucide-react'
import { cn } from '@/lib/cn'
import { MOTION_SPRING_SNAPPY, useMotionEnabled } from '@/lib/motion'

interface WorkspaceNavProps {
  projectId: string
}

const WORKSPACE_TABS = [
  { to: '', end: true, label: 'Overview', icon: Compass },
  { to: '2d', end: false, label: '2D', icon: PenTool },
  { to: '3d', end: false, label: '3D', icon: Box },
  { to: 'media', end: false, label: 'Media', icon: FolderOpen },
  { to: 'scripts', end: false, label: 'Scripts', icon: FileText },
  { to: 'workflow', end: false, label: 'Workflow', icon: Kanban },
  { to: 'timeline', end: false, label: 'Timeline', icon: SlidersHorizontal },
  { to: 'collaborate', end: false, label: 'Collaborate', icon: Users },
] as const

export function WorkspaceNav({ projectId }: WorkspaceNavProps) {
  const motionEnabled = useMotionEnabled()

  return (
    <nav
      aria-label="Workspace sections"
      className="scrollbar-none flex items-center gap-1 overflow-x-auto pb-1 border-b border-line"
    >
      {WORKSPACE_TABS.map((tab) => {
        const Icon = tab.icon
        const target = tab.to ? `/app/projects/${projectId}/${tab.to}` : `/app/projects/${projectId}`
        return (
          <NavLink
            key={tab.label}
            to={target}
            end={tab.end}
            className={({ isActive }) =>
              cn(
                'relative inline-flex items-center gap-2 whitespace-nowrap rounded-lg px-3.5 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-ink/70',
                isActive
                  ? 'text-ink-strong'
                  : 'text-ink-muted hover:text-ink-strong hover:bg-sunken/70',
              )
            }
          >
            {({ isActive }) => (
              <>
                {isActive && (
                  <motion.span
                    layoutId="workspace-tab-indicator"
                    transition={motionEnabled ? MOTION_SPRING_SNAPPY : { duration: 0 }}
                    className="absolute inset-x-1 -bottom-[5px] h-0.5 rounded-full bg-accent"
                    aria-hidden="true"
                  />
                )}
                <Icon className="size-4 shrink-0" aria-hidden="true" />
                <span>{tab.label}</span>
              </>
            )}
          </NavLink>
        )
      })}
    </nav>
  )
}
