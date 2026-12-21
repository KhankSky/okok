import { createDefaultSettings } from '../../constants/defaults'
import type { ActiveSessionGuard, TimerRepository } from '../../database/contracts'
import type { Clock, StartTimerInput, TimerService, TimerSnapshot } from '../../services/contracts'
import type {
  ActiveSession,
  EpochMs,
  Session,
  SessionContext,
  SessionStatus,
  SessionType,
  TimeSegment,
  TimerConfiguration,
} from '../../types/domain'

export interface FocusTimerSnapshot extends TimerSnapshot {
  /** The next recommendation. It may differ from the phase currently on screen. */
  nextType: SessionType
}

export interface FocusTimer extends TimerService {
  getSnapshot(): FocusTimerSnapshot
  /** Refresh display without touching the database unless the running phase has expired. */
  tick(): Promise<void>
  /** Change mode/estimated duration in the idle UI; never replace a running session. */
  select(input: StartTimerInput): Promise<void>
}

export interface TimerEngineOptions {
  repository: TimerRepository
  clock?: Clock
  /** Optional for fake clocks; production uses performance.now when available. */
  monotonicClock?: Clock
  createId?: () => string
  readCycle?: () => Promise<number>
  /** A delayed tick beyond this window never auto-starts the next phase. */
  autoStartGraceMs?: number
}

function timerConfig(config: TimerConfiguration): TimerConfiguration {
  const {
    focusDurationSeconds,
    shortBreakDurationSeconds,
    longBreakDurationSeconds,
    longBreakInterval,
    autoStartFocus,
    autoStartBreak,
  } = config
  if (
    [focusDurationSeconds, shortBreakDurationSeconds, longBreakDurationSeconds].some(
      (seconds) => !Number.isSafeInteger(seconds) || seconds <= 0 || seconds > 86_400,
    ) ||
    !Number.isSafeInteger(longBreakInterval) ||
    longBreakInterval < 1
  ) {
    throw new RangeError('Cấu hình thời lượng tập trung không hợp lệ.')
  }
  return {
    focusDurationSeconds,
    shortBreakDurationSeconds,
    longBreakDurationSeconds,
    longBreakInterval,
    autoStartFocus,
    autoStartBreak,
  }
}

export function plannedDurationMs(type: SessionType, config: TimerConfiguration): number {
  if (type === 'SHORT_BREAK') return config.shortBreakDurationSeconds * 1_000
  if (type === 'LONG_BREAK') return config.longBreakDurationSeconds * 1_000
  return config.focusDurationSeconds * 1_000
}

function sessionContext({
  taskId,
  projectId,
  taskTitle,
  projectName,
}: SessionContext): SessionContext {
  return { taskId, projectId, taskTitle, projectName }
}

function guard({ id, revision }: ActiveSession): ActiveSessionGuard {
  return { id, revision }
}

function timeRemaining(active: ActiveSession, now: EpochMs): number {
  if (active.state === 'PAUSED') return active.remainingMs
  return Math.max(0, Math.min(active.remainingMs, (active.expectedEndAt ?? now) - now))
}

function workingSegmentsUntil(active: ActiveSession, now: EpochMs): TimeSegment[] {
  const history = active.workingSegments.map((segment) => ({ ...segment }))
  const startAt = active.segmentStartedAt
  if (active.state === 'RUNNING' && startAt !== null) {
    const endAt = Math.min(now, active.expectedEndAt ?? now)
    if (endAt > startAt) history.push({ startAt, endAt })
  }
  return history
}

function elapsedMilliseconds(segments: TimeSegment[]): number {
  return segments.reduce((sum, { startAt, endAt }) => sum + Math.max(0, endAt - startAt), 0)
}

function countAfter(active: ActiveSession, status: SessionStatus): number {
  const count = active.completedFocusInCycle
  const limit = active.configuration.longBreakInterval
  if (status !== 'COMPLETED') return count
  if (active.type === 'FOCUS') return count < limit ? count + 1 : 1
  return active.type === 'LONG_BREAK' && count >= limit ? 0 : count
}

