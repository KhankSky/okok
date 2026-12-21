import {
  type ActiveSession,
  type Project,
  type Session,
  type Settings,
  type Task,
  type TimeSegment,
  type TimerConfiguration,
  priorities,
  sessionStatuses,
  sessionTypes,
} from '../types/domain'

/** A typed domain error so the UI can distinguish invalid data from a storage failure. */
export class DataValidationError extends Error {
  readonly field: string

  constructor(field: string) {
    super(`Dữ liệu không hợp lệ: ${field}`)
    this.name = 'DataValidationError'
    this.field = field
  }
}

function requireValid(condition: boolean, field: string): void {
  if (!condition) throw new DataValidationError(field)
}

function isId(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= 256
}

function optionalId(value: unknown): boolean {
  return value === null || isId(value)
}

function nonnegativeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

function positiveInt(value: unknown): value is number {
  return nonnegativeInt(value) && value > 0
}

const MAX_SEGMENT_WORK_SECONDS = 86_400

function validTimerSeconds(value: unknown): value is number {
  return positiveInt(value) && value <= MAX_SEGMENT_WORK_SECONDS
}

function finiteNonnegative(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

function epoch(value: unknown): value is number {
  return nonnegativeInt(value) && value <= 8_640_000_000_000_000
}

function optionalEpoch(value: unknown): boolean {
  return value === null || epoch(value)
}

export function isLocalDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function assertTimestampPair(value: { createdAt: number; updatedAt: number }): void {
  requireValid(epoch(value.createdAt), 'createdAt')
  requireValid(epoch(value.updatedAt) && value.updatedAt >= value.createdAt, 'updatedAt')
}

function assertContext(
  value: Pick<Session, 'taskId' | 'projectId' | 'taskTitle' | 'projectName'>,
): void {
  requireValid(optionalId(value.taskId), 'taskId')
  requireValid(optionalId(value.projectId), 'projectId')
  requireValid(value.taskTitle === null || typeof value.taskTitle === 'string', 'taskTitle')
  requireValid(value.projectName === null || typeof value.projectName === 'string', 'projectName')
}

function assertWorkingSegments(value: TimeSegment[], startedAt: number, maxEndAt: number): number {
  requireValid(Array.isArray(value), 'workingSegments')
  let previousEnd = startedAt
  let totalMs = 0
  for (const segment of value) {
    requireValid(
      segment !== null &&
        typeof segment === 'object' &&
        epoch(segment.startAt) &&
        epoch(segment.endAt) &&
        segment.startAt >= previousEnd &&
        segment.endAt > segment.startAt &&
        segment.endAt <= maxEndAt,
      'workingSegments',
    )
    previousEnd = segment.endAt
    totalMs += segment.endAt - segment.startAt
  }
  return totalMs
}

export function validateProject(project: Project): void {
  requireValid(isId(project.id), 'id')
  requireValid(typeof project.name === 'string' && project.name.trim().length > 0, 'name')
  requireValid(typeof project.color === 'string' && project.color.trim().length > 0, 'color')
  requireValid(typeof project.icon === 'string' && project.icon.trim().length > 0, 'icon')
  requireValid(typeof project.description === 'string', 'description')
  requireValid(
    optionalEpoch(project.archivedAt) &&
      (project.archivedAt === null || project.archivedAt >= project.createdAt),
    'archivedAt',
  )
  assertTimestampPair(project)
}

export function validateTask(task: Task): void {
  requireValid(isId(task.id), 'id')
  requireValid(optionalId(task.projectId), 'projectId')
  requireValid(typeof task.title === 'string' && task.title.trim().length > 0, 'title')
  requireValid(typeof task.description === 'string', 'description')
  requireValid(typeof task.notes === 'string', 'notes')
  requireValid(priorities.includes(task.priority), 'priority')
  requireValid(nonnegativeInt(task.estimatedPomodoros), 'estimatedPomodoros')
  requireValid(task.scheduledDate === null || isLocalDate(task.scheduledDate), 'scheduledDate')
  requireValid(task.status === 'OPEN' || task.status === 'COMPLETED', 'status')
  requireValid(
    task.status === 'COMPLETED'
      ? epoch(task.completedAt) && task.completedAt >= task.createdAt
      : task.completedAt === null,
    'completedAt',
  )
  assertTimestampPair(task)
}

export function validateSession(session: Session): void {
  requireValid(isId(session.id), 'id')
  assertContext(session)
  requireValid(sessionTypes.includes(session.type), 'type')
  requireValid(sessionStatuses.includes(session.status), 'status')
  requireValid(epoch(session.startedAt), 'startedAt')
  requireValid(epoch(session.endedAt) && session.endedAt >= session.startedAt, 'endedAt')
  requireValid(validTimerSeconds(session.plannedDurationSeconds), 'plannedDurationSeconds')
  requireValid(finiteNonnegative(session.actualDurationSeconds), 'actualDurationSeconds')
  requireValid(finiteNonnegative(session.pausedDurationSeconds), 'pausedDurationSeconds')
  const totalMs = assertWorkingSegments(session.workingSegments, session.startedAt, session.endedAt)
  // Some UIs store whole seconds while the intervals preserve sub-second precision.
  requireValid(
    totalMs <= MAX_SEGMENT_WORK_SECONDS * 1_000 &&
      session.actualDurationSeconds <= MAX_SEGMENT_WORK_SECONDS &&
      Math.abs(totalMs / 1_000 - session.actualDurationSeconds) < 1,
    'actualDurationSeconds',
  )
  assertTimestampPair(session)
}

export function validateTimerConfiguration(config: TimerConfiguration): void {
  requireValid(validTimerSeconds(config.focusDurationSeconds), 'focusDurationSeconds')
  requireValid(validTimerSeconds(config.shortBreakDurationSeconds), 'shortBreakDurationSeconds')
  requireValid(validTimerSeconds(config.longBreakDurationSeconds), 'longBreakDurationSeconds')
  requireValid(positiveInt(config.longBreakInterval), 'longBreakInterval')
  requireValid(typeof config.autoStartFocus === 'boolean', 'autoStartFocus')
  requireValid(typeof config.autoStartBreak === 'boolean', 'autoStartBreak')
}

export function validateSettings(settings: Settings): void {
  requireValid(settings.id === 'settings', 'id')
  validateTimerConfiguration(settings)
  requireValid(positiveInt(settings.dailyGoal), 'dailyGoal')
  requireValid(typeof settings.soundEnabled === 'boolean', 'soundEnabled')
  requireValid(finiteNonnegative(settings.soundVolume) && settings.soundVolume <= 1, 'soundVolume')
  requireValid(typeof settings.wakeLockEnabled === 'boolean', 'wakeLockEnabled')
  requireValid(nonnegativeInt(settings.completedFocusInCycle), 'completedFocusInCycle')
  requireValid(optionalEpoch(settings.lastBackupAt), 'lastBackupAt')
  requireValid(epoch(settings.updatedAt), 'updatedAt')
}

export function validateActiveSession(active: ActiveSession): void {
  requireValid(isId(active.id), 'id')
  assertContext(active)
  requireValid(active.state === 'RUNNING' || active.state === 'PAUSED', 'state')
  requireValid(sessionTypes.includes(active.type), 'type')
  requireValid(nonnegativeInt(active.completedFocusInCycle), 'completedFocusInCycle')
  requireValid(epoch(active.startedAt), 'startedAt')
  requireValid(epoch(active.updatedAt) && active.updatedAt >= active.startedAt, 'updatedAt')
  requireValid(nonnegativeInt(active.accumulatedPausedMs), 'accumulatedPausedMs')
  requireValid(nonnegativeInt(active.remainingMs), 'remainingMs')
  requireValid(nonnegativeInt(active.revision), 'revision')
  requireValid(
    active.configuration !== null && typeof active.configuration === 'object',
    'configuration',
  )
  validateTimerConfiguration(active.configuration)

  if (active.state === 'RUNNING') {
    const segmentStartedAt = active.segmentStartedAt
    const expectedEndAt = active.expectedEndAt
    if (
      !epoch(segmentStartedAt) ||
      segmentStartedAt < active.startedAt ||
      segmentStartedAt > active.updatedAt
    ) {
      throw new DataValidationError('segmentStartedAt')
    }
    requireValid(epoch(expectedEndAt) && expectedEndAt >= segmentStartedAt, 'expectedEndAt')
    requireValid(active.pausedAt === null, 'pausedAt')
    assertWorkingSegments(active.workingSegments, active.startedAt, segmentStartedAt)
  } else {
    const pausedAt = active.pausedAt
    if (!epoch(pausedAt) || pausedAt < active.startedAt || pausedAt > active.updatedAt) {
      throw new DataValidationError('pausedAt')
    }
    requireValid(active.segmentStartedAt === null, 'segmentStartedAt')
    requireValid(active.expectedEndAt === null, 'expectedEndAt')
    assertWorkingSegments(active.workingSegments, active.startedAt, pausedAt)
  }
}
