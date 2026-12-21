import type {
  ActiveSession,
  EpochMs,
  Session,
  SessionContext,
  SessionType,
  TimerConfiguration,
  TimerState,
} from '../types/domain'

export interface Clock {
  now(): EpochMs
}

export interface TimerSnapshot {
  state: TimerState
  type: SessionType
  remainingMs: number
  active: ActiveSession | null
  completedFocusInCycle: number
  lastSession: Session | null
}

export interface StartTimerInput {
  type: SessionType
  context: SessionContext
  configuration: TimerConfiguration
}

export interface TimerService {
  getSnapshot(): TimerSnapshot
  subscribe(listener: () => void): () => void
  start(input: StartTimerInput): Promise<void>
  pause(): Promise<void>
  resume(): Promise<void>
  reset(): Promise<void>
  stop(): Promise<void>
  complete(): Promise<void>
  skipBreak(): Promise<void>
  restore(): Promise<void>
  reconcile(): Promise<void>
}
