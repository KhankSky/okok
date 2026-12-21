import { createDefaultSettings } from '../../constants/defaults'
import { ACTIVE_SLOT, type FocusFlowDatabase } from '../../database'
import { backupEnvelope, BackupError, type BackupData, validateBackup } from './format'

export class ActiveSessionBackupError extends BackupError {
  constructor() {
    super('Hãy kết thúc hoặc đặt lại phiên tập trung trước khi tiếp tục.')
    this.name = 'ActiveSessionBackupError'
  }
}

async function requireIdle(db: FocusFlowDatabase) {
  if (await db.activeSession.get(ACTIVE_SLOT)) throw new ActiveSessionBackupError()
}

export async function createBackup(db: FocusFlowDatabase, now = Date.now()): Promise<BackupData> {
  return db.transaction(
    'r',
    [db.projects, db.tasks, db.sessions, db.settings, db.activeSession],
    async () => {
      await requireIdle(db)
      const [projects, tasks, sessions, savedSettings] = await Promise.all([
        db.projects.toArray(),
        db.tasks.toArray(),
        db.sessions.toArray(),
        db.settings.get('settings'),
      ])
      const current = savedSettings ?? createDefaultSettings(now)
      return backupEnvelope(
        {
          projects,
          tasks,
          sessions,
          settings: {
            ...current,
            lastBackupAt: now,
            updatedAt: Math.max(now, current.updatedAt),
          },
        },
        now,
      )
    },
  )
}

export async function recordBackupCreated(db: FocusFlowDatabase, at: number): Promise<void> {
  await db.transaction('rw', db.settings, async () => {
    const current = (await db.settings.get('settings')) ?? createDefaultSettings(at)
    await db.settings.put({
      ...current,
      lastBackupAt: Math.max(at, current.lastBackupAt ?? 0),
      updatedAt: Math.max(at, current.updatedAt),
    })
  })
}

export async function restoreBackup(db: FocusFlowDatabase, candidate: unknown): Promise<void> {
  // Revalidate when action executes, not only while building a UI preview.
  const parsed = validateBackup(candidate)
  await db.transaction(
    'rw',
    [db.projects, db.tasks, db.sessions, db.activeSession, db.settings],
    async () => {
      await requireIdle(db)
      await db.tasks.clear()
      await db.sessions.clear()
      await db.projects.clear()
      await db.activeSession.clear()
      await db.settings.clear()
      await db.projects.bulkAdd(parsed.projects)
      await db.tasks.bulkAdd(parsed.tasks)
      await db.sessions.bulkAdd(parsed.sessions)
      await db.settings.add(parsed.settings)
    },
  )
}

export async function resetAllData(db: FocusFlowDatabase) {
  await db.transaction(
    'rw',
    [db.projects, db.tasks, db.sessions, db.activeSession, db.settings],
    async () => {
      await requireIdle(db)
      await db.tasks.clear()
      await db.sessions.clear()
      await db.projects.clear()
      await db.activeSession.clear()
      await db.settings.clear()
    },
  )
}
