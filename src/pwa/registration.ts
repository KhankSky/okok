import { useSyncExternalStore } from 'react'

export type PwaStatus = 'idle' | 'offline-ready' | 'update-waiting' | 'unavailable'

let status: PwaStatus = 'idle'
let registrationStarted = false
const subscribers = new Set<() => void>()

function publish(next: PwaStatus) {
  if (status === next || status === 'update-waiting') return
  status = next
  for (const subscriber of subscribers) subscriber()
}

function subscribe(subscriber: () => void) {
  subscribers.add(subscriber)
  return () => subscribers.delete(subscriber)
}

export function usePwaStatus() {
  return useSyncExternalStore(
    subscribe,
    () => status,
    (): PwaStatus => 'idle',
  )
}

export type WatchStatus = Extract<PwaStatus, 'offline-ready' | 'update-waiting'>

/**
 * Observes only. Never calls reload(), never sends SKIP_WAITING. Existing tabs stay
 * on their activation until all are closed and a new tab can start the update.
 */
export function observeServiceWorker(
  registration: ServiceWorkerRegistration,
  hasController: () => boolean,
  onStatus: (status: WatchStatus) => void,
) {
  const watched = new WeakSet<ServiceWorker>()
  let last: WatchStatus | undefined
  const emit = (value: WatchStatus) => {
    if (last === value || last === 'update-waiting') return
    last = value
    onStatus(value)
  }
  const existingController = () => registration.active !== null || hasController()
  const watch = () => {
    if (registration.waiting && existingController()) emit('update-waiting')
    const worker = registration.installing
    if (!worker || watched.has(worker)) return
    watched.add(worker)
    const onStateChange = () => {
      if (worker.state === 'installed' && existingController()) {
        emit('update-waiting')
      } else if (worker.state === 'activated') {
        emit('offline-ready')
      }
      if (worker.state === 'activated' || worker.state === 'redundant') {
        worker.removeEventListener('statechange', onStateChange)
      }
    }
    worker.addEventListener('statechange', onStateChange)
    onStateChange()
  }
  registration.addEventListener('updatefound', watch)
  watch()
}

export function startPwaRegistration() {
  if (
    registrationStarted ||
    !import.meta.env.PROD ||
    typeof window === 'undefined' ||
    !window.isSecureContext ||
    !('serviceWorker' in navigator)
  ) {
    return
  }
  registrationStarted = true
  const serviceWorker = navigator.serviceWorker
  const base = new URL(import.meta.env.BASE_URL, document.baseURI)
  const scriptUrl = new URL('sw.js', base)
  let lastCheckedAt = Date.now()
  void serviceWorker
    .register(scriptUrl, { scope: base.pathname, updateViaCache: 'none' })
    .then((registration) => {
      observeServiceWorker(
        registration,
        () => serviceWorker.controller?.scriptURL === scriptUrl.href,
        publish,
      )
      // Catch a quick initial install that reached active before listeners attached.
      if (!serviceWorker.controller && registration.active?.state === 'activated') {
        publish('offline-ready')
      }
      document.addEventListener('visibilitychange', () => {
        if (
          document.visibilityState !== 'visible' ||
          !navigator.onLine ||
          Date.now() - lastCheckedAt < 10 * 60 * 1_000
        ) {
          return
        }
        lastCheckedAt = Date.now()
        // An offline/failed update check must not turn an otherwise usable app into an error state.
        void registration.update().catch(() => undefined)
      })
    })
    .catch(() => publish('unavailable'))
}
