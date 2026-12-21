import { describe, expect, it } from 'vitest'
import type { Project, Session, Task } from '../../types/domain'
import { formatFocusTime, localDay, projectCounts, smartTaskLists, summarizeDay } from './model'

const today = localDay(new Date(2026, 11, 21, 13).getTime())

function task(id: string, patch: Partial<Task> = {}): Task {
  return {
    id,
    title: id,
    projectId: null,
    description: '',
    notes: '',
    priority: 'P4',
    estimatedPomodoros: 0,
    scheduledDate: null,
    status: 'OPEN',
    completedAt: null,
    createdAt: 1,
    updatedAt: 1,
    ...patch,
  }
}

function session(id: string, patch: Partial<Session>): Session {
  return {
    id,
    type: 'FOCUS',
    status: 'COMPLETED',
    taskId: null,
    projectId: null,
    taskTitle: null,
    projectName: null,
    startedAt: today.start,
    endedAt: today.start + 60_000,
    plannedDurationSeconds: 1500,
    actualDurationSeconds: 60,
    pausedDurationSeconds: 0,
    workingSegments: [{ startAt: today.start, endAt: today.start + 60_000 }],
    createdAt: today.start,
    updatedAt: today.start,
    ...patch,
  }
}

const archived: Project = {
  id: 'archive',
  name: 'Đã lưu trữ',
  color: '#FF726D',
  icon: 'folder',
  description: '',
  archivedAt: 4,
  createdAt: 1,
  updatedAt: 4,
}

describe('dashboard calendar and summaries', () => {
  it('keeps pending lists to real dated/open tasks and uses tomorrow through day seven', () => {
    expect(today).toMatchObject({
      key: '2026-12-21',
      tomorrow: '2026-12-22',
      seventh: '2026-12-28',
    })
    const lists = smartTaskLists(
      [
        task('inbox'),
        task('old', { scheduledDate: '2026-12-20' }),
        task('today', { scheduledDate: '2026-12-21' }),
        task('tomorrow', { scheduledDate: '2026-12-22' }),
        task('seventh', { scheduledDate: '2026-12-28' }),
        task('eighth', { scheduledDate: '2026-12-29' }),
        task('archived', { projectId: archived.id, scheduledDate: '2026-12-21' }),
        task('done', {
          status: 'COMPLETED',
          completedAt: today.start,
          scheduledDate: '2026-12-21',
        }),
        task('done-archived', {
          status: 'COMPLETED',
          projectId: archived.id,
          completedAt: today.start + 1,
        }),
      ],
      [archived],
      today,
    )
    const actual = Object.fromEntries(
      Object.entries(lists).map(([key, value]) => [key, value.map(({ id }) => id)]),
    )
    expect(actual).toEqual({
      today: ['today'],
      inbox: ['inbox'],
      tomorrow: ['tomorrow'],
      'next-seven': ['tomorrow', 'seventh'],
      overdue: ['old'],
      completed: ['done-archived', 'done'],
    })
  })

  it('allocates only working segments across midnight and counts completions at the end boundary', () => {
    const rows = [
      session('midnight', {
        startedAt: today.start - 60_000,
        endedAt: today.start,
        workingSegments: [{ startAt: today.start - 60_000, endAt: today.start }],
      }),
      session('cross-midnight', {
        startedAt: today.start - 120_000,
        endedAt: today.start + 120_000,
        actualDurationSeconds: 120,
        pausedDurationSeconds: 120,
        workingSegments: [
          { startAt: today.start - 120_000, endAt: today.start - 60_000 },
          { startAt: today.start + 60_000, endAt: today.start + 120_000 },
        ],
      }),
      session('stopped', { status: 'STOPPED' }),
      session('break', { type: 'SHORT_BREAK' }),
      session('tomorrow', {
        startedAt: today.end,
        endedAt: today.end + 60_000,
        workingSegments: [{ startAt: today.end, endAt: today.end + 60_000 }],
      }),
    ]
    expect(
      summarizeDay(
        [
          task('done-exact-start', { status: 'COMPLETED', completedAt: today.start }),
          task('done-exact-end', { status: 'COMPLETED', completedAt: today.end }),
        ],
        rows,
        today,
      ),
    ).toEqual({ focusMs: 120_000, pomodoros: 2, finishedTasks: 1 })
  })

  it('uses persisted durations and keeps project progress discoverable after archive', () => {
    const reduced = session('fractional', {
      endedAt: today.start + 59_900,
      actualDurationSeconds: 59,
      workingSegments: [{ startAt: today.start, endAt: today.start + 59_900 }],
    })
    expect(summarizeDay([], [reduced], today).focusMs).toBe(59_000)
    expect(formatFocusTime(59_000)).toBe('59 giây')
    expect(formatFocusTime(3_660_000)).toBe('1 giờ 1 phút')
    expect(
      projectCounts([
        task('a', { projectId: archived.id }),
        task('b', { projectId: archived.id, status: 'COMPLETED', completedAt: today.start }),
        task('no-project'),
      ]).get(archived.id),
    ).toEqual({ total: 2, done: 1 })
  })
})
