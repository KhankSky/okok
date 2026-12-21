import { afterEach, describe, expect, it, vi } from 'vitest'
import { createDefaultSettings } from '../../constants/defaults'
import type {
  ActiveSessionGuard,
  TimerRepository,
  TimerTransitionResult,
} from '../../database/contracts'
import type { StartTimerInput } from '../../services/contracts'
import type { ActiveSession, Session, SessionType, TimerConfiguration } from '../../types/domain'
import { createTimerEngine } from './engine'
import { connectTimerLifecycle } from './lifecycle'

class TestRepository implements TimerRepository {
  active: ActiveSession | null = null
  readonly sessions = new Map<string, Session>()
  writes = 0
  reads = 0
  cycle = 0
  failAfterFinalize = false

  private matches(expected: ActiveSessionGuard | null) {
    if (!expected) return this.active === null
    return expected.id === this.active?.id && expected.revision === this.active.revision
  }

  async getActive(): Promise<ActiveSession | undefined> {
    this.reads++
    return this.active ? structuredClone(this.active) : undefined
  }

  async replaceActive(
    expected: ActiveSessionGuard | null,
    next: ActiveSession | null,
  ): Promise<TimerTransitionResult> {
    if (!this.matches(expected)) return 'conflict'
    if (expected === null && next && next.completedFocusInCycle !== this.cycle) return 'conflict'
    this.active = structuredClone(next)
    this.writes++
    return 'applied'
  }

  async finalize(
    expected: ActiveSessionGuard,
    session: Session,
    next: ActiveSession | null,
    cycle: number,
  ): Promise<TimerTransitionResult> {
    if (this.sessions.has(session.id)) return 'already_finalized'
    if (!this.matches(expected)) return 'conflict'
    this.sessions.set(session.id, structuredClone(session))
    this.active = structuredClone(next)
    this.cycle = cycle
    this.writes++
    if (this.failAfterFinalize) {
      this.failAfterFinalize = false
      throw new Error('ack lost after commit')
    }
    return 'applied'
  }
}

const baseTime = Date.UTC(2026, 11, 21, 23, 59, 55)
const dayBoundary = Date.UTC(2026, 11, 22)
const context = {
  taskId: 'task',
  projectId: 'project',
  taskTitle: 'Tập trung',
  projectName: 'Đồ án',
}

function input(
  type: SessionType = 'FOCUS',
  patch: Partial<TimerConfiguration> = {},
): StartTimerInput {
  return {
    type,
    context: { ...context },
    configuration: {
      ...createDefaultSettings(baseTime),
      focusDurationSeconds: 10,
      shortBreakDurationSeconds: 5,
      longBreakDurationSeconds: 15,
      ...patch,
    },
  }
}

