import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

class WorkerMock extends EventTarget {
  state: ServiceWorkerState = 'installing'
  scriptURL = 'http://localhost/sw.js'

  advance(state: ServiceWorkerState) {
    this.state = state
    this.dispatchEvent(new Event('statechange'))
  }
}

class RegistrationMock extends EventTarget {
  active: WorkerMock | null = null
  waiting: WorkerMock | null = null
  installing: WorkerMock | null = null
  update = vi.fn(async () => undefined)

  install(worker: WorkerMock) {
    this.installing = worker
    this.dispatchEvent(new Event('updatefound'))
  }
}

const registration = (value: RegistrationMock) => value as unknown as ServiceWorkerRegistration
const registrations = {
  worker: Object.getOwnPropertyDescriptor(navigator, 'serviceWorker'),
  secure: Object.getOwnPropertyDescriptor(window, 'isSecureContext'),
}

function fakeClient(serviceWorker: unknown, isSecureContext = true) {
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: serviceWorker })
  Object.defineProperty(window, 'isSecureContext', { configurable: true, value: isSecureContext })
}

afterEach(() => {
  cleanup()
  if (registrations.worker) Object.defineProperty(navigator, 'serviceWorker', registrations.worker)
  else Reflect.deleteProperty(navigator, 'serviceWorker')
  if (registrations.secure) Object.defineProperty(window, 'isSecureContext', registrations.secure)
  else Reflect.deleteProperty(window, 'isSecureContext')
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

it('observes first installation and leaves updates waiting without issuing worker commands', async () => {
  const { observeServiceWorker } = await import('./registration')
  const reg = new RegistrationMock()
  const first = new WorkerMock()
  const listener = vi.fn()
  const existing = vi.fn(() => false)
  reg.installing = first
  observeServiceWorker(registration(reg), existing, listener)

  // A first installation is not a waiting update.
  reg.install(first)
  first.advance('installed')
  expect(listener).not.toHaveBeenCalled()
  first.advance('activated')
  expect(listener.mock.calls).toEqual([['offline-ready']])
  reg.active = first

  const update = new WorkerMock()
  reg.install(update)
  update.advance('installed')
  reg.waiting = update
  reg.install(update)
  update.advance('activated')
  expect(listener.mock.calls).toEqual([['offline-ready'], ['update-waiting']])
  expect(reg.update).not.toHaveBeenCalled()
})

it('recognizes a waiting worker present before listeners were attached', async () => {
  const { observeServiceWorker } = await import('./registration')
  const reg = new RegistrationMock()
  reg.waiting = new WorkerMock()
  const listener = vi.fn()
  observeServiceWorker(registration(reg), () => true, listener)
  expect(listener).toHaveBeenCalledOnce()
  expect(listener).toHaveBeenCalledWith('update-waiting')
})

it('only registers once on secure production hosts and rate-limits visible online update checks', async () => {
  vi.resetModules()
  vi.stubEnv('PROD', true)
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-21T13:00:00Z'))
  let visible: DocumentVisibilityState = 'visible'
  let online = true
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visible)
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online)
  const reg = new RegistrationMock()
  const running = new WorkerMock()
  running.advance('activated')
  reg.active = running
  const serviceWorker = {
    controller: null,
    register: vi.fn(async () => registration(reg)),
  }
  const { usePwaStatus, startPwaRegistration } = await import('./registration')
  const { result, unmount } = renderHook(usePwaStatus)
  expect(result.current).toBe('idle')

  fakeClient(serviceWorker, false)
  startPwaRegistration()
  expect(serviceWorker.register).not.toHaveBeenCalled()

  fakeClient(serviceWorker, true)
  await act(async () => {
    startPwaRegistration()
    startPwaRegistration()
    await Promise.resolve()
  })
  expect(serviceWorker.register).toHaveBeenCalledOnce()
  expect(serviceWorker.register).toHaveBeenCalledWith(new URL('sw.js', document.baseURI), {
    scope: '/',
    updateViaCache: 'none',
  })
  expect(result.current).toBe('offline-ready')

  document.dispatchEvent(new Event('visibilitychange'))
  expect(reg.update).not.toHaveBeenCalled()
  vi.setSystemTime(new Date('2026-12-21T13:11:00Z'))
  visible = 'hidden'
  document.dispatchEvent(new Event('visibilitychange'))
  visible = 'visible'
  online = false
  document.dispatchEvent(new Event('visibilitychange'))
  expect(reg.update).not.toHaveBeenCalled()
  online = true
  reg.update.mockRejectedValueOnce(new Error('network unavailable during update'))
  await act(async () => {
    document.dispatchEvent(new Event('visibilitychange'))
    await Promise.resolve()
  })
  document.dispatchEvent(new Event('visibilitychange'))
  expect(reg.update).toHaveBeenCalledOnce()
  expect(result.current).toBe('offline-ready')
  unmount()
})

it('reports a denied registration without retrying on every render', async () => {
  vi.resetModules()
  vi.stubEnv('PROD', true)
  const client = {
    controller: null,
    register: vi.fn(async () => {
      throw new Error('permission')
    }),
  }
  fakeClient(client)
  const { usePwaStatus, startPwaRegistration } = await import('./registration')
  const { result } = renderHook(usePwaStatus)
  await act(async () => {
    startPwaRegistration()
    await Promise.resolve()
    await Promise.resolve()
  })
  expect(result.current).toBe('unavailable')
  startPwaRegistration()
  expect(client.register).toHaveBeenCalledOnce()
})
