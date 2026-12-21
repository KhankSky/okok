import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Session, Task } from '../../types/domain'
import {
  aggregateStatistics,
  buildHeatmap,
  buildTrend,
  calendarDayCount,
  presetRange,
  rangeError,
  shiftDay,
  sliceLocalHours,
  statsDayKey,
} from './model'

const ms = (y: number, m: number, d: number, h = 0, minute = 0, second = 0) =>
  new Date(y, m - 1, d, h, minute, second).getTime()

function makeSession(
  id: string,
  startedAt: number,
  endedAt: number,
  extras: Partial<Session> = {},
): Session {
  const length = (endedAt - startedAt) / 1000
  return {
    id,
    startedAt,
    endedAt,
    type: 'FOCUS',
    status: 'COMPLETED',
    taskId: 'report',
    projectId: 'archive',
    taskTitle: 'Báo cáo',
    projectName: 'Dự án cũ',
    plannedDurationSeconds: Math.ceil(length),
    actualDurationSeconds: length,
    pausedDurationSeconds: 0,
    workingSegments: [{ startAt: startedAt, endAt: endedAt }],
    createdAt: endedAt,
    updatedAt: endedAt,
    ...extras,
  }
}

const task: Task = {
  id: 'report',
  title: 'Báo cáo',
  projectId: 'other-now',
  description: '',
  notes: '',
  createdAt: ms(2026, 12, 19),
  updatedAt: ms(2026, 12, 22, 1),
  completedAt: ms(2026, 12, 22, 1),
  estimatedPomodoros: 5,
  scheduledDate: '2026-12-22',
  status: 'COMPLETED',
  priority: 'P2',
}
const source = (sessions: Session[], tasks: Task[] = []) => ({ sessions, tasks, projects: [] })

afterEach(() => vi.unstubAllEnvs())

describe('T09 local calendar ranges', () => {
  it('uses Monday weeks, real month lengths, inclusive days and four trend granularities', () => {
    expect(presetRange('2026-12-21', 'week')).toEqual({ from: '2026-12-21', to: '2026-12-27' })
    expect(presetRange('2026-12-27', 'week')).toEqual({ from: '2026-12-21', to: '2026-12-27' })
    expect(presetRange('2028-02-17', 'month')).toEqual({ from: '2028-02-01', to: '2028-02-29' })
    expect(presetRange('2027-08-21', 'year')).toEqual({ from: '2027-01-01', to: '2027-12-31' })
    expect(calendarDayCount({ from: '2027-12-31', to: '2028-01-01' })).toBe(2)
    const focus = new Map([
      ['2026-12-31', 30],
      ['2027-01-01', 45],
      ['2027-01-04', 20],
    ])
    const range = { from: '2026-12-31', to: '2027-01-04' }
    expect(buildTrend(focus, range, 'day').points.map(({ seconds }) => seconds)).toEqual([
      30, 45, 0, 0, 20,
    ])
    expect(buildTrend(focus, range, 'week').points.map(({ seconds }) => seconds)).toEqual([75, 20])
    expect(buildTrend(focus, range, 'month').points.map(({ seconds }) => seconds)).toEqual([30, 65])
    expect(buildTrend(focus, range, 'year').points.map(({ seconds }) => seconds)).toEqual([30, 65])
    expect(rangeError({ from: '2026-02-29', to: '2026-03-01' }, '2026-12-27')).not.toBeNull()
    expect(rangeError({ from: '2026-12-21', to: '2026-12-22' }, '2026-12-21')).not.toBeNull()
  })

  it('includes dates with zero data and aligns the heatmap’s first column to Monday', () => {
    const range = { from: '2026-12-23', to: '2026-12-26' }
    const grid = buildHeatmap(range, '2026-12-25')
    expect(grid.cells.map(({ day, visible, weekday }) => [day, visible, weekday])).toEqual([
      ['2026-12-21', false, 0],
      ['2026-12-22', false, 1],
      ['2026-12-23', true, 2],
      ['2026-12-24', true, 3],
      ['2026-12-25', true, 4],
    ])
    const wide = buildTrend(new Map(), { from: '2025-01-01', to: '2026-12-31' }, 'day')
    expect(wide.truncated).toBe(true)
    expect(wide.points).toHaveLength(400)
  })
})

