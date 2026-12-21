import { createDefaultSettings } from '../constants/defaults'
import type { ActiveSession, EpochMs, Project, Session, Settings, Task } from '../types/domain'
import type {
  ActiveSessionGuard,
  ProjectRepository,
  SessionQuery,
  SessionRepository,
  SettingsRepository,
  TaskRepository,
  TimerRepository,
} from './contracts'
import { ACTIVE_SLOT, activeFromRow, FocusFlowDatabase, rowFromActive } from './schema'
import {
  DataValidationError,
  validateActiveSession,
  validateProject,
  validateSession,
  validateSettings,
  validateTask,
} from './validation'

export interface FocusFlowRepositories {
  projects: ProjectRepository
  tasks: TaskRepository
  sessions: SessionRepository
  settings: SettingsRepository
  timer: TimerRepository
}

interface RepositoryOptions {
  now?: () => EpochMs
}

function sortByCreated<T extends { id: string; createdAt: number }>(items: T[]): T[] {
  return items.sort(
    (first, second) => second.createdAt - first.createdAt || first.id.localeCompare(second.id),
  )
}

function sortSessions(items: Session[]): Session[] {
  return items.sort(
    (first, second) => second.startedAt - first.startedAt || first.id.localeCompare(second.id),
  )
}

function guardMatches(
  current: ActiveSession | undefined,
  expected: ActiveSessionGuard | null,
): boolean {
  return expected === null
    ? current === undefined
    : current?.id === expected.id && current.revision === expected.revision
}

function contextSafeRevision(current: ActiveSession | undefined, next: ActiveSession): void {
  if (current?.id === next.id && next.revision !== current.revision + 1) {
    throw new DataValidationError('revision')
  }
}

