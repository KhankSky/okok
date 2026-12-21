import { afterEach, describe, expect, it } from 'vitest'
import { createDefaultSettings } from '../../constants/defaults'
import { createRepositories, FocusFlowDatabase } from '../../database'
import type { ActiveSession, Project, Session, Task } from '../../types/domain'
import { preferencesOf } from '../settings/preferences'
import { encodeCsvCell, exportFocusCsv } from './csv'
import { MAX_BACKUP_BYTES, parseBackup, readBackupFile, serializeBackup } from './format'
import {
  ActiveSessionBackupError,
  createBackup,
  recordBackupCreated,
  resetAllData,
  restoreBackup,
} from './service'

const opened: FocusFlowDatabase[] = []
let number = 0

function database() {
  const db = new FocusFlowDatabase(`focusflow-backup-test-${++number}`)
  opened.push(db)
  return { db, repos: createRepositories(db, { now: () => 100_000 }) }
}

afterEach(async () => {
  for (const db of opened) {
    db.close()
    await db.delete()
  }
  opened.length = 0
})

const project: Project = {
  id: 'project-a',
  name: 'Đồ án của tôi',
  icon: 'graduation',
  color: '#FF726D',
  description: 'Có tiếng Việt',
  createdAt: 1_000,
  updatedAt: 1_000,
  archivedAt: null,
}
const task: Task = {
  id: 'task-a',
  projectId: project.id,
  title: 'Viết tài liệu',
  description: '',
  notes: 'Kiểm thử xem trước',
  priority: 'P1',
  status: 'OPEN',
  scheduledDate: '2026-12-21',
  completedAt: null,
  estimatedPomodoros: 2,
  createdAt: 1_000,
  updatedAt: 1_000,
}
const historical: Session = {
  id: 'saved-session',
  type: 'FOCUS',
  status: 'COMPLETED',
  taskId: 'deleted-task',
  projectId: 'deleted-project',
  taskTitle: 'Việc đã xóa',
  projectName: 'Dự án đã xóa',
  startedAt: 1000,
  endedAt: 4000,
  plannedDurationSeconds: 2,
  actualDurationSeconds: 2,
  pausedDurationSeconds: 1,
  workingSegments: [
    { startAt: 1000, endAt: 2000 },
    { startAt: 3000, endAt: 4000 },
  ],
  createdAt: 4000,
  updatedAt: 4000,
}
const at = 950_000