describe('T09 approved reporting rules', () => {
  it('splits active time across midnight without counting the pause and uses historical project attribution', () => {
    const focus = makeSession('cross-midnight', ms(2026, 12, 21, 23, 58), ms(2026, 12, 22, 0, 5), {
      plannedDurationSeconds: 180,
      actualDurationSeconds: 180,
      pausedDurationSeconds: 240,
      workingSegments: [
        { startAt: ms(2026, 12, 21, 23, 58), endAt: ms(2026, 12, 21, 23, 59) },
        { startAt: ms(2026, 12, 22, 0, 3), endAt: ms(2026, 12, 22, 0, 5) },
      ],
    })
    const stopped = makeSession('stopped', ms(2026, 12, 22, 0, 20), ms(2026, 12, 22, 0, 21), {
      status: 'STOPPED',
    })
    const rest = makeSession('break', ms(2026, 12, 22, 0, 5), ms(2026, 12, 22, 0, 15), {
      type: 'SHORT_BREAK',
    })
    const data = source([focus, stopped, rest], [task])
    const first = aggregateStatistics(
      data,
      { from: '2026-12-21', to: '2026-12-21' },
      '2026-12-22',
      2,
    )
    expect(first).toMatchObject({
      seconds: 60,
      completed: 0,
      stopped: 0,
      completionRate: null,
      todayCount: 1,
    })
    expect(first.secondsByHour[23]).toBe(60)
    const second = aggregateStatistics(
      data,
      { from: '2026-12-22', to: '2026-12-22' },
      '2026-12-22',
      2,
    )
    expect(second).toMatchObject({
      seconds: 180,
      completed: 1,
      stopped: 1,
      completionRate: 0.5,
      doneTasks: 1,
      projects: [{ id: 'archive', label: 'Dự án cũ', seconds: 180 }],
      tasks: [{ id: 'report', label: 'Báo cáo', estimated: 5, actual: 1 }],
    })
    expect(second.secondsByHour[0]).toBe(180)
    const whole = aggregateStatistics(
      data,
      { from: '2026-12-21', to: '2026-12-27' },
      '2026-12-22',
      2,
    )
    expect(whole).toMatchObject({
      seconds: 240,
      observedDays: 2,
      averageSeconds: 120,
      longestStreak: 1,
      currentStreak: 1,
    })
  })

  it('handles exactly-midnight completion separately from the activity and assigns fractional boundaries without minute inflation', () => {
    const midnight = ms(2026, 12, 22)
    const completed = makeSession('midnight', midnight - 59_600, midnight, {
      actualDurationSeconds: 59,
    })
    const dateRange = { from: '2026-12-21', to: '2026-12-22' }
    const totals = aggregateStatistics(source([completed]), dateRange, '2026-12-22', 1)
    expect(totals.secondsByDay.get('2026-12-21')).toBeCloseTo(59, 8)
    expect(totals.secondsByDay.get('2026-12-22')).toBeUndefined()
    expect(totals.completedByDay.get('2026-12-22')).toBe(1)
    expect(totals.goalDays).toBe(1)
  })

  it('maintains a streak over the month boundary and uses real saved results for rates', () => {
    const dates = [
      ms(2026, 12, 29, 12),
      ms(2026, 12, 30, 12),
      ms(2026, 12, 31, 12),
      ms(2027, 1, 1, 12),
    ]
    const completed = dates.map((date, index) => makeSession(`streak-${index}`, date, date + 1000))
    const stats = aggregateStatistics(
      source(completed),
      { from: '2026-12-29', to: '2027-01-02' },
      '2027-01-02',
      1,
    )
    expect(stats).toMatchObject({
      completed: 4,
      stopped: 0,
      currentStreak: 4,
      longestStreak: 4,
      goalDays: 4,
      todayCount: 0,
      completionRate: 1,
    })
    const narrow = aggregateStatistics(
      source(completed),
      { from: '2027-01-02', to: '2027-01-02' },
      '2027-01-02',
      1,
    )
    expect(narrow).toMatchObject({ completed: 0, currentStreak: 4, longestStreak: 0 })
  })
})

describe('T09 time-zone correctness', () => {
  function collect(from: string, to: string) {
    const result: Record<number, number> = {}
    sliceLocalHours(Date.parse(from), Date.parse(to), ({ hour, ms }) => {
      result[hour] = (result[hour] ?? 0) + ms / 1000
    })
    return result
  }

  it('skips the nonexistent spring-forward hour and sums the repeated fall-back hour', () => {
    vi.stubEnv('TZ', 'America/New_York')
    expect(collect('2026-03-08T01:30:00-05:00', '2026-03-08T04:30:00-04:00')).toEqual({
      1: 1800,
      3: 3600,
      4: 1800,
    })
    expect(collect('2026-11-01T00:30:00-04:00', '2026-11-01T02:30:00-05:00')).toEqual({
      0: 1800,
      1: 7200,
      2: 1800,
    })
    expect(ms(2026, 3, 9) - ms(2026, 3, 8)).toBe(23 * 3_600_000)
    expect(shiftDay('2026-03-08', 1)).toBe('2026-03-09')
  })

  it('does not charge an entire hour on a zone with a 30-minute DST jump', () => {
    vi.stubEnv('TZ', 'Australia/Lord_Howe')
    expect(collect('2026-10-04T01:45:00+10:30', '2026-10-04T03:15:00+11:00')).toEqual({
      1: 900,
      2: 1800,
      3: 900,
    })
  })
})

it('T09 deterministic 10,000-session fixture reconciles all duration and count totals', () => {
  const first = '2026-07-01'
  const last = shiftDay(first, 99)
  const records = Array.from({ length: 10_000 }, (_, index) => {
    const day = shiftDay(first, Math.floor(index / 100))
    const beginning = new Date(`${day}T08:00:00`).getTime() + (index % 100) * 75_000
    return makeSession(`run-${index}`, beginning, beginning + 60_000, {
      type: index % 10 === 0 ? 'SHORT_BREAK' : 'FOCUS',
      status: index % 4 === 0 ? 'STOPPED' : 'COMPLETED',
      taskId: index % 2 === 0 ? task.id : null,
      projectId: index % 2 === 0 ? 'old-project' : null,
    })
  })

  const start = performance.now()
  const metrics = aggregateStatistics(source(records, [task]), { from: first, to: last }, last, 8)
  const elapsed = performance.now() - start
  expect(metrics.seconds).toBe(540_000)
  expect(metrics.secondsByDay.size).toBe(100)
  expect(metrics.completed).toBe(7000)
  expect(metrics.stopped).toBe(2000)
  expect(metrics.averageSeconds).toBe(5400)
  expect(metrics.goalDays).toBe(100)
  expect(metrics.currentStreak).toBe(100)
  expect(metrics.longestStreak).toBe(100)
  expect(metrics.projects.reduce((sum, project) => sum + project.seconds, 0)).toBe(540_000)
  expect(metrics.secondsByHour.reduce((sum, hour) => sum + hour, 0)).toBe(540_000)
  expect(statsDayKey(records[0]!.startedAt)).toBe(first)
  console.info(
    `T09 aggregation, 10,000 deterministic sessions: ${elapsed.toFixed(1)} ms (test environment)`,
  )
})
