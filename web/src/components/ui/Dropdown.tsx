import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { cn } from '@/lib/cn'
import { MOTION_EASE, useMotionEnabled } from '@/lib/motion'

export interface DropdownItem {
  key: string
  label: string
  onSelect: () => void
  icon?: ReactNode
  tone?: 'default' | 'danger'
}

interface DropdownProps {
  items: DropdownItem[]
  trigger: ReactNode
  label: string
  align?: 'start' | 'end'
  triggerClassName?: string
}

/**
 * Small menu button with a keyboard-navigable list of actions.
 * Closes on outside click, Escape and selection, and returns focus to
 * the trigger so keyboard users never lose their place.
 */
export function Dropdown({
  items,
  trigger,
  label,
  align = 'end',
  triggerClassName,
}: DropdownProps) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([])
  const motionEnabled = useMotionEnabled()

  useEffect(() => {
    if (!open) return

    const handlePointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }

    document.addEventListener('pointerdown', handlePointerDown)
    return () => document.removeEventListener('pointerdown', handlePointerDown)
  }, [open])

  const close = (returnFocus = true) => {
    setOpen(false)
    if (returnFocus) triggerRef.current?.focus()
  }

  const focusItem = (index: number) => {
    const count = items.length
    itemRefs.current[(index + count) % count]?.focus()
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        onClick={() => setOpen((current) => !current)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            setOpen(true)
            requestAnimationFrame(() => focusItem(0))
          }
        }}
        className={triggerClassName}
      >
        {trigger}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            key="dropdown-menu"
            role="menu"
            aria-label={label}
            initial={motionEnabled ? { opacity: 0, y: -4, scale: 0.96 } : { opacity: 1 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={motionEnabled ? { opacity: 0, y: -4, scale: 0.96 } : { opacity: 0 }}
            transition={{ duration: motionEnabled ? 0.16 : 0, ease: MOTION_EASE }}
            onKeyDown={(event) => {
              const index = itemRefs.current.findIndex(
                (node) => node === document.activeElement,
              )
              if (event.key === 'Escape') {
                event.preventDefault()
                close()
              } else if (event.key === 'ArrowDown') {
                event.preventDefault()
                focusItem(index + 1)
              } else if (event.key === 'ArrowUp') {
                event.preventDefault()
                focusItem(index - 1)
              } else if (event.key === 'Home') {
                event.preventDefault()
                focusItem(0)
              } else if (event.key === 'End') {
                event.preventDefault()
                focusItem(items.length - 1)
              } else if (event.key === 'Tab') {
                setOpen(false)
              }
            }}
            className={cn(
              'absolute z-50 mt-2 min-w-48 rounded-xl border border-line bg-card p-1.5 shadow-pop',
              align === 'end' ? 'right-0 origin-top-right' : 'left-0 origin-top-left',
            )}
          >
            {items.map((item, index) => (
              <button
                key={item.key}
                ref={(node) => {
                  itemRefs.current[index] = node
                }}
                type="button"
                role="menuitem"
                onClick={() => {
                  close(false)
                  item.onSelect()
                }}
                className={cn(
                  'flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium transition',
                  item.tone === 'danger'
                    ? 'text-danger hover:bg-danger/10'
                    : 'text-ink hover:bg-panel',
                )}
              >
                {item.icon && (
                  <span aria-hidden="true" className="grid place-items-center">
                    {item.icon}
                  </span>
                )}
                {item.label}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
