import { createContext, useContext, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { X } from 'lucide-react'
import { cn } from '@/lib/cn'
import { MOTION_SPRING, useMotionEnabled } from '@/lib/motion'
import { Badge } from '@/components/ui'

type ToastTone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger' | 'wood'

interface Toast {
  id: string
  title: string
  description?: string
  tone: ToastTone
}

interface ToastContextValue {
  toast: (title: string, options?: { description?: string; tone?: ToastTone }) => void
}

const ToastContext = createContext<ToastContextValue | null>(null)

const TOAST_DURATION = 4500

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const motionEnabled = useMotionEnabled()

  const toast = (title: string, options?: { description?: string; tone?: ToastTone }) => {
    const id = Math.random().toString(36).slice(2)
    const newToast: Toast = {
      id,
      title,
      description: options?.description,
      tone: options?.tone ?? 'neutral',
    }

    setToasts((prev) => [...prev, newToast])

    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id))
    }, TOAST_DURATION)
  }

  const dismiss = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div
        role="region"
        aria-live="polite"
        className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 pointer-events-none"
      >
        <AnimatePresence initial={false}>
          {toasts.map((item) => (
            <motion.div
              key={item.id}
              layout={motionEnabled}
              initial={motionEnabled ? { opacity: 0, y: 14, scale: 0.96 } : { opacity: 1 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={motionEnabled ? { opacity: 0, x: 24, scale: 0.96 } : { opacity: 0 }}
              transition={motionEnabled ? MOTION_SPRING : { duration: 0 }}
              className={cn(
                'pointer-events-auto',
                'bg-card border border-line rounded-card shadow-lift',
                'p-4 min-w-[300px] max-w-[400px]',
              )}
            >
              <div className="flex items-start gap-3">
                <Badge tone={item.tone} dot className="mt-1.5 shrink-0">
                  <span className="sr-only">{item.tone}</span>
                </Badge>
                <div className="flex-1 min-w-0">
                  <p className="text-ink-strong font-medium text-sm">{item.title}</p>
                  {item.description && (
                    <p className="text-ink-muted text-sm mt-0.5">{item.description}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => dismiss(item.id)}
                  className="text-ink-muted hover:text-ink transition-colors p-1 -m-1 rounded-md"
                  aria-label="Dismiss"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  )
}

export function useToast() {
  const context = useContext(ToastContext)
  if (!context) {
    throw new Error('useToast must be used within ToastProvider')
  }
  return context
}
