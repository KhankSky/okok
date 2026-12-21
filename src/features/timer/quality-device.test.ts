import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { createFocusSound, useFocusWakeLock } from './screen-device'
import { formatCountdown, formatDeadline, secondsRemaining } from './format'

const wakeDescriptor = Object.getOwnPropertyDescriptor(navigator, 'wakeLock')

afterEach(() => {
  cleanup()
  if (wakeDescriptor) Object.defineProperty(navigator, 'wakeLock', wakeDescriptor)
  else Reflect.deleteProperty(navigator, 'wakeLock')
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function fakeWakeApi(request: unknown) {
  Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: request })
}

class WakeSentinelMock extends EventTarget {
  released = false
  release = vi.fn(async () => {
    this.released = true
    this.dispatchEvent(new Event('release'))
  })
}

it('shows usable/off wake-lock states and releases on hiding, OS release, and unmount', async () => {
  let visibility: DocumentVisibilityState = 'visible'
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility)
  const first = new WakeSentinelMock()
  const second = new WakeSentinelMock()
  const request = vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(second)
  fakeWakeApi({ request })
  const { result, unmount, rerender } = renderHook(
    ({ enabled }: { enabled: boolean }) => useFocusWakeLock(enabled),
    { initialProps: { enabled: false } },
  )
  expect(result.current).toBe('off')
  expect(request).not.toHaveBeenCalled()

  rerender({ enabled: true })
  await waitFor(() => expect(result.current).toBe('on'))
  expect(request).toHaveBeenCalledWith('screen')
  act(() => document.dispatchEvent(new Event('visibilitychange')))
  expect(request).toHaveBeenCalledOnce()

  visibility = 'hidden'
  await act(async () => document.dispatchEvent(new Event('visibilitychange')))
  expect(result.current).toBe('off')
  expect(first.release).toHaveBeenCalledOnce()

  visibility = 'visible'
  await act(async () => document.dispatchEvent(new Event('visibilitychange')))
  expect(result.current).toBe('on')
  await act(async () => {
    await second.release()
  })
  expect(result.current).toBe('unavailable')
  unmount()
  expect(second.release).toHaveBeenCalledOnce()
})

it('releases a wake lock that resolves after the feature was disabled', async () => {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
  let resolve!: (item: WakeSentinelMock) => void
  const pending = new Promise<WakeSentinelMock>((item) => {
    resolve = item
  })
  const request = vi.fn(() => pending)
  fakeWakeApi({ request })
  const { result, unmount } = renderHook(() => useFocusWakeLock(true))
  expect(request).toHaveBeenCalledOnce()
  expect(result.current).toBe('off')
  unmount()
  const sentinel = new WakeSentinelMock()
  await act(async () => resolve(sentinel))
  expect(sentinel.release).toHaveBeenCalledOnce()
})

it('continues without a wake token if the device API is missing or rejects', async () => {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
  fakeWakeApi(undefined)
  const missing = renderHook(() => useFocusWakeLock(true))
  await waitFor(() => expect(missing.result.current).toBe('unavailable'))
  missing.unmount()
  fakeWakeApi({
    request: vi.fn(async () => {
      throw new Error('not allowed')
    }),
  })
  const rejected = renderHook(() => useFocusWakeLock(true))
  await waitFor(() => expect(rejected.result.current).toBe('unavailable'))
})

function noteMock() {
  const note = {
    type: 'sine',
    frequency: { value: 0 },
    onended: undefined as (() => void) | undefined,
    start: vi.fn(),
    stop: vi.fn(),
    connect: vi.fn(),
    disconnect: vi.fn(),
  }
  const gain = {
    gain: {
      setValueAtTime: vi.fn(),
      linearRampToValueAtTime: vi.fn(),
      exponentialRampToValueAtTime: vi.fn(),
    },
    connect: vi.fn(),
    disconnect: vi.fn(),
  }
  note.connect.mockReturnValue(gain)
  return { note, gain }
}

it('arms audio on demand, only plays foreground tones, clamps gain, and closes resources', async () => {
  let visibility: DocumentVisibilityState = 'visible'
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility)
  const notes = [noteMock(), noteMock(), noteMock()]
  const api = {
    state: 'suspended',
    currentTime: 10,
    destination: {},
    resume: vi.fn(async () => {
      api.state = 'running'
    }),
    close: vi.fn(async () => {
      api.state = 'closed'
    }),
    createGain: vi
      .fn()
      .mockReturnValueOnce(notes[0]!.gain)
      .mockReturnValueOnce(notes[1]!.gain)
      .mockReturnValueOnce(notes[2]!.gain),
    createOscillator: vi
      .fn()
      .mockReturnValueOnce(notes[0]!.note)
      .mockReturnValueOnce(notes[1]!.note)
      .mockReturnValueOnce(notes[2]!.note),
  }
  const constructor = vi.fn(function Audio() {
    return api
  })
  vi.stubGlobal('AudioContext', constructor)
  const sound = createFocusSound()
  sound.play(0.8)
  expect(constructor).not.toHaveBeenCalled()
  sound.arm()
  sound.arm()
  expect(constructor).toHaveBeenCalledOnce()
  expect(api.resume).toHaveBeenCalledOnce()

  visibility = 'hidden'
  sound.play(0.8)
  visibility = 'visible'
  sound.play(0)
  expect(api.createOscillator).not.toHaveBeenCalled()
  sound.play(5)
  expect(api.createOscillator).toHaveBeenCalledTimes(3)
  expect(notes[0]?.note.start).toHaveBeenCalledWith(10)
  expect(notes[0]?.gain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0.18, 10.025)
  notes.forEach(({ note, gain }) => {
    note.onended?.()
    expect(note.disconnect).toHaveBeenCalledOnce()
    expect(gain.disconnect).toHaveBeenCalledOnce()
  })
  sound.close()
  sound.close()
  expect(api.close).toHaveBeenCalledOnce()
})

it('treats unsupported or unavailable audio as non-blocking and formats visible times', () => {
  vi.stubGlobal('AudioContext', undefined)
  expect(() => createFocusSound().arm()).not.toThrow()
  vi.stubGlobal(
    'AudioContext',
    class Denied {
      constructor() {
        throw new Error('No audio')
      }
    },
  )
  expect(() => createFocusSound().arm()).not.toThrow()
  expect(secondsRemaining(Number.NaN)).toBe(0)
  expect(secondsRemaining(1001)).toBe(2)
  expect(formatCountdown(3600)).toBe('60:00')
  expect(formatDeadline(new Date(2026, 11, 21, 14, 5).getTime())).toBe('14:05')
})
