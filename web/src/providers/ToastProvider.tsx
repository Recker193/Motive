import { createContext, useContext, useState, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { cn } from '@/lib/cn'
import { Badge } from '@/components/ui'

type ToastTone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger' | 'wood'

interface Toast {
  id: string
  title: string
  description?: string
  tone: ToastTone
}

interface ToastContextValue {
  toast: (title: string, options?: { description?: string, tone?: ToastTone }) => void
}

const ToastContext = createContext<ToastContextValue | null>(null)

const TOAST_DURATION = 4500

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])

  const toast = (title: string, options?: { description?: string, tone?: ToastTone }) => {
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
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={cn(
              'pointer-events-auto animate-rise',
              'bg-card border border-line rounded-card shadow-lift',
              'p-4 min-w-[320px] max-w-[400px]',
            )}
          >
            <div className="flex items-start gap-3">
              <Badge tone={toast.tone} dot className="mt-1.5 shrink-0">
                <span className="sr-only">{toast.tone}</span>
              </Badge>
              <div className="flex-1 min-w-0">
                <p className="text-ink-strong font-medium text-sm">{toast.title}</p>
                {toast.description && (
                  <p className="text-ink-muted text-sm mt-0.5">{toast.description}</p>
                )}
              </div>
              <button
                onClick={() => dismiss(toast.id)}
                className="text-ink-muted hover:text-ink transition-colors p-1 -m-1"
                aria-label="Dismiss"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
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