function recommend(active: ActiveSession, status: SessionStatus, count: number): SessionType {
  if (status !== 'COMPLETED' || active.type !== 'FOCUS') return 'FOCUS'
  return count >= active.configuration.longBreakInterval ? 'LONG_BREAK' : 'SHORT_BREAK'
}

function newActive(input: StartTimerInput, now: EpochMs, cycle: number, id: string): ActiveSession {
  const configuration = timerConfig(input.configuration)
  const remainingMs = plannedDurationMs(input.type, configuration)
  return {
    ...sessionContext(input.context),
    id,
    type: input.type,
    state: 'RUNNING',
    completedFocusInCycle: cycle,
    configuration,
    startedAt: now,
    expectedEndAt: now + remainingMs,
    pausedAt: null,
    segmentStartedAt: now,
    workingSegments: [],
    accumulatedPausedMs: 0,
    remainingMs,
    revision: 0,
    updatedAt: now,
  }
}

function createEffectiveClock(clock: Clock, monotonic: Clock | undefined) {
  let previous: number | undefined
  let previousMono: number | undefined
  return (floor = 0): EpochMs => {
    const wallNow = clock.now()
    if (!Number.isFinite(wallNow)) throw new RangeError('Không đọc được giờ hệ thống.')
    const mono = monotonic?.now()
    const delta =
      mono !== undefined &&
      previousMono !== undefined &&
      Number.isFinite(mono) &&
      mono >= previousMono
        ? mono - previousMono
        : 0
    previousMono = mono
    // Persisted epochs carry across restarts; within a live runtime monotonic time
    // prevents a backward wall-clock jump from extending the active countdown.
    previous = Math.max(floor, wallNow, previous === undefined ? wallNow : previous + delta)
    return Math.floor(previous)
  }
}

