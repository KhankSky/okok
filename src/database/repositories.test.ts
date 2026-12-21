import Dexie from 'dexie'
import { afterEach, describe, expect, it } from 'vitest'
import { createDefaultSettings } from '../constants/defaults'
import type { ActiveSession, Project, Session, Task } from '../types/domain'
import { createRepositories, DataValidationError, FocusFlowDatabase } from './index'
import { DATABASE_VERSION, schemaV1 } from './schema'

const databases = new Map<string, Set<Dexie>>()
let sequence = 0

function openDatabase() {
  const name = `focusflow-t03-${++sequence}`
  const db = new FocusFlowDatabase(name)
  databases.set(name, new Set([db]))
  return { db, name, repos: createRepositories(db, { now: () => 100_000 }) }
}

function reopen(name: string) {
  const db = new FocusFlowDatabase(name)
  databases.get(name)?.add(db)
  return { db, repos: createRepositories(db, { now: () => 100_000 }) }
}

afterEach(async () => {
  for (const [name, instances] of databases) {
    for (const instance of instances) instance.close()
    await Dexie.delete(name)
  }
  databases.clear()
})

const project: Project = {
  id: 'project',
  name: 'Đồ án',
  description: '',
  color: '#FF625F',
  icon: 'book',
  archivedAt: null,
  createdAt: 1_000,
  updatedAt: 1_000,
}

const task: Task = {
  id: 'task',
  projectId: project.id,
  title: 'Viết báo cáo',
  description: '',
  notes: 'Ghi chú tiếng Việt',
  priority: 'P2',
  estimatedPomodoros: 2,
  scheduledDate: '2026-12-21',
  status: 'OPEN',
  completedAt: null,
  createdAt: 2_000,
  updatedAt: 2_000,
}

function session(id = 'focus-1', overrides: Partial<Session> = {}): Session {
  return {
    id,
    type: 'FOCUS',
    status: 'STOPPED',
    taskId: task.id,
    projectId: project.id,
    taskTitle: task.title,
    projectName: project.name,
    startedAt: 10_000,
    endedAt: 22_500,
    plannedDurationSeconds: 25 * 60,
    actualDurationSeconds: 10,
    pausedDurationSeconds: 2,
    workingSegments: [
      { startAt: 10_000, endAt: 15_000 },
      { startAt: 17_500, endAt: 22_500 },
    ],
    createdAt: 22_500,
    updatedAt: 22_500,
    ...overrides,
  }
}

function active(id = 'focus-1', overrides: Partial<ActiveSession> = {}): ActiveSession {
  const base = createDefaultSettings(10_000)
  return {
    id,
    type: 'FOCUS',
    state: 'RUNNING',
    taskId: task.id,
    projectId: project.id,
    taskTitle: task.title,
    projectName: project.name,
    completedFocusInCycle: 0,
    startedAt: 10_000,
    expectedEndAt: 10_000 + 25 * 60_000,
    pausedAt: null,
    segmentStartedAt: 10_000,
    accumulatedPausedMs: 0,
    remainingMs: 25 * 60_000,
    configuration: {
      focusDurationSeconds: base.focusDurationSeconds,
      shortBreakDurationSeconds: base.shortBreakDurationSeconds,
      longBreakDurationSeconds: base.longBreakDurationSeconds,
      longBreakInterval: base.longBreakInterval,
      autoStartFocus: base.autoStartFocus,
      autoStartBreak: base.autoStartBreak,
    },
    workingSegments: [],
    revision: 0,
    updatedAt: 10_000,
    ...overrides,
  }
}

const firstGuard = { id: 'focus-1', revision: 0 }

