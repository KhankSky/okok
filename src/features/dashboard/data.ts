import { liveQuery } from 'dexie'
import { useEffect, useState } from 'react'
import { createDefaultSettings } from '../../constants/defaults'
import type { FocusFlowRepositories } from '../../database'
import type { Project, Session, Settings, Task } from '../../types/domain'
import { localDay } from './model'
import type { LocalDay } from './model'

export function useDashboardDay() {
  const [day, setDay] = useState(() => localDay(Date.now()))
  useEffect(() => {
    let boundary: number | undefined
    const refresh = () => {
      if (boundary !== undefined) window.clearTimeout(boundary)
      const now = Date.now()
      const current = localDay(now)
      setDay((previous) =>
        previous.start === current.start && previous.end === current.end ? previous : current,
      )
      boundary = window.setTimeout(refresh, Math.max(1, current.end - now + 5))
    }
    refresh()
    // Also covers a system clock/time-zone change without a page reload.
    const watchdog = window.setInterval(refresh, 60_000)
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('pageshow', refresh)
    window.addEventListener('focus', refresh)
    return () => {
      window.clearTimeout(boundary)
      window.clearInterval(watchdog)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('pageshow', refresh)
      window.removeEventListener('focus', refresh)
    }
  }, [])
  return day
}

interface DashboardData {
  projects: Project[]
  tasks: Task[]
  sessions: Session[]
  settings: Settings
}

type ReadyState =
  { status: 'ready'; key: string; value: DashboardData } | { status: 'error'; key: string }

const loading = { status: 'loading' } as const

export function useDashboardData(
  repositories: FocusFlowRepositories,
  day: LocalDay,
  attempt: number,
) {
  const [read, setRead] = useState<ReadyState>()
  const start = day.start
  const end = day.end
  const key = `${start}:${end}:${attempt}`
  useEffect(() => {
    const subscription = liveQuery(async () => {
      const [tasks, projects, sessions, settings] = await Promise.all([
        repositories.tasks.list(),
        repositories.projects.list(),
        // The repository compares endedAt strictly; include equality at midnight
        // for a completed Pomodoro attributed to this local day.
        repositories.sessions.query({ startedBefore: end, endedAfter: start - 1 }),
        repositories.settings.get(),
      ])
      return { tasks, projects, sessions, settings: settings ?? createDefaultSettings(0) }
    }).subscribe({
      next: (value) => setRead({ status: 'ready', key, value }),
      error: () => setRead({ status: 'error', key }),
    })
    return () => subscription.unsubscribe()
  }, [repositories, start, end, key])
  return read?.key === key ? read : loading
}
