import type { ReactNode } from 'react'
import { NavLink } from 'react-router-dom'
import { cn } from '@/lib/cn'

interface NavItemProps {
  to: string
  label: string
  icon: ReactNode
  end?: boolean
  badge?: string
  onNavigate?: () => void
}

/** Primary navigation link shared by the desktop sidebar and mobile drawer. */
export function NavItem({
  to,
  label,
  icon,
  end = false,
  badge,
  onNavigate,
}: NavItemProps) {
  return (
    <NavLink
      to={to}
      end={end}
      onClick={onNavigate}
      className={({ isActive }) =>
        cn(
          'group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition duration-200',
          isActive
            ? 'bg-accent text-accent-contrast shadow-soft'
            : 'text-ink-muted hover:bg-panel hover:text-ink-strong',
        )
      }
    >
      {({ isActive }) => (
        <>
          <span
            aria-hidden="true"
            className={cn(
              'grid size-8 shrink-0 place-items-center rounded-lg transition',
              isActive
                ? 'bg-accent-contrast/10'
                : 'bg-panel text-ink-muted group-hover:text-ink-strong',
            )}
          >
            {icon}
          </span>
          <span className="flex-1 truncate">{label}</span>
          {badge && (
            <span
              className={cn(
                'rounded-full px-2 py-0.5 font-mono text-[0.625rem] uppercase tracking-wider',
                isActive
                  ? 'bg-accent-contrast/15 text-accent-contrast'
                  : 'bg-sunken text-ink-muted',
              )}
            >
              {badge}
            </span>
          )}
        </>
      )}
    </NavLink>
  )
}
