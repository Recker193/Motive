import type { ReactNode } from 'react'
import { NavLink } from 'react-router-dom'
import { motion } from 'motion/react'
import { cn } from '@/lib/cn'
import { MOTION_SPRING, useMotionEnabled } from '@/lib/motion'

interface NavItemProps {
  to: string
  label: string
  icon: ReactNode
  end?: boolean
  badge?: string
  layoutId?: string
  onNavigate?: () => void
}

/** Primary navigation link shared by the desktop sidebar and mobile drawer. */
export function NavItem({
  to,
  label,
  icon,
  end = false,
  badge,
  layoutId = 'nav-active-pill',
  onNavigate,
}: NavItemProps) {
  const motionEnabled = useMotionEnabled()

  return (
    <NavLink
      to={to}
      end={end}
      onClick={onNavigate}
      className={({ isActive }) =>
        cn(
          'group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors duration-200',
          isActive
            ? 'text-accent-contrast'
            : 'text-ink-muted hover:bg-panel/80 hover:text-ink-strong',
        )
      }
    >
      {({ isActive }) => (
        <>
          {isActive &&
            (motionEnabled ? (
              <motion.span
                layoutId={layoutId}
                transition={MOTION_SPRING}
                aria-hidden="true"
                className="absolute inset-0 rounded-xl bg-accent shadow-soft"
              />
            ) : (
              <span
                aria-hidden="true"
                className="absolute inset-0 rounded-xl bg-accent shadow-soft"
              />
            ))}

          <span
            aria-hidden="true"
            className={cn(
              'relative z-10 grid size-8 shrink-0 place-items-center rounded-lg transition duration-200',
              isActive
                ? 'bg-accent-contrast/12'
                : 'bg-panel text-ink-muted group-hover:scale-105 group-hover:text-ink-strong',
            )}
          >
            {icon}
          </span>
          <span className="relative z-10 flex-1 truncate">{label}</span>
          {badge && (
            <span
              className={cn(
                'relative z-10 rounded-full px-2 py-0.5 font-mono text-[0.625rem] uppercase tracking-wider',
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
