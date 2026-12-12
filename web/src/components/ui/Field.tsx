import type { ReactNode } from 'react'

interface FieldRenderProps {
  describedBy?: string
  invalid: boolean
}

interface FieldProps {
  id: string
  label: string
  hint?: string
  error?: string
  optional?: boolean
  children: (props: FieldRenderProps) => ReactNode
}

/**
 * Label + hint + error shell for a single form control.
 * The render child receives the ids needed to wire aria-describedby and
 * aria-invalid, keeping every field accessible without repetition.
 */
export function Field({
  id,
  label,
  hint,
  error,
  optional = false,
  children,
}: FieldProps) {
  const hintId = `${id}-hint`
  const errorId = `${id}-error`
  const describedBy =
    [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ') ||
    undefined

  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-3">
        <label
          htmlFor={id}
          className="text-sm font-semibold text-ink-strong"
        >
          {label}
          {optional && (
            <span className="ml-2 font-normal text-ink-muted">optional</span>
          )}
        </label>
        {error && (
          <span id={errorId} role="alert" className="text-xs font-medium text-danger">
            {error}
          </span>
        )}
      </div>

      {children({ describedBy, invalid: Boolean(error) })}

      {hint && !error && (
        <p id={hintId} className="text-xs leading-relaxed text-ink-muted">
          {hint}
        </p>
      )}
    </div>
  )
}
