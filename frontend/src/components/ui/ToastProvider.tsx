import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { CheckCircle2, Info, TriangleAlert } from 'lucide-react'
import { cn, createId } from '../../lib/utils'

type ToastTone = 'info' | 'success' | 'warn'

interface Toast {
  id: string
  title: string
  description?: string
  tone: ToastTone
}

interface ToastContextValue {
  pushToast: (toast: Omit<Toast, 'id' | 'tone'> & { tone?: ToastTone }) => void
}

const ToastContext = createContext<ToastContextValue | null>(null)

const ICONS: Record<ToastTone, ReactNode> = {
  info: <Info size={15} className="text-ink-muted" />,
  success: <CheckCircle2 size={15} className="text-ok" />,
  warn: <TriangleAlert size={15} className="text-warn" />,
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const timers = useRef<number[]>([])

  const pushToast = useCallback((toast: Omit<Toast, 'id' | 'tone'> & { tone?: ToastTone }) => {
    const id = createId('toast')
    setToasts((current) => [...current, { id, tone: toast.tone ?? 'info', ...toast }])
    const timer = window.setTimeout(() => {
      setToasts((current) => current.filter((entry) => entry.id !== id))
    }, 4200)
    timers.current.push(timer)
  }, [])

  const value = useMemo(() => ({ pushToast }), [pushToast])

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-[340px] flex-col gap-2">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={cn(
              'animate-fade-in pointer-events-auto flex items-start gap-2.5 rounded-xl border border-line bg-surface/95 p-3 shadow-lg backdrop-blur',
            )}
          >
            <div className="mt-0.5">{ICONS[toast.tone]}</div>
            <div className="min-w-0">
              <p className="text-[13px] font-medium text-ink">{toast.title}</p>
              {toast.description ? (
                <p className="mt-0.5 text-[12px] leading-snug text-ink-muted">{toast.description}</p>
              ) : null}
            </div>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext)
  if (!context) {
    throw new Error('useToast muss innerhalb von ToastProvider verwendet werden')
  }
  return context
}