describe('T03 Dexie repositories', () => {
  it('creates and updates persisted entities across connection reloads', async () => {
    const { db, name, repos } = openDatabase()

    await repos.projects.save(project)
    await repos.tasks.save(task)
    await repos.sessions.save(session())
    await repos.settings.save(createDefaultSettings(1_000))
    await repos.projects.save({ ...project, archivedAt: 3_000, updatedAt: 3_000 })
    await repos.tasks.save({
      ...task,
      status: 'COMPLETED',
      completedAt: 3_100,
      updatedAt: 3_100,
    })
    await repos.sessions.save(session('focus-1', { updatedAt: 23_000 }))
    db.close()

    const { repos: persisted } = reopen(name)
    expect(await persisted.projects.list()).toEqual([
      { ...project, archivedAt: 3_000, updatedAt: 3_000 },
    ])
    expect(await persisted.tasks.get(task.id)).toMatchObject({
      status: 'COMPLETED',
      notes: 'Ghi chú tiếng Việt',
    })
    expect(await persisted.tasks.listByProject(project.id)).toHaveLength(1)
    expect(await persisted.sessions.get('focus-1')).toMatchObject({ updatedAt: 23_000 })
    expect(await persisted.settings.get()).toMatchObject({ dailyGoal: 8 })
    await persisted.sessions.delete('focus-1')
    expect(await persisted.sessions.list()).toEqual([])
  })

  it('rejects invalid data, impossible dates, and orphan live task references', async () => {
    const { repos } = openDatabase()
    await expect(repos.projects.save({ ...project, name: ' ' })).rejects.toBeInstanceOf(
      DataValidationError,
    )
    await expect(repos.tasks.save(task)).rejects.toMatchObject({ field: 'projectId' })

    await repos.projects.save(project)
    await expect(repos.tasks.save({ ...task, scheduledDate: '2026-02-30' })).rejects.toMatchObject({
      field: 'scheduledDate',
    })
    await expect(
      repos.sessions.save(session('bad-stats', { actualDurationSeconds: 999 })),
    ).rejects.toMatchObject({
      field: 'actualDurationSeconds',
    })
    await expect(
      repos.settings.save({ ...createDefaultSettings(1_000), soundVolume: Number.NaN }),
    ).rejects.toMatchObject({ field: 'soundVolume' })
    expect(await repos.tasks.list()).toEqual([])
    expect(await repos.sessions.list()).toEqual([])
  })

  it('detaches live tasks and preserves historical and active labels when a project/task is deleted', async () => {
    const { repos } = openDatabase()
    await repos.projects.save(project)
    await repos.tasks.save(task)
    const historical = session('old-focus')
    await repos.sessions.save(historical)
    await repos.timer.replaceActive(null, active())
    await repos.projects.delete(project.id)

    expect(await repos.projects.get(project.id)).toBeUndefined()
    expect(await repos.tasks.listByProject(project.id)).toEqual([])
    expect(await repos.tasks.listByProject(null)).toEqual([
      { ...task, projectId: null, updatedAt: 100_000 },
    ])
    await repos.tasks.delete(task.id)
    expect(await repos.tasks.get(task.id)).toBeUndefined()
    expect(await repos.sessions.get('old-focus')).toEqual(historical)
    expect(await repos.timer.getActive()).toMatchObject({
      taskId: task.id,
      taskTitle: task.title,
      projectId: project.id,
      projectName: project.name,
    })
  })

  it('queries overlapping windows with exclusive boundaries and nullable references', async () => {
    const { repos } = openDatabase()
    const atBoundary = session('boundary')
    const unassigned = session('quick', {
      projectId: null,
      taskId: null,
      taskTitle: null,
      projectName: null,
    })
    await repos.sessions.save(atBoundary)
    await repos.sessions.save(unassigned)
    expect(await repos.sessions.query({ endedAfter: 22_500 })).toEqual([])
    expect(await repos.sessions.query({ startedBefore: 10_000 })).toEqual([])
    expect(await repos.sessions.query({ endedAfter: 21_000, startedBefore: 11_000 })).toHaveLength(
      2,
    )
    expect(await repos.sessions.query({ taskId: null })).toEqual([unassigned])
    expect(await repos.sessions.query({ projectId: null })).toEqual([unassigned])
    expect(await repos.sessions.query({ taskId: task.id, projectId: 'other' })).toEqual([])
  })

  it('rolls forward v1 records and adds indexes without losing Vietnamese text or timing', async () => {
    const name = `focusflow-t03-${++sequence}`
    const initial = new Dexie(name)
    databases.set(name, new Set([initial]))
    initial.version(1).stores(schemaV1)

    const oldTask: Partial<Task> = { ...task }
    const oldSettings = { ...createDefaultSettings(1_000) }
    Reflect.deleteProperty(oldTask, 'notes')
    Reflect.deleteProperty(oldSettings, 'lastBackupAt')
    await initial.table('projects').add(project)
    await initial.table('tasks').add(oldTask)
    await initial.table('sessions').add(session())
    await initial.table('settings').add(oldSettings)
    initial.close()

    const { db, repos } = reopen(name)
    await db.open()
    expect(db.verno).toBe(DATABASE_VERSION)
    expect(await repos.projects.get(project.id)).toEqual(project)
    expect(await repos.tasks.get(task.id)).toEqual({ ...task, notes: '' })
    expect(await repos.sessions.get('focus-1')).toEqual(session())
    expect(await repos.settings.get()).toMatchObject({
      lastBackupAt: null,
      focusDurationSeconds: 1_500,
    })
    expect(
      await db.tasks.where('[status+scheduledDate]').equals(['OPEN', '2026-12-21']).count(),
    ).toBe(1)
  })
})

