import type { LocalDate, Project, Session, Task } from '../../types/domain'
import { defaultTaskFilters, filterTasks } from '../tasks/queries'

export const smartLists = [
  { id: 'today', label: 'Hôm nay' },
  { id: 'inbox', label: 'Hộp thư' },
  { id: 'tomorrow', label: 'Ngày mai' },
  { id: 'next-seven', label: '7 ngày tới' },
  { id: 'overdue', label: 'Quá hạn' },
  { id: 'completed', label: 'Hoàn thành' },
] as const

export type SmartListId = (typeof smartLists)[number]['id']

export interface LocalDay {
  key: LocalDate
  start: number
  end: number
  tomorrow: LocalDate
  seventh: LocalDate
}

export function localDateKey(date: Date): LocalDate {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((value, index) => String(value).padStart(index === 0 ? 4 : 2, '0'))
    .join('-')
}

export function localDay(timestamp: number): LocalDay {
  const local = new Date(timestamp)
  local.setHours(0, 0, 0, 0)
  const tomorrow = new Date(local)
  tomorrow.setDate(tomorrow.getDate() + 1)
  const seventh = new Date(local)
  seventh.setDate(seventh.getDate() + 7)
  return {
    key: localDateKey(local),
    start: local.getTime(),
    end: tomorrow.getTime(),
    tomorrow: localDateKey(tomorrow),
    seventh: localDateKey(seventh),
  }
}

export function smartTaskLists(
  tasks: readonly Task[],
  projects: readonly Project[],
  day: LocalDay,
) {
  const archived = new Set(
    projects.filter((project) => project.archivedAt !== null).map((project) => project.id),
  )
  const open = filterTasks(tasks, {
    ...defaultTaskFilters,
    sort: 'scheduled',
    status: 'OPEN',
  }).filter(({ projectId }) => projectId === null || !archived.has(projectId))
  const lists: Record<SmartListId, Task[]> = {
    inbox: [],
    today: [],
    tomorrow: [],
    'next-seven': [],
    overdue: [],
    completed: [],
  }

  for (const task of open) {
    const date = task.scheduledDate
    if (date === null) lists.inbox.push(task)
    else if (date < day.key) lists.overdue.push(task)
    else if (date === day.key) lists.today.push(task)
    else {
      if (date === day.tomorrow) lists.tomorrow.push(task)
      // Next seven is the seven calendar days after today, including tomorrow.
      if (date >= day.tomorrow && date <= day.seventh) lists['next-seven'].push(task)
    }
  }

  lists.completed = tasks
    .filter((task) => task.status === 'COMPLETED')
    .sort(
      (left, right) =>
        (right.completedAt ?? 0) - (left.completedAt ?? 0) || right.createdAt - left.createdAt,
    )
  return lists
}

export function summarizeDay(tasks: readonly Task[], sessions: readonly Session[], day: LocalDay) {
  const atDay = (timestamp: number) => timestamp >= day.start && timestamp < day.end
  let focusMs = 0
  let pomodoros = 0
  for (const session of sessions) {
    if (session.type !== 'FOCUS') continue
    if (session.status === 'COMPLETED' && atDay(session.endedAt)) pomodoros += 1
    let recordedMs = 0
    let overlapMs = 0
    for (const segment of session.workingSegments) {
      recordedMs += Math.max(0, segment.endAt - segment.startAt)
      overlapMs += Math.max(
        0,
        Math.min(segment.endAt, day.end) - Math.max(segment.startAt, day.start),
      )
    }
    if (recordedMs > 0) focusMs += (1000 * session.actualDurationSeconds * overlapMs) / recordedMs
  }
  const finishedTasks = tasks.filter(
    ({ status, completedAt }) =>
      status === 'COMPLETED' && completedAt !== null && atDay(completedAt),
  ).length
  return { focusMs, pomodoros, finishedTasks }
}

export function projectCounts(tasks: readonly Task[]) {
  const counts = new Map<string, { total: number; done: number }>()
  for (const task of tasks) {
    if (task.projectId === null) continue
    const count = counts.get(task.projectId) ?? { total: 0, done: 0 }
    count.total += 1
    if (task.status === 'COMPLETED') count.done += 1
    counts.set(task.projectId, count)
  }
  return counts
}

export function formatFocusTime(ms: number) {
  const wholeSeconds = Math.max(0, Math.floor(ms / 1000))
  const hours = Math.floor(wholeSeconds / 3600)
  const minutes = Math.floor(wholeSeconds / 60) % 60
  if (hours) return minutes ? `${hours} giờ ${minutes} phút` : `${hours} giờ`
  if (minutes) return `${minutes} phút`
  return wholeSeconds ? `${wholeSeconds} giây` : '0 phút'
}