export function createTimerEngine(options: TimerEngineOptions): FocusTimer {
  const { repository, readCycle } = options
  const createId = options.createId ?? (() => globalThis.crypto.randomUUID())
  const grace = options.autoStartGraceMs ?? 3_000
  const now = createEffectiveClock(
    options.clock ?? { now: () => Date.now() },
    options.monotonicClock ??
      (options.clock === undefined && typeof globalThis.performance?.now === 'function'
        ? { now: () => globalThis.performance.now() }
        : undefined),
  )
  const listeners = new Set<() => void>()
  let configuration = timerConfig(createDefaultSettings(0))
  let active: ActiveSession | null = null
  let snapshot: FocusTimerSnapshot = {
    state: 'IDLE',
    type: 'FOCUS',
    nextType: 'FOCUS',
    remainingMs: plannedDurationMs('FOCUS', configuration),
    active: null,
    completedFocusInCycle: 0,
    lastSession: null,
  }
  let tail = Promise.resolve()
  let tickInFlight: Promise<void> | undefined

  function queue(work: () => Promise<void>): Promise<void> {
    const result = tail.then(work)
    // A failed storage operation must not permanently jam subsequent actions.
    tail = result.catch(() => undefined)
    return result
  }

  function publish(next: FocusTimerSnapshot) {
    if (
      next.state === snapshot.state &&
      next.type === snapshot.type &&
      next.nextType === snapshot.nextType &&
      next.remainingMs === snapshot.remainingMs &&
      next.active === snapshot.active &&
      next.completedFocusInCycle === snapshot.completedFocusInCycle &&
      next.lastSession === snapshot.lastSession
    ) {
      return
    }
    snapshot = next
    for (const listener of listeners) listener()
  }

  function present(record: ActiveSession, timestamp: EpochMs, lastSession = snapshot.lastSession) {
    active = record
    configuration = record.configuration
    publish({
      state: record.state,
      type: record.type,
      nextType: record.type,
      active: record,
      remainingMs: timeRemaining(record, timestamp),
      completedFocusInCycle: record.completedFocusInCycle,
      lastSession,
    })
  }

  function idle(type: SessionType, cycle = snapshot.completedFocusInCycle) {
    active = null
    publish({
      state: 'IDLE',
      type,
      nextType: type,
      active: null,
      remainingMs: plannedDurationMs(type, configuration),
      completedFocusInCycle: cycle,
      lastSession: snapshot.lastSession,
    })
  }

  async function persistedCycle() {
    const value = (await readCycle?.()) ?? snapshot.completedFocusInCycle
    return Number.isSafeInteger(value) && value >= 0 ? value : 0
  }

  async function syncFromRepository() {
    const record = await repository.getActive()
    if (record) {
      const stable =
        active?.id === record.id && active.revision === record.revision ? active : record
      present(stable, now(stable.updatedAt))
      return
    }
    const cycle = await persistedCycle()
    if (active) idle(snapshot.type, cycle)
    else publish({ ...snapshot, completedFocusInCycle: cycle })
  }

  async function replace(current: ActiveSession | null, next: ActiveSession | null) {
    const result = await repository.replaceActive(current ? guard(current) : null, next)
    if (result === 'applied') return true
    await syncFromRepository()
    return false
  }

  async function finish(
    current: ActiveSession,
    status: SessionStatus,
    timestamp: EpochMs,
    allowAutoStart: boolean,
  ) {
    const finishedAt = status === 'COMPLETED' ? (current.expectedEndAt ?? timestamp) : timestamp
    const segments = workingSegmentsUntil(current, finishedAt)
    const workedMs = elapsedMilliseconds(segments)
    const pausedMs =
      current.accumulatedPausedMs +
      (current.pausedAt === null ? 0 : Math.max(0, finishedAt - current.pausedAt))
    const cycle = countAfter(current, status)
    const nextType = recommend(current, status, cycle)
    const remainingMs = status === 'COMPLETED' ? 0 : timeRemaining(current, finishedAt)
    const session: Session = {
      ...sessionContext(current),
      id: current.id,
      type: current.type,
      status,
      startedAt: current.startedAt,
      endedAt: finishedAt,
      plannedDurationSeconds: plannedDurationMs(current.type, current.configuration) / 1_000,
      actualDurationSeconds: Math.floor(workedMs / 1_000),
      pausedDurationSeconds: Math.floor(pausedMs / 1_000),
      workingSegments: segments,
      createdAt: timestamp,
      updatedAt: timestamp,
    }
    if (status === 'STOPPED' && workedMs === 0) {
      if (!(await replace(current, null))) return
      active = null
      publish({
        ...snapshot,
        state: 'STOPPED',
        active: null,
        nextType,
        remainingMs,
      })
      return
    }
    const shouldAutoStart =
      status === 'COMPLETED' &&
      allowAutoStart &&
      timestamp - finishedAt <= grace &&
      (nextType === 'FOCUS'
        ? current.configuration.autoStartFocus
        : current.configuration.autoStartBreak)
    const next = shouldAutoStart
      ? newActive(
          { type: nextType, context: current, configuration: current.configuration },
          timestamp,
          cycle,
          createId(),
        )
      : null
    const result = await repository.finalize(guard(current), session, next, cycle)
    if (result !== 'applied') {
      await syncFromRepository()
      return
    }
    if (next) {
      present(next, timestamp, session)
    } else {
      active = null
      publish({
        state: status,
        type: current.type,
        nextType,
        active: null,
        lastSession: session,
        remainingMs,
        completedFocusInCycle: cycle,
      })
    }
  }

  async function closeExpired(allowAutoStart: boolean) {
    const current = active
    if (current?.state !== 'RUNNING') return
    const timestamp = now(current.updatedAt)
    if (timeRemaining(current, timestamp) === 0) {
      await finish(current, 'COMPLETED', timestamp, allowAutoStart)
    } else {
      present(current, timestamp)
    }
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    select(input) {
      return queue(async () => {
        if (active) return
        configuration = timerConfig(input.configuration)
        idle(input.type)
      })
    },
    start(input) {
      return queue(async () => {
        if (active) {
          // Do not deduce permission to overwrite from a locally stale snapshot.
          await syncFromRepository()
          if (active) return
        }
        const cycle = await persistedCycle()
        const timestamp = now()
        const next = newActive(input, timestamp, cycle, createId())
        if (await replace(null, next)) present(next, timestamp)
      })
    },
    pause() {
      return queue(async () => {
        const current = active
        if (current?.state !== 'RUNNING') return
        const timestamp = now(current.updatedAt)
        const remainingMs = timeRemaining(current, timestamp)
        if (remainingMs === 0) {
          await finish(current, 'COMPLETED', timestamp, false)
          return
        }
        const next: ActiveSession = {
          ...current,
          state: 'PAUSED',
          expectedEndAt: null,
          pausedAt: timestamp,
          segmentStartedAt: null,
          remainingMs,
          workingSegments: workingSegmentsUntil(current, timestamp),
          updatedAt: timestamp,
          revision: current.revision + 1,
        }
        if (await replace(current, next)) present(next, timestamp)
      })
    },
    resume() {
      return queue(async () => {
        const current = active
        if (current?.state !== 'PAUSED') return
        const timestamp = now(current.updatedAt)
        const next: ActiveSession = {
          ...current,
          state: 'RUNNING',
          expectedEndAt: timestamp + current.remainingMs,
          segmentStartedAt: timestamp,
          accumulatedPausedMs:
            current.accumulatedPausedMs + Math.max(0, timestamp - (current.pausedAt ?? timestamp)),
          pausedAt: null,
          updatedAt: timestamp,
          revision: current.revision + 1,
        }
        if (await replace(current, next)) present(next, timestamp)
      })
    },
    reset() {
      return queue(async () => {
        const current = active
        if (current) {
          const timestamp = now(current.updatedAt)
          if (current.state === 'RUNNING' && timeRemaining(current, timestamp) === 0) {
            await finish(current, 'COMPLETED', timestamp, false)
            return
          }
          if (!(await replace(current, null))) return
        }
        idle(snapshot.type)
      })
    },
    stop() {
      return queue(async () => {
        const current = active
        if (!current) return
        const timestamp = now(current.updatedAt)
        const expired = current.state === 'RUNNING' && timeRemaining(current, timestamp) === 0
        await finish(current, expired ? 'COMPLETED' : 'STOPPED', timestamp, false)
      })
    },
    complete() {
      return queue(() => closeExpired(false))
    },
    skipBreak() {
      return queue(async () => {
        const current = active
        if (!current) {
          if (snapshot.type !== 'FOCUS' || snapshot.nextType !== 'FOCUS') idle('FOCUS')
          return
        }
        if (current.type === 'FOCUS') return
        const timestamp = now(current.updatedAt)
        const expired = current.state === 'RUNNING' && timeRemaining(current, timestamp) === 0
        await finish(current, expired ? 'COMPLETED' : 'STOPPED', timestamp, false)
        if (!active) idle('FOCUS')
      })
    },
    restore() {
      return queue(async () => {
        await syncFromRepository()
        await closeExpired(false)
      })
    },
    reconcile() {
      return queue(async () => {
        await syncFromRepository()
        await closeExpired(false)
      })
    },
    tick() {
      if (tickInFlight) return tickInFlight
      const current = active
      if (current?.state !== 'RUNNING') return Promise.resolve()
      const timestamp = now(current.updatedAt)
      if (timeRemaining(current, timestamp) > 0) {
        // Pure UI update: repository is not consulted nor modified.
        present(current, timestamp)
        return Promise.resolve()
      }
      tickInFlight = queue(() => closeExpired(true)).finally(() => {
        tickInFlight = undefined
      })
      return tickInFlight
    },
  }
}
