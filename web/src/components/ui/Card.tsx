import type { ComponentPropsWithoutRef } from 'react'
import { cn } from '@/lib/cn'

interface CardProps extends ComponentPropsWithoutRef<'div'> {
  tone?: 'card' | 'panel' | 'plain'
  interactive?: boolean
}

const tones = {
  card: 'border-line bg-card shadow-soft',
  panel: 'border-line bg-panel',
  plain: 'border-transparent bg-transparent',
} as const

export function Card({
  tone = 'card',
  interactive = false,
  className,
  ...rest
}: CardProps) {
  return (
    <div
      className={cn(
        'rounded-card border',
        tones[tone],
        interactive &&
          'transition duration-200 hover:-translate-y-0.5 hover:border-line-strong hover:shadow-lift',
        className,
      )}
      {...rest}
    />
  )
}
