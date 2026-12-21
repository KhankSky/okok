import { isLocalDate } from '../../database'
import type { LocalDate, Project, Session, Task } from '../../types/domain'

export type Period = 'day' | 'week' | 'month' | 'year' | 'custom'
export type Grouping = 'day' | 'week' | 'month' | 'year'

export interface DateRange {
  from: LocalDate
  to: LocalDate
}

export interface StatsSource {
  sessions: readonly Session[]
  tasks: readonly Task[]
  projects: readonly Project[]
}

const DAY_MS = 86_400_000
const pad = (n: number) => String(n).padStart(2, '0')
export const groupOptions: Record<Grouping, string> = {
  day: 'Ngày',
  week: 'Tuần',
  month: 'Tháng',
  year: 'Năm',
}

export function statsDayKey(timestamp: number): LocalDate {
  const date = new Date(timestamp)
  return `${String(date.getFullYear()).padStart(4, '0')}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function makeLocalDay(year: number, month: number, day: number): Date {
  const date = new Date(0)
  date.setFullYear(year, month, day)
  date.setHours(0, 0, 0, 0)
  return date
}

function parseLocalDay(day: LocalDate): Date {
  return new Date(`${day}T00:00:00`)
}

export function shiftDay(day: LocalDate, amount: number): LocalDate {
  const date = parseLocalDay(day)
  return statsDayKey(
    makeLocalDay(date.getFullYear(), date.getMonth(), date.getDate() + amount).getTime(),
  )
}

function civilOrdinal(day: LocalDate): number {
  return Date.parse(`${day}T00:00:00Z`) / DAY_MS
}

export function calendarDayCount(range: DateRange): number {
  return Math.max(0, civilOrdinal(range.to) - civilOrdinal(range.from) + 1)
}

export function groupStart(day: LocalDate, group: Grouping): LocalDate {
  const date = parseLocalDay(day)
  if (group === 'day') return day
  if (group === 'week') return shiftDay(day, -((date.getDay() + 6) % 7))
  return statsDayKey(
    makeLocalDay(date.getFullYear(), group === 'month' ? date.getMonth() : 0, 1).getTime(),
  )
}

export function shiftGroup(day: LocalDate, group: Grouping, amount: number): LocalDate {
  const start = groupStart(day, group)
  const date = parseLocalDay(start)
  if (group === 'day' || group === 'week')
    return shiftDay(start, amount * (group === 'week' ? 7 : 1))
  return statsDayKey(
    makeLocalDay(
      date.getFullYear() + (group === 'year' ? amount : 0),
      date.getMonth() + (group === 'month' ? amount : 0),
      1,
    ).getTime(),
  )
}

export function presetRange(anchor: LocalDate, group: Grouping): DateRange {
  const from = groupStart(anchor, group)
  return { from, to: shiftDay(shiftGroup(from, group, 1), -1) }
}

export function rangeError(range: DateRange, today: LocalDate): string | null {
  if (!isLocalDate(range.from) || !isLocalDate(range.to))
    return 'Chọn đủ ngày bắt đầu và ngày kết thúc.'
  if (range.from > range.to) return 'Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.'
  if (range.from > today || range.to > today) return 'Không chọn ngày trong tương lai.'
  return null
}

export function displayDate(day: LocalDate): string {
  return day.split('-').reverse().join('/')
}

export function shortDate(day: LocalDate) {
  return day.slice(5).split('-').reverse().join('/')
}

function inRange(day: LocalDate, { from, to }: DateRange): boolean {
  return day >= from && day <= to
}

export function focusDuration(seconds: number) {
  if (seconds > 0 && seconds < 1) return 'Dưới 1 giây'
  const whole = Math.max(0, Math.floor(seconds + 0.0001))
  const hours = Math.floor(whole / 3_600)
  const minutes = Math.floor((whole % 3_600) / 60)
  const remainder = whole % 60
  return [
    hours ? `${hours} giờ` : '',
    minutes ? `${minutes} phút` : '',
    remainder || (!hours && !minutes) ? `${remainder} giây` : '',
  ]
    .filter(Boolean)
    .join(' ')
}

interface HourSlice {
  day: LocalDate
  hour: number
  ms: number
}

function firstOffsetChange(from: number, to: number, initialOffset: number): number {
  let lo = from
  let hi = to
  while (hi - lo > 1) {
    const mid = lo + Math.floor((hi - lo) / 2)
    if (new Date(mid).getTimezoneOffset() === initialOffset) lo = mid
    else hi = mid
  }
  return hi
}

/** Partition timestamp spans at local clock-hour or offset boundaries, never at fixed 24h days. */
export function sliceLocalHours(from: number, to: number, visit: (slice: HourSlice) => void): void {
  let cursor = from
  while (cursor < to) {
    const date = new Date(cursor)
    const wallOffset = (date.getMinutes() * 60 + date.getSeconds()) * 1000 + date.getMilliseconds()
    let boundary = Math.min(cursor + 3_600_000 - wallOffset, to)
    const offset = date.getTimezoneOffset()
    // A change inside this candidate window can jump over or repeat part of a wall-clock hour.
    if (boundary - cursor > 1 && new Date(boundary - 1).getTimezoneOffset() !== offset) {
      boundary = firstOffsetChange(cursor, boundary - 1, offset)
    }
    visit({ day: statsDayKey(cursor), hour: date.getHours(), ms: boundary - cursor })
    cursor = boundary
  }
}

export interface ProjectHours {
  id: string | null
  label: string
  seconds: number
}

export interface TaskReportRow {
  id: string
  label: string
  estimated: number | null
  actual: number
}

export interface StatsReport {
  seconds: number
  completed: number
  stopped: number
  doneTasks: number
  completionRate: number | null
  averageSeconds: number
  observedDays: number
  todayCount: number
  dailyGoal: number
  currentStreak: number
  longestStreak: number
  goalDays: number
  secondsByDay: ReadonlyMap<LocalDate, number>
  completedByDay: ReadonlyMap<LocalDate, number>
  secondsByHour: number[]
  projects: ProjectHours[]
  tasks: TaskReportRow[]
  unplacedSessions: number
}

function add<T>(map: Map<T, number>, key: T, value: number) {
  map.set(key, (map.get(key) ?? 0) + value)
}

function streaks(completions: ReadonlyMap<LocalDate, number>, cutoff: LocalDate) {
  let longest = 0
  let previous = Number.NEGATIVE_INFINITY
  let run = 0
  const days = [...completions.keys()].filter((day) => day <= cutoff).sort()
  for (const day of days) {
    const ordinal = civilOrdinal(day)
    run = ordinal - previous === 1 ? run + 1 : 1
    longest = Math.max(longest, run)
    previous = ordinal
  }
  const difference = civilOrdinal(cutoff) - previous
  return { longest, current: difference <= 1 ? run : 0 }
}

/** Count results on the local end date; count active time where each working slice occurred. */
export function aggregateStatistics(
  source: StatsSource,
  range: DateRange,
  today: LocalDate,
  dailyGoal: number,
): StatsReport {
  const windowStart = parseLocalDay(range.from).getTime()
  const cutoff = range.to > today ? today : range.to
  const windowEnd = parseLocalDay(shiftDay(cutoff, 1)).getTime()
  const timeRange = { from: range.from, to: cutoff }
  const observedDays = calendarDayCount({ from: range.from, to: cutoff })
  const secondsByDay = new Map<LocalDate, number>()
  const completedByDay = new Map<LocalDate, number>()
  const completionsThroughCutoff = new Map<LocalDate, number>()
  const secondsByHour = Array<number>(24).fill(0)
  const projectNames = new Map(source.projects.map((project) => [project.id, project.name]))
  const projectAttribution = new Map<
    string | null,
    { seconds: number; fallback: string; lastSeen: number }
  >()
  const taskCount = new Map<string, number>()
  const historicalTasks = new Map<string, { label: string; lastSeen: number }>()
  let completed = 0
  let stopped = 0
  let todayCount = 0
  let seconds = 0
  let unplacedSessions = 0

  for (const session of source.sessions) {
    if (session.type !== 'FOCUS') continue
    const endDay = statsDayKey(session.endedAt)
    const finished = session.status === 'COMPLETED'
    if (finished && endDay === today) todayCount += 1
    if (finished && endDay <= cutoff) add(completionsThroughCutoff, endDay, 1)
    if (inRange(endDay, timeRange)) {
      if (finished) {
        completed += 1
        add(completedByDay, endDay, 1)
        if (session.taskId !== null) {
          add(taskCount, session.taskId, 1)
          const prior = historicalTasks.get(session.taskId)
          if (!prior || session.endedAt >= prior.lastSeen) {
            historicalTasks.set(session.taskId, {
              label: session.taskTitle ?? 'Công việc đã xóa',
              lastSeen: session.endedAt,
            })
          }
        }
      } else stopped += 1
    }

    if (
      session.endedAt <= windowStart ||
      session.startedAt >= windowEnd ||
      session.actualDurationSeconds <= 0
    )
      continue
    let segmentDuration = 0
    for (const segment of session.workingSegments)
      segmentDuration += Math.max(0, segment.endAt - segment.startAt)
    if (segmentDuration <= 0) {
      unplacedSessions += 1
      continue
    }
    // The engine records whole actual seconds, but segment boundaries carry milliseconds.
    // Distribute stored actual seconds proportionally rather than inflating every session by rounding.
    const scale = session.actualDurationSeconds / segmentDuration
    let attributed = 0
    for (const segment of session.workingSegments) {
      const from = Math.max(segment.startAt, windowStart)
      const to = Math.min(segment.endAt, windowEnd)
      if (from >= to) continue
      sliceLocalHours(from, to, ({ day, hour, ms }) => {
        const value = ms * scale
        add(secondsByDay, day, value)
        secondsByHour[hour] = (secondsByHour[hour] ?? 0) + value
        attributed += value
      })
    }
    if (attributed > 0) {
      const prior = projectAttribution.get(session.projectId)
      projectAttribution.set(session.projectId, {
        seconds: (prior?.seconds ?? 0) + attributed,
        fallback:
          !prior || prior.lastSeen <= session.endedAt
            ? (session.projectName ?? 'Dự án đã xóa')
            : prior.fallback,
        lastSeen: Math.max(prior?.lastSeen ?? 0, session.endedAt),
      })
      seconds += attributed
    }
  }

  let doneTasks = 0
  const taskRows: TaskReportRow[] = []
  for (const task of source.tasks) {
    const doneDay =
      task.status === 'COMPLETED' && task.completedAt !== null
        ? statsDayKey(task.completedAt)
        : null
    if (doneDay && inRange(doneDay, timeRange)) doneTasks += 1
    const actual = taskCount.get(task.id) ?? 0
    if (
      actual > 0 ||
      (task.scheduledDate && inRange(task.scheduledDate, range)) ||
      (doneDay && inRange(doneDay, timeRange))
    ) {
      taskRows.push({ id: task.id, label: task.title, estimated: task.estimatedPomodoros, actual })
    }
    historicalTasks.delete(task.id)
  }
  for (const [id, { label }] of historicalTasks) {
    taskRows.push({ id, label, estimated: null, actual: taskCount.get(id) ?? 0 })
  }
  taskRows.sort(
    (a, b) =>
      b.actual - a.actual ||
      (b.estimated ?? 0) - (a.estimated ?? 0) ||
      a.label.localeCompare(b.label, 'vi'),
  )
  const projects = [...projectAttribution]
    .map(([id, item]) => ({
      id,
      label: id === null ? 'Không thuộc dự án' : (projectNames.get(id) ?? item.fallback),
      seconds: item.seconds,
    }))
    .sort((a, b) => b.seconds - a.seconds || a.label.localeCompare(b.label, 'vi'))
  const streak = streaks(completedByDay, cutoff)
  return {
    seconds,
    completed,
    stopped,
    doneTasks,
    completionRate: completed + stopped === 0 ? null : completed / (completed + stopped),
    averageSeconds: observedDays > 0 ? seconds / observedDays : 0,
    observedDays,
    todayCount,
    dailyGoal,
    currentStreak: streaks(completionsThroughCutoff, cutoff).current,
    longestStreak: streak.longest,
    goalDays: [...completedByDay.values()].filter((count) => count >= dailyGoal).length,
    secondsByDay,
    completedByDay,
    secondsByHour,
    projects,
    tasks: taskRows,
    unplacedSessions,
  }
}

export function labelForGroup(day: LocalDate, grouping: Grouping): string {
  if (grouping === 'month') return day.slice(0, 7).split('-').reverse().join('/')
  if (grouping === 'year') return day.slice(0, 4)
  return grouping === 'week' ? `Từ ${shortDate(day)}` : shortDate(day)
}

export function buildTrend(
  seconds: ReadonlyMap<LocalDate, number>,
  range: DateRange,
  grouping: Grouping,
  maxPoints = 400,
) {
  const groups = new Map<LocalDate, number>()
  for (const [day, amount] of seconds) add(groups, groupStart(day, grouping), amount)
  const points: { id: LocalDate; label: string; seconds: number }[] = []
  const first = groupStart(range.from, grouping)
  let at = groupStart(range.to, grouping)
  while (at >= first && points.length < maxPoints) {
    points.push({ id: at, label: labelForGroup(at, grouping), seconds: groups.get(at) ?? 0 })
    const previous = shiftGroup(at, grouping, -1)
    if (previous >= at) break
    at = previous
  }
  return { points: points.reverse(), truncated: at >= first }
}

export function buildHeatmap(range: DateRange, today: LocalDate) {
  const end = range.to > today ? today : range.to
  const yearStart = shiftDay(end, -364)
  const first = range.from > yearStart ? range.from : yearStart
  const monday = groupStart(first, 'week')
  const cells: { day: LocalDate; visible: boolean; weekday: number; week: number }[] = []
  for (let day = monday; day <= end;) {
    const position = civilOrdinal(day) - civilOrdinal(monday)
    cells.push({
      day,
      visible: day >= first,
      weekday: position % 7,
      week: Math.floor(position / 7),
    })
    const next = shiftDay(day, 1)
    if (next <= day) break
    day = next
  }
  return {
    cells,
    first,
    end,
    truncated: first > range.from,
    weeks: cells.at(-1)?.week === undefined ? 0 : (cells.at(-1)?.week ?? 0) + 1,
  }
}
