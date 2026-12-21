import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Check, CircleAlert, Info, X } from 'lucide-react'
import { Button } from './controls'

type ToastTone = 'success' | 'error' | 'info'
type ToastInput = { text: string; tone?: ToastTone }
type ToastItem = ToastInput & { id: number }
const ToastContext = createContext<{ notify: (toast: ToastInput) => void } | null>(null)

export function useToast() {
  const context = useContext(ToastContext)
  if (!context) throw new Error('useToast requires ToastProvider')
  return context
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const nextId = useRef(0)
  const notify = useCallback((toast: ToastInput) => {
    const id = nextId.current++
    setToasts((previous) => [...previous.slice(-2), { id, ...toast }])
  }, [])
  const dismiss = useCallback(
    (id: number) => setToasts((previous) => previous.filter((toast) => toast.id !== id)),
    [],
  )
  const value = useMemo(() => ({ notify }), [notify])

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="ff-toast-stack">
        {toasts.map((item) => (
          <Toast key={item.id} item={item} dismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  )
}

function Toast({ item, dismiss }: { item: ToastItem; dismiss: (id: number) => void }) {
  const tone = item.tone ?? 'info'
  const Icon = tone === 'success' ? Check : tone === 'error' ? CircleAlert : Info
  useEffect(() => {
    if (tone === 'error') return
    const timeout = window.setTimeout(() => dismiss(item.id), 5200)
    return () => window.clearTimeout(timeout)
  }, [dismiss, item.id, tone])
  return (
    <div className={`ff-toast ff-toast--${tone}`}>
      <div role={tone === 'error' ? 'alert' : 'status'} className="ff-toast-text">
        <Icon size={19} aria-hidden="true" />
        <span>{item.text}</span>
      </div>
      <Button
        variant="ghost"
        className="ff-icon-button"
        aria-label="Đóng thông báo"
        onClick={() => dismiss(item.id)}
      >
        <X size={17} aria-hidden="true" />
      </Button>
    </div>
  )
}
