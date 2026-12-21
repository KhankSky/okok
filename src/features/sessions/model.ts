import { isLocalDate, validateSession } from '../../database'
import type {
  LocalDate,
  Project,
  Session,
  SessionStatus,
  SessionType,
  Task,
  TimeSegment,
} from '../../types/domain'

export interface SessionEdit {
  localStart: string
  minutes: string
  seconds: string
  status: SessionStatus
}

export type HistoryLinkFilter = 'all' | 'unlinked' | `id:${string}`
export interface HistoryFilters {
  project: HistoryLinkFilter
  task: HistoryLinkFilter
  from: LocalDate
  to: LocalDate
}

export const initialHistoryFilters: HistoryFilters = {
  project: 'all',
  task: 'all',
  from: '',
  to: '',
}

export const sessionTypeName: Record<SessionType, string> = {
  FOCUS: 'Tập trung',
  SHORT_BREAK: 'Nghỉ ngắn',
  LONG_BREAK: 'Nghỉ dài',
}

export const sessionStatusName: Record<SessionStatus, string> = {
  COMPLETED: 'Hoàn tất',
  STOPPED: 'Dừng sớm',
}

const pad = (value: number) => String(value).padStart(2, '0')
const timeFormat = new Intl.DateTimeFormat('vi-VN', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

export function localDayKey(timestamp: number): LocalDate {
  const date = new Date(timestamp)
  return `${String(date.getFullYear()).padStart(4, '0')}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function localDateInputValue(timestamp: number): string {
  const date = new Date(timestamp)
  return `${localDayKey(timestamp)}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

export function parseLocalDateInput(input: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/.test(input)) return null
  const normalized = input.length === 16 ? `${input}:00` : input
  const timestamp = new Date(normalized).getTime()
  // Round-trip rejects overflow (including a daylight-saving gap normalized by Date).
  return Number.isFinite(timestamp) &&
    timestamp >= 0 &&
    localDateInputValue(timestamp) === normalized
    ? timestamp
    : null
}

export function calendarDayLabel(key: LocalDate) {
  return key.split('-').reverse().join('/')
}

export function sessionTimeLabel(session: Session) {
  const startTime = timeFormat.format(session.startedAt)
  const endTime = timeFormat.format(session.endedAt)
  const startDay = localDayKey(session.startedAt)
  const endDay = localDayKey(session.endedAt)
  return startDay === endDay
    ? `${startTime} – ${endTime}`
    : `${startTime} ${calendarDayLabel(startDay)} – ${endTime} ${calendarDayLabel(endDay)}`
}

export function historyDuration(seconds: number) {
  const value = Math.floor(seconds)
  const hours = Math.floor(value / 3_600)
  const minutes = Math.floor((value % 3_600) / 60)
  const remainder = value % 60
  if (seconds === 0) return '0 giây'
  if (value === 0) return 'Dưới 1 giây'
  if (hours > 0)
    return `${hours} giờ${minutes > 0 ? ` ${minutes} phút` : ''}${remainder > 0 ? ` ${remainder} giây` : ''}`
  if (minutes > 0) return `${minutes} phút${remainder > 0 ? ` ${remainder} giây` : ''}`
  return `${remainder} giây`
}

export function filterError({ from, to }: Pick<HistoryFilters, 'from' | 'to'>) {
  if ((from && !isLocalDate(from)) || (to && !isLocalDate(to))) return 'Ngày lọc không hợp lệ.'
  if (from && to && from > to) return 'Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.'
  return ''
}

function matchesLink(filter: HistoryLinkFilter, id: string | null) {
  return (
    filter === 'all' || (filter === 'unlinked' ? id === null : id !== null && filter === `id:${id}`)
  )
}

export function filterSessions(sessions: Session[], filters: HistoryFilters) {
  if (filterError(filters)) return []
  return sessions
    .filter((session) => {
      if (
        !matchesLink(filters.project, session.projectId) ||
        !matchesLink(filters.task, session.taskId)
      )
        return false
      const day = localDayKey(session.endedAt)
      return (!filters.from || day >= filters.from) && (!filters.to || day <= filters.to)
    })
    .sort((a, b) => b.endedAt - a.endedAt || b.startedAt - a.startedAt || a.id.localeCompare(b.id))
}

export function groupSessionsByEndDay(sessions: Session[]) {
  const groups = new Map<LocalDate, Session[]>()
  for (const session of sessions) {
    const day = localDayKey(session.endedAt)
    const group = groups.get(day)
    if (group) group.push(session)
    else groups.set(day, [session])
  }
  return [...groups].map(([day, records]) => ({ day, records }))
}

export function historyLinkOptions(sessions: Session[], tasks: Task[], projects: Project[]) {
  const sorted = [...sessions].sort((a, b) => b.endedAt - a.endedAt)
  const taskNames = new Map(tasks.map(({ id, title }) => [id, title]))
  const projectNames = new Map(projects.map(({ id, name }) => [id, name]))
  const activeTasks = new Set(taskNames.keys())
  const activeProjects = new Set(projectNames.keys())
  for (const session of sorted) {
    if (session.taskId && !taskNames.has(session.taskId)) {
      taskNames.set(session.taskId, session.taskTitle ?? 'Công việc đã xóa')
    }
    if (session.projectId && !projectNames.has(session.projectId)) {
      projectNames.set(session.projectId, session.projectName ?? 'Dự án đã xóa')
    }
  }
  const build = (names: Map<string, string>, current: Set<string>) =>
    [...names]
      .map(([id, name]) => ({ id, label: current.has(id) ? name : `${name} · Đã xóa` }))
      .sort((a, b) => a.label.localeCompare(b.label, 'vi') || a.id.localeCompare(b.id))
  return { tasks: build(taskNames, activeTasks), projects: build(projectNames, activeProjects) }
}

export function sessionEditorValues(session: Session): SessionEdit {
  const actualSeconds = Math.floor(session.actualDurationSeconds)
  return {
    localStart: localDateInputValue(session.startedAt),
    minutes: String(Math.floor(actualSeconds / 60)),
    seconds: String(actualSeconds % 60),
    status: session.status,
  }
}

export class SessionEditError extends Error {
  readonly field: 'start' | 'duration'

  constructor(field: SessionEditError['field'], message: string) {
    super(message)
    this.field = field
    this.name = 'SessionEditError'
  }
}

function durationSeconds({ minutes, seconds }: SessionEdit) {
  const mins = minutes === '' ? 0 : Number(minutes)
  const secs = seconds === '' ? 0 : Number(seconds)
  if (
    !/^\d*$/.test(minutes) ||
    !/^\d*$/.test(seconds) ||
    !Number.isSafeInteger(mins) ||
    !Number.isSafeInteger(secs) ||
    mins > 1440 ||
    secs > 59 ||
    mins * 60 + secs > 86_400
  ) {
    throw new SessionEditError('duration', 'Nhập số phút, giây từ 0 đến 59 và tổng tối đa 24 giờ.')
  }
  return mins * 60 + secs
}

function trimWorkingTime(segments: TimeSegment[], targetMs: number) {
  const keep: TimeSegment[] = []
  let remaining = targetMs
  for (const segment of segments) {
    if (remaining <= 0) break
    const keptMs = Math.min(remaining, segment.endAt - segment.startAt)
    keep.push({ startAt: segment.startAt, endAt: segment.startAt + keptMs })
    remaining -= keptMs
  }
  return keep
}

/**
 * A location edit shifts all timestamps together. A shorter duration only clips
 * recorded activity from the end; a longer duration appends explicitly after the
 * original end, never into a recorded pause. The paused duration is never inferred.
 */
export function reviseSession(original: Session, edit: SessionEdit, timestamp: number): Session {
  const parsed = parseLocalDateInput(edit.localStart)
  if (parsed === null) throw new SessionEditError('start', 'Chọn ngày và giờ bắt đầu hợp lệ.')
  const displayed = edit.localStart.length === 16 ? `${edit.localStart}:00` : edit.localStart
  // A normalized browser value must not lose a recorded subsecond or DST fold.
  const startAt =
    displayed === localDateInputValue(original.startedAt) ? original.startedAt : parsed
  const shift = startAt - original.startedAt
  const requestedSeconds = durationSeconds(edit)
  const changingDuration = requestedSeconds !== Math.floor(original.actualDurationSeconds)
  if (!changingDuration && !shift && edit.status === original.status) return original
  if (changingDuration && requestedSeconds === 0)
    throw new SessionEditError('duration', 'Giữ ít nhất 1 giây hoặc dùng nút xóa phiên.')

  let endedAt = original.endedAt + shift
  let segments = original.workingSegments.map(({ startAt, endAt }) => ({
    startAt: startAt + shift,
    endAt: endAt + shift,
  }))
  if (changingDuration) {
    const workedMs = segments.reduce((sum, segment) => sum + segment.endAt - segment.startAt, 0)
    const targetMs = requestedSeconds * 1_000
    if (targetMs <= workedMs) {
      segments = trimWorkingTime(segments, targetMs)
    } else {
      const addedMs = targetMs - workedMs
      segments.push({ startAt: endedAt, endAt: endedAt + addedMs })
      endedAt += addedMs
    }
  }
  if ((shift !== 0 || endedAt > original.endedAt) && endedAt > timestamp)
    throw new SessionEditError('start', 'Giờ kết thúc đã chỉnh không thể ở tương lai.')

  const next = {
    ...original,
    status: edit.status,
    startedAt: startAt,
    endedAt,
    actualDurationSeconds: changingDuration ? requestedSeconds : original.actualDurationSeconds,
    workingSegments: segments,
    updatedAt: Math.max(timestamp, original.updatedAt + 1),
  }
  validateSession(next)
  return next
}
