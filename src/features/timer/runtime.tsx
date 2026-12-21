import { liveQuery } from 'dexie'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react'
import type { ReactNode } from 'react'
import { create } from 'zustand'
import { useToast } from '../../components/ui'
import { createDefaultSettings } from '../../constants/defaults'
import { getRepositories } from '../../database'
import type { Project, Settings, Task } from '../../types/domain'
import { createTimerEngine } from './engine'
import type { FocusTimer, FocusTimerSnapshot } from './engine'
import { connectTimerLifecycle } from './lifecycle'
import { createFocusSound, useFocusWakeLock } from './screen-device'

interface FocusData {
  settings: Settings
  projects: Project[]
  tasks: Task[]
}

interface FocusRuntime {
  timer: FocusTimer
  data: FocusData | null
  ready: boolean
  failed: boolean
  reload: () => void
  armSound: () => void
  wake: 'off' | 'on' | 'unavailable'
}

const FocusContext = createContext<FocusRuntime | null>(null)

export const useFocusUi = create<{
  selectedTaskId: string
  selectTask: (taskId: string) => void
}>((set) => ({ selectedTaskId: '', selectTask: (selectedTaskId) => set({ selectedTaskId }) }))

export function useFocusRuntime() {
  const runtime = useContext(FocusContext)
  if (!runtime) throw new Error('FocusRuntimeProvider is required.')
  return runtime
}

export function useTimerSelection<T>(selector: (snapshot: FocusTimerSnapshot) => T): T {
  const { timer } = useFocusRuntime()
  return useSelection(timer, selector)
}

function useSelection<T>(timer: FocusTimer, selector: (snapshot: FocusTimerSnapshot) => T) {
  const read = useCallback(() => selector(timer.getSnapshot()), [selector, timer])
  return useSyncExternalStore(timer.subscribe, read, read)
}

const running = (snapshot: FocusTimerSnapshot) => snapshot.state === 'RUNNING'

export function FocusRuntimeProvider({ children }: { children: ReactNode }) {
  const { notify } = useToast()
  const [sound] = useState(createFocusSound)
  const [timer] = useState(() => {
    const { timer: repository, settings } = getRepositories()
    return createTimerEngine({
      repository,
      readCycle: async () => (await settings.get())?.completedFocusInCycle ?? 0,
    })
  })
  const [attempt, setAttempt] = useState(0)
  const [restored, setRestored] = useState(false)
  const [data, setData] = useState<FocusData | null>(null)
  const [failed, setFailed] = useState(false)
  const wake = useFocusWakeLock(
    useSelection(timer, running) && data?.settings.wakeLockEnabled === true,
  )
  const armSound = useCallback(() => {
    if (data?.settings.soundEnabled) sound.arm()
  }, [data?.settings.soundEnabled, sound])
  const reload = useCallback(() => {
    setFailed(false)
    setRestored(false)
    setData(null)
    setAttempt((current) => current + 1)
  }, [])

  useEffect(() => {
    let live = true
    let currentSettings = createDefaultSettings(0)
    let lastId = timer.getSnapshot().lastSession?.id
    let foregroundRunId = timer.getSnapshot().active?.id
    let ready = false
    let reportedError = false
    function reportError() {
      if (!live) return
      setFailed(true)
      if (!reportedError) {
        reportedError = true
        notify({
          text: 'Không thể cập nhật phiên. Dữ liệu đã ghi trước đó vẫn được lưu.',
          tone: 'error',
        })
      }
    }

    const repos = getRepositories()
    const subscription = liveQuery(async () => {
      const [settings, tasks, projects] = await Promise.all([
        repos.settings.get(),
        repos.tasks.list(),
        repos.projects.list(),
      ])
      return { settings: settings ?? createDefaultSettings(0), tasks, projects }
    }).subscribe({
      next(value) {
        if (!live) return
        currentSettings = value.settings
        setData(value)
      },
      error: reportError,
    })
    const listen = timer.subscribe(() => {
      const current = timer.getSnapshot()
      const session = current.lastSession
      if (
        ready &&
        session?.id &&
        session.id !== lastId &&
        session.id === foregroundRunId &&
        session.status === 'COMPLETED' &&
        currentSettings.soundEnabled &&
        Math.abs(Date.now() - session.endedAt) <= 3000
      )
        sound.play(currentSettings.soundVolume)
      lastId = session?.id
      foregroundRunId = current.state === 'RUNNING' ? current.active?.id : undefined
    })
    const disconnect = connectTimerLifecycle(
      {
        ...timer,
        restore: async () => {
          await timer.restore()
          if (live) {
            ready = true
            setRestored(true)
          }
        },
      },
      { onError: reportError },
    )

    return () => {
      live = false
      disconnect()
      subscription.unsubscribe()
      listen()
      sound.close()
    }
  }, [attempt, timer, notify, sound])

  const value = useMemo<FocusRuntime>(
    () => ({
      timer,
      data,
      ready: restored && data !== null && !failed,
      failed,
      reload,
      armSound,
      wake,
    }),
    [timer, data, restored, failed, reload, armSound, wake],
  )
  return <FocusContext.Provider value={value}>{children}</FocusContext.Provider>
}
