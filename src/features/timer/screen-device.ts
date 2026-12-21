import { useEffect, useState } from 'react'

/** Unlock only within a user gesture; never promise a background alarm. */
export function createFocusSound() {
  let context: AudioContext | undefined
  const usable = () => typeof globalThis.AudioContext === 'function'
  return {
    arm() {
      if (!usable()) return
      try {
        context ??= new AudioContext()
        if (context.state !== 'running') void context.resume().catch(() => undefined)
      } catch {
        // Browsers can deny audio; the state and history still update.
      }
    },
    play(volume: number) {
      if (context?.state !== 'running' || document.visibilityState !== 'visible') return
      const current = context
      if (!(volume > 0)) return
      try {
        const start = current.currentTime
        for (const [index, frequency] of [659.25, 783.99, 1046.5].entries()) {
          const offset = start + index * 0.15
          const note = current.createOscillator()
          const gain = current.createGain()
          note.type = 'sine'
          note.frequency.value = frequency
          gain.gain.setValueAtTime(0, offset)
          gain.gain.linearRampToValueAtTime(Math.min(volume, 1) * 0.18, offset + 0.025)
          gain.gain.exponentialRampToValueAtTime(0.001, offset + 0.23)
          note.connect(gain).connect(current.destination)
          note.onended = () => {
            note.disconnect()
            gain.disconnect()
          }
          note.start(offset)
          note.stop(offset + 0.24)
        }
      } catch {
        // Audio never controls business results.
      }
    },
    close() {
      const current = context
      context = undefined
      if (current && current.state !== 'closed') void current.close().catch(() => undefined)
    },
  }
}

type WakeState = 'off' | 'on' | 'unavailable'

export function useFocusWakeLock(enabled: boolean): WakeState {
  const [wake, setWake] = useState<WakeState>('off')
  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    let held: WakeLockSentinel | null = null
    let acquiring = false

    const release = () => {
      const token = held
      held = null
      if (token && !token.released) void token.release().catch(() => undefined)
    }

    const sync = async () => {
      if (document.visibilityState === 'hidden') {
        release()
        if (!cancelled) setWake('off')
        return
      }
      if (acquiring || (held && !held.released)) return
      acquiring = true
      try {
        const token = await navigator.wakeLock?.request('screen')
        if (!token) {
          if (!cancelled) setWake('unavailable')
          return
        }
        if (cancelled || document.visibilityState !== 'visible') {
          void token.release().catch(() => undefined)
          return
        }
        held = token
        token.addEventListener(
          'release',
          () => {
            if (!cancelled && held === token) {
              held = null
              setWake(document.visibilityState === 'visible' ? 'unavailable' : 'off')
            }
          },
          { once: true },
        )
        setWake('on')
      } catch {
        if (!cancelled) setWake('unavailable')
      } finally {
        acquiring = false
      }
    }

    document.addEventListener('visibilitychange', sync)
    void sync()
    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', sync)
      release()
    }
  }, [enabled])
  return enabled ? wake : 'off'
}
