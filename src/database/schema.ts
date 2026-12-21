import Dexie, { type Table } from 'dexie'
import type { ActiveSession, Project, Session, Settings, Task } from '../types/domain'

export const DATABASE_NAME = 'focusflow'
export const DATABASE_VERSION = 2
export const ACTIVE_SLOT = 'active' as const
export type ActiveSessionRow = ActiveSession & { slot: typeof ACTIVE_SLOT }

export const schemaV1 = {
  projects: 'id, createdAt, archivedAt',
  tasks: 'id, projectId, status, scheduledDate, completedAt',
  sessions: 'id, taskId, projectId, startedAt, endedAt',
  activeSession: 'slot, &id',
  settings: 'id',
} as const

const schemaV2 = {
  projects: 'id, createdAt, archivedAt',
  tasks: 'id, projectId, status, scheduledDate, completedAt, [status+scheduledDate]',
  sessions: 'id, taskId, projectId, startedAt, endedAt, [type+startedAt]',
  activeSession: 'slot, &id',
  settings: 'id',
}

export class FocusFlowDatabase extends Dexie {
  declare readonly projects: Table<Project, string>
  declare readonly tasks: Table<Task, string>
  declare readonly sessions: Table<Session, string>
  declare readonly activeSession: Table<ActiveSessionRow, typeof ACTIVE_SLOT>
  declare readonly settings: Table<Settings, 'settings'>

  constructor(name = DATABASE_NAME) {
    super(name)
    this.version(1).stores(schemaV1)
    this.version(DATABASE_VERSION)
      .stores(schemaV2)
      .upgrade(async (transaction) => {
        // v1 lacked optional notes and the last-backup marker. Keep all existing
        // data and session timing intact. New indexes are built by IndexedDB.
        await transaction
          .table<Partial<Task>>('tasks')
          .toCollection()
          .modify((task) => {
            if (task.notes === undefined) task.notes = ''
          })
        await transaction
          .table<Partial<Settings>>('settings')
          .toCollection()
          .modify((settings) => {
            if (settings.lastBackupAt === undefined) settings.lastBackupAt = null
          })
      })
  }
}

export function activeFromRow(row: ActiveSessionRow | undefined): ActiveSession | undefined {
  if (!row) return undefined
  const { slot, ...active } = row
  return slot === ACTIVE_SLOT ? active : undefined
}

export function rowFromActive(active: ActiveSession): ActiveSessionRow {
  return { ...active, slot: ACTIVE_SLOT }
}