describe('T10 JSON backups', () => {
  it('round-trips complete persistent data including old references and cycle, then resets transactionally', async () => {
    const first = database()
    await first.repos.projects.save(project)
    await first.repos.tasks.save(task)
    await first.repos.sessions.save(historical)
    await first.repos.settings.save({
      ...createDefaultSettings(5000),
      completedFocusInCycle: 3,
      dailyGoal: 9,
    })

    const json = serializeBackup(await createBackup(first.db, at))
    const preview = parseBackup('\uFEFF' + json)
    expect(preview).toMatchObject({
      schemaVersion: 1,
      activeSession: null,
      projects: [project],
      tasks: [task],
      sessions: [historical],
      settings: { completedFocusInCycle: 3, dailyGoal: 9, lastBackupAt: at },
    })
    expect((await first.repos.settings.get())?.lastBackupAt).toBeNull()
    await recordBackupCreated(first.db, at)
    await recordBackupCreated(first.db, at - 1)
    expect((await first.repos.settings.get())?.lastBackupAt).toBe(at)

    const second = database()
    await second.repos.projects.save({ ...project, id: 'replaced' })
    await restoreBackup(second.db, preview)
    expect(await second.repos.projects.list()).toEqual([project])
    expect(await second.repos.tasks.list()).toEqual([task])
    expect(await second.repos.sessions.list()).toEqual([historical])
    expect(await second.repos.settings.get()).toEqual(preview.settings)
    expect(await second.repos.timer.getActive()).toBeUndefined()
    await resetAllData(second.db)
    expect(await second.repos.projects.list()).toEqual([])
    expect(await second.repos.tasks.list()).toEqual([])
    expect(await second.repos.sessions.list()).toEqual([])
    expect(await second.repos.settings.get()).toBeUndefined()
  })

  it('rejects invalid backups before modifying existing data', async () => {
    const { db, repos } = database()
    await repos.projects.save(project)
    await repos.tasks.save(task)
    const valid = await createBackup(db, at)
    const invalidCases = [
      { ...valid, schemaVersion: 2 },
      { ...valid, exportedAt: '2026-02-30T12:00:00.000Z' },
      { ...valid, activeSession: {} },
      { ...valid, projects: [project, project] },
      { ...valid, tasks: [{ ...task, scheduledDate: '2027-02-30' }] },
      { ...valid, tasks: [{ ...task, projectId: 'missing' }] },
      { ...valid, settings: { ...valid.settings, soundVolume: 2 } },
      { ...valid, sessions: [{ ...historical, workingSegments: [{ startAt: 2, endAt: 1 }] }] },
      JSON.parse(JSON.stringify(valid).replace('"icon":', '"__proto__":{},"icon":')),
    ]
    for (const invalid of invalidCases) {
      await expect(restoreBackup(db, invalid)).rejects.toThrow()
    }
    expect(await repos.projects.list()).toEqual([project])
    expect(await repos.tasks.list()).toEqual([task])
    expect(await repos.sessions.list()).toEqual([])
    expect(() => parseBackup('{ invalid json ]')).toThrow('JSON')
  })

  it('checks byte bounds before reading a file and rejects non-UTF-8', async () => {
    const tooBig = {
      size: MAX_BACKUP_BYTES + 1,
      arrayBuffer: () => {
        throw new Error('must not read')
      },
    } as unknown as File
    await expect(readBackupFile(tooBig)).rejects.toThrow('16 MiB')
    const invalidUtf8 = {
      size: 1,
      arrayBuffer: async () => new Uint8Array([0xff]).buffer,
    } as unknown as File
    await expect(readBackupFile(invalidUtf8)).rejects.toThrow('UTF-8')
  })

  it('rolls back cleared current data if a later store write fails', async () => {
    const { db, repos } = database()
    await repos.projects.save(project)
    await repos.tasks.save(task)
    await repos.sessions.save(historical)
    const valid = await createBackup(db, at)
    db.settings.hook('creating', () => {
      throw new Error('simulated restore write failure')
    })

    await expect(
      restoreBackup(db, { ...valid, projects: [], tasks: [], sessions: [] }),
    ).rejects.toThrow('simulated restore write failure')
    expect(await repos.projects.list()).toEqual([project])
    expect(await repos.tasks.list()).toEqual([task])
    expect(await repos.sessions.list()).toEqual([historical])
  })

  it.each(['RUNNING', 'PAUSED'] as const)(
    'keeps a %s active session safe from export, restore and reset',
    async (state) => {
      const { db, repos } = database()
      await repos.projects.save(project)
      const valid = await createBackup(db, at)
      const active: ActiveSession = {
        id: 'running',
        state,
        type: 'FOCUS',
        taskId: null,
        taskTitle: null,
        projectId: null,
        projectName: null,
        completedFocusInCycle: 0,
        startedAt: 10_000,
        expectedEndAt: state === 'RUNNING' ? 70_000 : null,
        pausedAt: state === 'PAUSED' ? 10_500 : null,
        segmentStartedAt: state === 'RUNNING' ? 10_000 : null,
        accumulatedPausedMs: 0,
        remainingMs: 60_000,
        workingSegments: [],
        revision: 0,
        updatedAt: 10_500,
        configuration: preferencesOf(createDefaultSettings(10_000)),
      }
      expect(await repos.timer.replaceActive(null, active)).toBe('applied')
      await expect(createBackup(db, at)).rejects.toBeInstanceOf(ActiveSessionBackupError)
      await expect(restoreBackup(db, valid)).rejects.toBeInstanceOf(ActiveSessionBackupError)
      await expect(resetAllData(db)).rejects.toBeInstanceOf(ActiveSessionBackupError)
      expect(await repos.timer.getActive()).toEqual(active)
      expect(await repos.projects.list()).toEqual([project])
    },
  )
})

describe('T10 spreadsheet-safe CSV', () => {
  it.each(['=2+2', ' =2+2', '\t+2', '\n@SUM(A1)', '\u200b-2', '  ＝2+2', '\tplain'] as const)(
    'neutralizes a formula or leading control before quoting %j',
    (string) => expect(encodeCsvCell(string)).toBe(`"'${string}"`),
  )

  it('includes UTF-8 BOM, preserves Vietnamese/quotes, and skips breaks', () => {
    const report = exportFocusCsv([
      { ...historical, taskTitle: 'Báo cáo, "Đối chứng"', projectName: '  =1+1' },
      { ...historical, id: 'early-stop', status: 'STOPPED' },
      { ...historical, id: 'skip-break', type: 'SHORT_BREAK' },
    ])
    expect(report.charCodeAt(0)).toBe(0xfeff)
    expect(report).toContain('"Báo cáo, ""Đối chứng"""')
    expect(report).toContain(`"'  =1+1"`)
    expect(report).toContain('"Dừng sớm"')
    expect(report).not.toContain('skip-break')
    expect(report.endsWith('\r\n')).toBe(true)
  })
})
