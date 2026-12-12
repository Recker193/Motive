import type { ButtonHTMLAttributes } from 'react'
import { LoaderCircle } from 'lucide-react'
import { cn } from '@/lib/cn'

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger'
export type ButtonSize = 'sm' | 'md' | 'lg'

export interface ButtonOptions {
  variant?: ButtonVariant
  size?: ButtonSize
  iconOnly?: boolean
  block?: boolean
}

const base =
  'inline-flex items-center justify-center gap-2 rounded-full font-semibold transition duration-200 ease-out active:scale-[0.985] disabled:pointer-events-none disabled:opacity-50'

const variants: Record<ButtonVariant, string> = {
  primary:
    'bg-accent text-accent-contrast shadow-soft hover:-translate-y-px hover:bg-accent-strong hover:shadow-lift active:translate-y-0',
  secondary:
    'border border-line-strong bg-card text-ink-strong hover:-translate-y-px hover:bg-panel hover:shadow-soft active:translate-y-0',
  ghost: 'text-ink-muted hover:bg-panel hover:text-ink-strong',
  danger:
    'bg-danger text-paper shadow-soft hover:-translate-y-px hover:brightness-105 active:translate-y-0',
}

const sizes: Record<ButtonSize, string> = {
  sm: 'h-9 px-3.5 text-[0.8125rem]',
  md: 'h-11 px-5 text-sm',
  lg: 'h-12 px-6 text-[0.9375rem]',
}

const iconSizes: Record<ButtonSize, string> = {
  sm: 'size-9',
  md: 'size-11',
  lg: 'size-12',
}

/** Shared styling for buttons and button-shaped links. */
export function buttonClasses({
  variant = 'primary',
  size = 'md',
  iconOnly = false,
  block = false,
}: ButtonOptions = {}): string {
  return cn(
    base,
    variants[variant],
    iconOnly ? iconSizes[size] : sizes[size],
    block && 'w-full',
  )
}

interface ButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>,
    ButtonOptions {
  loading?: boolean
}

export function Button({
  variant = 'primary',
  size = 'md',
  iconOnly = false,
  block = false,
  loading = false,
  disabled,
  className,
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(buttonClasses({ variant, size, iconOnly, block }), className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading && (
        <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
      )}
      {children}
    </button>
  )
}