describe('T03 single active slot and atomic finalization', () => {
  it('allows only one concurrent claim and rejects stale readers across connections', async () => {
    const { name, repos: first } = openDatabase()
    const { repos: second } = reopen(name)
    const claims = await Promise.all([
      first.timer.replaceActive(null, active('first')),
      second.timer.replaceActive(null, active('second')),
    ])
    expect(claims.sort()).toEqual(['applied', 'conflict'])
    const current = await first.timer.getActive()
    expect(current).toBeDefined()
    if (!current) throw new Error('The winner must persist a record')
    const guard = { id: current.id, revision: current.revision }

    expect(
      await second.timer.replaceActive(guard, {
        ...current,
        revision: 1,
        updatedAt: 10_500,
      }),
    ).toBe('applied')
    expect(await first.timer.replaceActive(guard, null)).toBe('conflict')
    expect(await first.timer.getActive()).toMatchObject({ id: current.id, revision: 1 })
  })

  it('persists just one completed session and next active slot after duplicate finalization', async () => {
    const { name, repos: first } = openDatabase()
    const { repos: second } = reopen(name)
    expect(await first.timer.replaceActive(null, active())).toBe('applied')
    const finished = session('focus-1', { status: 'COMPLETED' })
    const next = active('break-1', {
      type: 'SHORT_BREAK',
      startedAt: 22_500,
      expectedEndAt: 322_500,
      segmentStartedAt: 22_500,
      remainingMs: 300_000,
      completedFocusInCycle: 1,
      updatedAt: 22_500,
    })
    const results = await Promise.all([
      first.timer.finalize(firstGuard, finished, next, 1),
      second.timer.finalize(firstGuard, finished, next, 1),
    ])
    expect(results.sort()).toEqual(['already_finalized', 'applied'])
    expect(await first.sessions.list()).toEqual([finished])
    expect(await second.timer.getActive()).toEqual(next)
    expect(await second.settings.get()).toMatchObject({ completedFocusInCycle: 1 })
    await first.settings.save({ ...createDefaultSettings(100_001), dailyGoal: 10 })
    expect(await second.settings.get()).toMatchObject({ completedFocusInCycle: 1, dailyGoal: 10 })
  })

  it('rejects an empty-slot start based on a stale cycle from before another tab finalized', async () => {
    const { name, repos: first } = openDatabase()
    const { repos: second } = reopen(name)
    expect((await second.settings.get())?.completedFocusInCycle ?? 0).toBe(0)
    expect(await first.timer.replaceActive(null, active())).toBe('applied')
    expect(
      await first.timer.finalize(firstGuard, session('focus-1', { status: 'COMPLETED' }), null, 1),
    ).toBe('applied')
    expect(await second.timer.getActive()).toBeUndefined()
    expect(await second.timer.replaceActive(null, active('stale-run'))).toBe('conflict')
    expect(
      await second.timer.replaceActive(null, active('current-run', { completedFocusInCycle: 1 })),
    ).toBe('applied')
    expect(await first.timer.getActive()).toMatchObject({
      id: 'current-run',
      completedFocusInCycle: 1,
    })
  })

  it('rolls back the session insertion and active-slot clear when the last write fails', async () => {
    const { db, repos } = openDatabase()
    await repos.timer.replaceActive(null, active())
    db.settings.hook('creating', () => {
      throw new Error('test transaction interruption')
    })

    await expect(repos.timer.finalize(firstGuard, session(), null, 0)).rejects.toThrow(
      'test transaction interruption',
    )
    expect(await repos.timer.getActive()).toEqual(active())
    expect(await repos.sessions.list()).toEqual([])
    expect(await repos.settings.get()).toBeUndefined()
  })
})
