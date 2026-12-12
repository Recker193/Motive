import { useId } from 'react'
import { motion } from 'motion/react'
import { cn } from '@/lib/cn'
import { MOTION_SPRING_SNAPPY, useMotionEnabled } from '@/lib/motion'

interface SwitchProps {
  checked: boolean
  onChange: (checked: boolean) => void
  label: string
  description?: string
  disabled?: boolean
  className?: string
}

/**
 * Toggle built on role="switch"; Enter/Space come free with a real button
 * and the label is part of the same row so the whole control reads as one.
 */
export function Switch({
  checked,
  onChange,
  label,
  description,
  disabled = false,
  className,
}: SwitchProps) {
  const id = useId()
  const descriptionId = `${id}-description`
  const motionEnabled = useMotionEnabled()

  return (
    <div
      className={cn(
        'flex items-start justify-between gap-6 rounded-xl border border-line bg-card px-4 py-3.5 shadow-soft transition-colors hover:border-line-strong',
        className,
      )}
    >
      <div className="space-y-1">
        <label
          htmlFor={id}
          className="block text-sm font-semibold text-ink-strong cursor-pointer"
        >
          {label}
        </label>
        {description && (
          <p
            id={descriptionId}
            className="text-xs leading-relaxed text-ink-muted"
          >
            {description}
          </p>
        )}
      </div>

      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-describedby={description ? descriptionId : undefined}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors duration-200 disabled:pointer-events-none disabled:opacity-50',
          checked
            ? 'border-accent-ink/30 bg-accent'
            : 'border-line-strong bg-sunken',
        )}
      >
        <motion.span
          aria-hidden="true"
          animate={{ x: checked ? 22 : 4 }}
          transition={motionEnabled ? MOTION_SPRING_SNAPPY : { duration: 0 }}
          className="size-4 rounded-full bg-card shadow-soft"
        />
      </button>
    </div>
  )
}
