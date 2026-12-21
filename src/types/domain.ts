/** Epoch milliseconds, not a local datetime. ISO local calendar dates use YYYY-MM-DD. */
export type EpochMs = number
export type LocalDate = string
export type EntityId = string

export const sessionTypes = ['FOCUS', 'SHORT_BREAK', 'LONG_BREAK'] as const
export type SessionType = (typeof sessionTypes)[number]
export const timerStates = ['IDLE', 'RUNNING', 'PAUSED', 'COMPLETED', 'STOPPED'] as const
export type TimerState = (typeof timerStates)[number]
export const sessionStatuses = ['COMPLETED', 'STOPPED'] as const
export type SessionStatus = (typeof sessionStatuses)[number]
export const priorities = ['P1', 'P2', 'P3', 'P4'] as const
export type Priority = (typeof priorities)[number]
export type TaskStatus = 'OPEN' | 'COMPLETED'

export interface Project {
  id: EntityId
  name: string
  color: string
  icon: string
  description: string
  archivedAt: EpochMs | null
  createdAt: EpochMs
  updatedAt: EpochMs
}

export interface Task {
  id: EntityId
  projectId: EntityId | null
  title: string
  description: string
  notes: string
  priority: Priority
  estimatedPomodoros: number
  scheduledDate: LocalDate | null
  status: TaskStatus
  completedAt: EpochMs | null
  createdAt: EpochMs
  updatedAt: EpochMs
}

export interface TimeSegment {
  startAt: EpochMs
  endAt: EpochMs
}

export interface SessionContext {
  taskId: EntityId | null
  projectId: EntityId | null
  taskTitle: string | null
  projectName: string | null
}

export interface Session extends SessionContext {
  id: EntityId
  type: SessionType
  status: SessionStatus
  startedAt: EpochMs
  endedAt: EpochMs
  plannedDurationSeconds: number
  actualDurationSeconds: number
  pausedDurationSeconds: number
  /** Actual working segments; preserves clock-time allocation across midnight and pauses. */
  workingSegments: TimeSegment[]
  createdAt: EpochMs
  updatedAt: EpochMs
}

export interface TimerConfiguration {
  focusDurationSeconds: number
  shortBreakDurationSeconds: number
  longBreakDurationSeconds: number
  longBreakInterval: number
  autoStartFocus: boolean
  autoStartBreak: boolean
}

export interface Settings extends TimerConfiguration {
  id: 'settings'
  dailyGoal: number
  soundEnabled: boolean
  soundVolume: number
  wakeLockEnabled: boolean
  completedFocusInCycle: number
  lastBackupAt: EpochMs | null
  updatedAt: EpochMs
}

export interface ActiveSession extends SessionContext {
  id: EntityId
  state: 'RUNNING' | 'PAUSED'
  type: SessionType
  completedFocusInCycle: number
  startedAt: EpochMs
  expectedEndAt: EpochMs | null
  pausedAt: EpochMs | null
  segmentStartedAt: EpochMs | null
  accumulatedPausedMs: number
  remainingMs: number
  configuration: TimerConfiguration
  workingSegments: TimeSegment[]
  /** Increases on a durable change, preventing a stale tab from updating another tab's state. */
  revision: number
  updatedAt: EpochMs
}
