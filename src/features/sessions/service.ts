import { liveQuery } from 'dexie'
import { type FocusFlowDatabase, type FocusFlowRepositories } from '../../database'
import type { Session } from '../../types/domain'
import { reviseSession, type SessionEdit } from './model'

export class StaleSessionError extends Error {
  constructor() {
    super('Phiên đã được thay đổi hoặc xóa ở nơi khác. Mở lại lịch sử rồi thử lại.')
    this.name = 'StaleSessionError'
  }
}

/** Reuse the durable log. This service never creates a history row or modifies a timer slot. */
export function createSessionHistoryService(
  db: FocusFlowDatabase,
  repositories: FocusFlowRepositories,
  now: () => number = Date.now,
) {
  async function currentRecord(expected: Pick<Session, 'id' | 'updatedAt'>) {
    const current = await repositories.sessions.get(expected.id)
    if (!current || current.updatedAt !== expected.updatedAt) throw new StaleSessionError()
    return current
  }

  return {
    observe: () =>
      liveQuery(async () => {
        const [sessions, tasks, projects] = await Promise.all([
          repositories.sessions.list(),
          repositories.tasks.list(),
          repositories.projects.list(),
        ])
        return { sessions, tasks, projects }
      }),
    async edit(expected: Pick<Session, 'id' | 'updatedAt'>, edit: SessionEdit) {
      return db.transaction('rw', [db.sessions, db.activeSession], async () => {
        const current = await currentRecord(expected)
        const next = reviseSession(current, edit, now())
        if (next !== current) await repositories.sessions.save(next)
        return next
      })
    },
    async delete(expected: Pick<Session, 'id' | 'updatedAt'>) {
      return db.transaction('rw', db.sessions, async () => {
        await currentRecord(expected)
        await repositories.sessions.delete(expected.id)
      })
    },
  }
}

export type SessionHistoryService = ReturnType<typeof createSessionHistoryService>
