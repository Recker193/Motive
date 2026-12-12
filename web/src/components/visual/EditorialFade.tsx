import { cn } from '@/lib/cn'

interface EditorialFadeProps {
  direction?: 'bottom' | 'top' | 'radial' | 'edges'
  className?: string
}

const FADE_CLASSES: Record<NonNullable<EditorialFadeProps['direction']>, string> = {
  bottom: 'bg-gradient-to-t from-paper via-paper/60 to-transparent',
  top: 'bg-gradient-to-b from-paper via-paper/55 to-transparent',
  radial:
    'bg-[radial-gradient(ellipse_at_center,transparent_35%,var(--surface-page)_92%)]',
  edges:
    'bg-[linear-gradient(to_right,var(--surface-page),transparent_14%,transparent_86%,var(--surface-page))]',
}

/**
 * Controlled directional or radial fade surface for seamless visual
 * transitions between layered compositions and background fields.
 */
export function EditorialFade({ direction = 'bottom', className }: EditorialFadeProps) {
  return (
    <div
      aria-hidden="true"
      className={cn('pointer-events-none absolute inset-0', FADE_CLASSES[direction], className)}
    />
  )
}
