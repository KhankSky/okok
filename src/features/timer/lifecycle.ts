import type { FocusTimer } from './engine'

export interface TimerLifecycleOptions {
  intervalMs?: number
  onError: (error: unknown) => void
}

/** Mount once at the app root, so changing routes never restarts the timer. */
export function connectTimerLifecycle(
  timer: FocusTimer,
  options: TimerLifecycleOptions,
): () => void {
  const visible = () => document.visibilityState !== 'hidden'
  const restore = () => {
    if (visible()) void timer.reconcile().catch(options.onError)
  }
  const handle = window.setInterval(() => {
    if (visible()) void timer.tick().catch(options.onError)
  }, options.intervalMs ?? 250)
  let sync: BroadcastChannel | null = null
  try {
    if (typeof BroadcastChannel === 'function') sync = new BroadcastChannel('focusflow-timer-v1')
  } catch {
    // CAS is authoritative; environments blocking cross-tab hints still reconcile on focus.
  }
  const activeKey = () => {
    const active = timer.getSnapshot().active
    return active ? `${active.id}:${active.revision}` : null
  }
  let previousKey = activeKey()
  const unsubscribe = timer.subscribe(() => {
    const key = activeKey()
    if (previousKey === key) return
    previousKey = key
    sync?.postMessage(key)
  })
  const onOtherTab = (message: MessageEvent<unknown>) => {
    if (message.data !== activeKey()) restore()
  }
  sync?.addEventListener('message', onOtherTab)
  document.addEventListener('visibilitychange', restore)
  window.addEventListener('pageshow', restore)
  void timer.restore().catch(options.onError)
  return () => {
    window.clearInterval(handle)
    document.removeEventListener('visibilitychange', restore)
    window.removeEventListener('pageshow', restore)
    unsubscribe()
    sync?.removeEventListener('message', onOtherTab)
    sync?.close()
  }
}