function fixture() {
  const repository = new TestRepository()
  let wall = baseTime
  let mono = 0
  let sequence = 0
  const advance = (ms: number) => {
    mono += ms
    wall += ms
  }
  const setWall = (value: number) => {
    wall = value
  }
  const makeTimer = () =>
    createTimerEngine({
      repository,
      clock: { now: () => wall },
      monotonicClock: { now: () => mono },
      createId: () => `session-${++sequence}`,
      readCycle: async () => repository.cycle,
    })
  return { repository, advance, setWall, makeTimer, timer: makeTimer() }
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('FocusFlow timer engine', () => {
  it('shows default duration and updates subscribers without database I/O every tick', async () => {
    const { timer, repository, advance } = fixture()
    const listener = vi.fn()
    const unsubscribe = timer.subscribe(listener)
    expect(timer.getSnapshot()).toMatchObject({ state: 'IDLE', remainingMs: 25 * 60 * 1_000 })
    await timer.start(input())
    expect(timer.getSnapshot()).toMatchObject({ state: 'RUNNING', remainingMs: 10_000 })
    const io = [repository.reads, repository.writes]
    advance(1_000)
    await timer.tick()
    expect(timer.getSnapshot().remainingMs).toBe(9_000)
    expect([repository.reads, repository.writes]).toEqual(io)
    expect(listener).toHaveBeenCalledTimes(2)
    unsubscribe()
    advance(1_000)
    await timer.tick()
    expect(listener).toHaveBeenCalledTimes(2)
  })

  it('pauses across midnight, restores a pause, and records only real work intervals', async () => {
    const { timer, repository, makeTimer, advance } = fixture()
    await timer.start(input())
    advance(3_000)
    await timer.pause()
    expect(repository.active).toMatchObject({
      state: 'PAUSED',
      expectedEndAt: null,
      pausedAt: dayBoundary - 2_000,
      segmentStartedAt: null,
      remainingMs: 7_000,
    })
    advance(4_000)
    const restored = makeTimer()
    await restored.restore()
    expect(restored.getSnapshot()).toMatchObject({ state: 'PAUSED', remainingMs: 7_000 })
    await restored.resume()
    advance(3_000)
    await restored.pause()
    await restored.pause()
    advance(2_000)
    await restored.resume()
    await restored.resume()
    advance(4_000)
    await restored.tick()
    expect(restored.getSnapshot()).toMatchObject({
      state: 'COMPLETED',
      nextType: 'SHORT_BREAK',
      completedFocusInCycle: 1,
      remainingMs: 0,
    })
    expect(repository.sessions.get('session-1')).toMatchObject({
      startedAt: baseTime,
      endedAt: dayBoundary + 11_000,
      actualDurationSeconds: 10,
      pausedDurationSeconds: 6,
      workingSegments: [
        { startAt: baseTime, endAt: dayBoundary - 2_000 },
        { startAt: dayBoundary + 2_000, endAt: dayBoundary + 5_000 },
        { startAt: dayBoundary + 7_000, endAt: dayBoundary + 11_000 },
      ],
    })
  })

  it('restores a running session against its persisted deadline', async () => {
    const { timer, advance, makeTimer } = fixture()
    await timer.start(input())
    const originalId = timer.getSnapshot().active?.id
    advance(7_000)
    const restored = makeTimer()
    await restored.restore()
    expect(restored.getSnapshot()).toMatchObject({
      state: 'RUNNING',
      remainingMs: 3_000,
      active: { id: originalId, expectedEndAt: baseTime + 10_000 },
    })
  })

  it('after a long suspension closes exactly one session at its real deadline', async () => {
    const { timer, advance, makeTimer, repository } = fixture()
    await timer.start(input('FOCUS', { autoStartFocus: true, autoStartBreak: true }))
    advance(86_400_000)
    const recovered = makeTimer()
    await Promise.all([recovered.restore(), recovered.restore(), timer.reconcile()])
    expect(repository.sessions.size).toBe(1)
    expect(repository.active).toBeNull()
    expect(repository.sessions.get('session-1')).toMatchObject({
      endedAt: baseTime + 10_000,
      actualDurationSeconds: 10,
    })
  })

  it('does not auto-start when a suspended UI interval first wakes long after the deadline', async () => {
    const { timer, advance, repository } = fixture()
    await timer.start(input('FOCUS', { autoStartFocus: true, autoStartBreak: true }))
    advance(90_000)
    await timer.tick()
    expect(repository.sessions.size).toBe(1)
    expect(repository.active).toBeNull()
  })

  it('opens at most one replacement phase on a timely visible tick', async () => {
    const { timer, advance, repository } = fixture()
    await timer.start(input('FOCUS', { autoStartFocus: true, autoStartBreak: true }))
    advance(10_100)
    await Promise.all([timer.tick(), timer.tick(), timer.complete()])
    expect(repository.sessions.size).toBe(1)
    expect(timer.getSnapshot()).toMatchObject({
      state: 'RUNNING',
      type: 'SHORT_BREAK',
      active: { id: 'session-2', startedAt: baseTime + 10_100 },
      lastSession: { id: 'session-1', endedAt: baseTime + 10_000 },
    })
    advance(5_000)
    await timer.tick()
    expect(repository.sessions.size).toBe(2)
    expect(timer.getSnapshot()).toMatchObject({
      type: 'FOCUS',
      active: { id: 'session-3' },
      completedFocusInCycle: 1,
    })
  })

  it('uses monotonic motion when the wall clock rolls back', async () => {
    const { timer, advance, setWall, repository } = fixture()
    await timer.start(input())
    advance(2_000)
    await timer.tick()
    setWall(baseTime - 60_000)
    advance(3_000)
    await timer.tick()
    expect(timer.getSnapshot().remainingMs).toBe(5_000)
    advance(5_000)
    await timer.tick()
    expect(repository.sessions.get('session-1')).toMatchObject({
      actualDurationSeconds: 10,
      endedAt: baseTime + 10_000,
    })
  })

  it('uses injectable fake time without requiring real background timers', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(baseTime)
    const repository = new TestRepository()
    const timer = createTimerEngine({
      repository,
      clock: { now: () => Date.now() },
      createId: () => 'fake',
    })
    await timer.start(input())
    vi.advanceTimersByTime(3_500)
    await timer.tick()
    expect(timer.getSnapshot().remainingMs).toBe(6_500)
  })

  it('does not mutate session configuration when settings or selected mode change', async () => {
    const { timer, repository, advance } = fixture()
    const request = input()
    await timer.start(request)
    request.configuration.focusDurationSeconds = 40
    request.context.taskTitle = 'Chỉnh sửa task'
    await timer.select(input('SHORT_BREAK'))
    advance(10_000)
    await timer.tick()
    expect(repository.sessions.get('session-1')).toMatchObject({
      plannedDurationSeconds: 10,
      taskTitle: 'Tập trung',
    })
  })

  it('recommends a long break after every fourth Focus and ignores stopped focus and breaks', async () => {
    const { timer, advance, repository, makeTimer } = fixture()
    for (let i = 1; i <= 4; i++) {
      await timer.start(input())
      advance(10_000)
      await timer.tick()
      expect(timer.getSnapshot()).toMatchObject({
        completedFocusInCycle: i,
        nextType: i === 4 ? 'LONG_BREAK' : 'SHORT_BREAK',
      })
    }
    const reloaded = makeTimer()
    await reloaded.restore()
    expect(reloaded.getSnapshot().completedFocusInCycle).toBe(4)
    await reloaded.start(input('LONG_BREAK'))
    advance(15_000)
    await reloaded.tick()
    expect(reloaded.getSnapshot()).toMatchObject({ completedFocusInCycle: 0, nextType: 'FOCUS' })
    await reloaded.start(input())
    advance(3_000)
    await reloaded.stop()
    expect(repository.sessions.get('session-6')).toMatchObject({
      status: 'STOPPED',
      actualDurationSeconds: 3,
    })
    expect(repository.cycle).toBe(0)
  })

  it('supports quick focus and leaves no history or count when reset', async () => {
    const { timer, advance, repository } = fixture()
    await timer.start({
      ...input(),
      context: { taskId: null, taskTitle: null, projectId: null, projectName: null },
    })
    advance(3_000)
    await timer.reset()
    expect(repository.sessions.size).toBe(0)
    expect(repository.active).toBeNull()
    expect(timer.getSnapshot()).toMatchObject({ state: 'IDLE', remainingMs: 10_000 })
    expect(repository.cycle).toBe(0)
  })

  it('does not create a zero-work session and can skip a paused break', async () => {
    const { timer, advance, repository } = fixture()
    await timer.start(input())
    await timer.stop()
    expect(repository.sessions.size).toBe(0)
    await timer.start(input('SHORT_BREAK'))
    advance(2_000)
    await timer.pause()
    advance(6_000)
    await timer.skipBreak()
    expect(repository.sessions.get('session-2')).toMatchObject({
      type: 'SHORT_BREAK',
      status: 'STOPPED',
      actualDurationSeconds: 2,
      pausedDurationSeconds: 6,
    })
    expect(timer.getSnapshot()).toMatchObject({ state: 'IDLE', type: 'FOCUS' })
    expect(repository.cycle).toBe(0)
  })

  it('lets only one tab start and blocks stale writes after a different tab replaces the slot', async () => {
    const { timer: first, advance, repository, makeTimer } = fixture()
    const second = makeTimer()
    await Promise.all([first.start(input()), second.start(input('SHORT_BREAK'))])
    expect(repository.writes).toBe(1)
    expect(first.getSnapshot().active?.id).toBe(second.getSnapshot().active?.id)
    await second.reset()
    await second.start(input('SHORT_BREAK'))
    const currentId = repository.active?.id
    advance(1_000)
    await first.pause()
    expect(first.getSnapshot()).toMatchObject({ active: { id: currentId, state: 'RUNNING' } })
    expect(repository.active).toMatchObject({ id: currentId, revision: 0 })
  })

  it('does not duplicate durable history when finalize committed but the result was lost', async () => {
    const { timer, repository, advance, makeTimer } = fixture()
    await timer.start(input())
    advance(10_000)
    repository.failAfterFinalize = true
    await expect(timer.tick()).rejects.toThrow('ack lost')
    await timer.tick()
    await makeTimer().restore()
    expect(repository.sessions.size).toBe(1)
    expect(repository.active).toBeNull()
    expect(repository.cycle).toBe(1)
  })

  it('reconciles visibility changes and pageshow and cleans up lifecycle listeners', async () => {
    vi.useFakeTimers()
    const { timer } = fixture()
    const restore = vi.spyOn(timer, 'restore')
    const reconcile = vi.spyOn(timer, 'reconcile')
    const tick = vi.spyOn(timer, 'tick')
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    const onError = vi.fn()
    const teardown = connectTimerLifecycle(timer, { onError, intervalMs: 1_000 })
    expect(restore).toHaveBeenCalledTimes(1)
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(1_000)
    expect(tick).not.toHaveBeenCalled()
    expect(reconcile).not.toHaveBeenCalled()
    visibility.mockReturnValue('visible')
    document.dispatchEvent(new Event('visibilitychange'))
    window.dispatchEvent(new Event('pageshow'))
    await vi.advanceTimersByTimeAsync(1_000)
    expect(tick).toHaveBeenCalledTimes(1)
    expect(reconcile).toHaveBeenCalledTimes(2)
    teardown()
    window.dispatchEvent(new Event('pageshow'))
    await vi.advanceTimersByTimeAsync(1_000)
    expect(tick).toHaveBeenCalledTimes(1)
    expect(reconcile).toHaveBeenCalledTimes(2)
    expect(onError).not.toHaveBeenCalled()
  })
})