/** All writes go through an IndexedDB transaction when they span stores or require compare-and-set. */
export function createRepositories(
  db: FocusFlowDatabase,
  { now = Date.now }: RepositoryOptions = {},
): FocusFlowRepositories {
  const projects: ProjectRepository = {
    get: (id) => db.projects.get(id),
    list: async () => sortByCreated<Project>(await db.projects.toArray()),
    async save(project) {
      validateProject(project)
      await db.projects.put(project)
    },
    async delete(id) {
      // Unassign live tasks. Finished sessions and active timers deliberately retain
      // their original attribution and names as historical snapshots.
      await db.transaction('rw', [db.projects, db.tasks], async () => {
        const deletedAt = now()
        await db.tasks
          .where('projectId')
          .equals(id)
          .modify((task) => {
            task.projectId = null
            task.updatedAt = Math.max(task.updatedAt, deletedAt)
          })
        await db.projects.delete(id)
      })
    },
  }

  const tasks: TaskRepository = {
    get: (id) => db.tasks.get(id),
    list: async () => sortByCreated<Task>(await db.tasks.toArray()),
    async listByProject(projectId) {
      // null is not an IndexedDB index key.
      const rows =
        projectId === null
          ? await db.tasks.filter((task) => task.projectId === null).toArray()
          : await db.tasks.where('projectId').equals(projectId).toArray()
      return sortByCreated(rows)
    },
    async save(task) {
      validateTask(task)
      await db.transaction('rw', [db.tasks, db.projects], async () => {
        if (task.projectId !== null && !(await db.projects.get(task.projectId))) {
          throw new DataValidationError('projectId')
        }
        await db.tasks.put(task)
      })
    },
    async delete(id) {
      // Links and title copies on session records remain available after deletion.
      await db.tasks.delete(id)
    },
  }

  const sessions: SessionRepository = {
    get: (id) => db.sessions.get(id),
    list: async () => sortSessions(await db.sessions.toArray()),
    async query(filter: SessionQuery) {
      const candidate =
        typeof filter.taskId === 'string'
          ? db.sessions.where('taskId').equals(filter.taskId)
          : typeof filter.projectId === 'string'
            ? db.sessions.where('projectId').equals(filter.projectId)
            : filter.endedAfter !== undefined
              ? db.sessions.where('endedAt').above(filter.endedAfter)
              : filter.startedBefore !== undefined
                ? db.sessions.where('startedAt').below(filter.startedBefore)
                : db.sessions.toCollection()

      return sortSessions(
        await candidate
          .and(
            (session) =>
              (filter.taskId === undefined || filter.taskId === session.taskId) &&
              (filter.projectId === undefined || filter.projectId === session.projectId) &&
              (filter.startedBefore === undefined || session.startedAt < filter.startedBefore) &&
              (filter.endedAfter === undefined || session.endedAt > filter.endedAfter),
          )
          .toArray(),
      )
    },
    async save(session) {
      validateSession(session)
      await db.transaction('rw', [db.sessions, db.activeSession], async () => {
        if ((await db.activeSession.get(ACTIVE_SLOT))?.id === session.id) {
          throw new DataValidationError('id')
        }
        await db.sessions.put(session)
      })
    },
    async delete(id) {
      await db.sessions.delete(id)
    },
  }

  const settings: SettingsRepository = {
    get: () => db.settings.get('settings'),
    async save(value) {
      validateSettings(value)
      await db.transaction('rw', db.settings, async () => {
        const previous = await db.settings.get('settings')
        // The runtime cycle belongs to successful timer transactions; a settings
        // form opened before finalization must not overwrite a newer cycle.
        const next = previous
          ? { ...value, completedFocusInCycle: previous.completedFocusInCycle }
          : value
        await db.settings.put(next)
      })
    },
  }

  async function writeActive(next: ActiveSession | null): Promise<void> {
    if (next) await db.activeSession.put(rowFromActive(next))
    else await db.activeSession.delete(ACTIVE_SLOT)
  }

  const timer: TimerRepository = {
    async getActive() {
      return activeFromRow(await db.activeSession.get(ACTIVE_SLOT))
    },
    async replaceActive(expected, next) {
      if (next) validateActiveSession(next)
      return db.transaction('rw', [db.activeSession, db.sessions, db.settings], async () => {
        const current = activeFromRow(await db.activeSession.get(ACTIVE_SLOT))
        if (!guardMatches(current, expected)) return 'conflict'
        if (next) {
          contextSafeRevision(current, next)
          if (await db.sessions.get(next.id)) return 'already_finalized'
          if (expected === null) {
            const storedCycle = (await db.settings.get('settings'))?.completedFocusInCycle ?? 0
            if (next.completedFocusInCycle !== storedCycle) return 'conflict'
          }
        }
        await writeActive(next)
        return 'applied'
      })
    },
    async finalize(expected, session, next, completedFocusInCycle) {
      validateSession(session)
      if (session.id !== expected.id || next?.id === session.id) {
        throw new DataValidationError('id')
      }
      if (next) validateActiveSession(next)
      if (!Number.isSafeInteger(completedFocusInCycle) || completedFocusInCycle < 0) {
        throw new DataValidationError('completedFocusInCycle')
      }
      if (next && next.completedFocusInCycle !== completedFocusInCycle) {
        throw new DataValidationError('completedFocusInCycle')
      }
      return db.transaction('rw', [db.activeSession, db.sessions, db.settings], async () => {
        if (await db.sessions.get(session.id)) return 'already_finalized'
        const current = activeFromRow(await db.activeSession.get(ACTIVE_SLOT))
        if (!guardMatches(current, expected)) return 'conflict'
        if (next && (await db.sessions.get(next.id))) return 'already_finalized'

        const previous = await db.settings.get('settings')
        const finalizedAt = now()
        const nextSettings: Settings = {
          ...(previous ?? createDefaultSettings(finalizedAt)),
          completedFocusInCycle,
          updatedAt: Math.max(previous?.updatedAt ?? finalizedAt, finalizedAt),
        }
        validateSettings(nextSettings)
        await db.sessions.add(session)
        await writeActive(next)
        await db.settings.put(nextSettings)
        return 'applied'
      })
    },
  }

  return { projects, tasks, sessions, settings, timer }
}

let singletonDatabase: FocusFlowDatabase | undefined
let singletonRepositories: FocusFlowRepositories | undefined

export function getDatabase(): FocusFlowDatabase {
  singletonDatabase ??= new FocusFlowDatabase()
  return singletonDatabase
}

export function getRepositories(): FocusFlowRepositories {
  singletonRepositories ??= createRepositories(getDatabase())
  return singletonRepositories
}
