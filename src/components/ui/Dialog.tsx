import { useId, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { cn } from '@/lib/cn'
import { useDialogElement } from '@/lib/useDialogElement'

interface DialogProps {
  open: boolean
  onClose: () => void
  title: string
  description?: string
  children?: ReactNode
  footer?: ReactNode
  size?: 'md' | 'lg'
  className?: string
}

/**
 * Accessible modal built on the native <dialog> element: focus trapping,
 * Escape and the backdrop come from the platform rather than hand-rolled code.
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
  className,
}: DialogProps) {
  const ref = useDialogElement(open, onClose)
  const titleId = useId()
  const descriptionId = useId()

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      className={cn(
        size === 'lg' ? 'w-[min(94vw,48rem)]' : 'w-[min(94vw,36rem)]',
        className,
      )}
    >
      <div className="flex max-h-[min(86vh,52rem)] flex-col overflow-hidden rounded-card border border-line bg-card shadow-pop">
        <header className="flex items-start justify-between gap-4 border-b border-line px-6 py-5">
          <div className="space-y-1">
            <h2 id={titleId} className="text-xl">
              {title}
            </h2>
            {description && (
              <p
                id={descriptionId}
                className="text-sm leading-relaxed text-ink-muted"
              >
                {description}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="-mr-1 grid size-9 shrink-0 place-items-center rounded-full text-ink-muted transition hover:bg-panel hover:text-ink-strong"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>

        {footer && (
          <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-line bg-panel/60 px-6 py-4">
            {footer}
          </footer>
        )}
      </div>
    </dialog>
  )
}
