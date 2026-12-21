import type {
  ActiveSession,
  EntityId,
  EpochMs,
  Project,
  Session,
  Settings,
  Task,
} from '../types/domain'

export interface EntityRepository<T extends { id: EntityId }> {
  get(id: EntityId): Promise<T | undefined>
  list(): Promise<T[]>
  save(entity: T): Promise<void>
  delete(id: EntityId): Promise<void>
}

export type ProjectRepository = EntityRepository<Project>
export interface TaskRepository extends EntityRepository<Task> {
  listByProject(projectId: EntityId | null): Promise<Task[]>
}
export interface SessionQuery {
  startedBefore?: EpochMs
  endedAfter?: EpochMs
  taskId?: EntityId | null
  projectId?: EntityId | null
}
export interface SessionRepository extends EntityRepository<Session> {
  query(filter: SessionQuery): Promise<Session[]>
}
export interface SettingsRepository {
  get(): Promise<Settings | undefined>
  save(settings: Settings): Promise<void>
}

export type ActiveSessionGuard = Pick<ActiveSession, 'id' | 'revision'>
export type TimerTransitionResult = 'applied' | 'conflict' | 'already_finalized'
export interface TimerRepository {
  getActive(): Promise<ActiveSession | undefined>
  /** Null means the store must not already contain an active session. */
  replaceActive(
    expected: ActiveSessionGuard | null,
    next: ActiveSession | null,
  ): Promise<TimerTransitionResult>
  /** Atomically persist a session if not already finalized and clear or advance the active slot. */
  finalize(
    expected: ActiveSessionGuard,
    session: Session,
    next: ActiveSession | null,
    completedFocusInCycle: number,
  ): Promise<TimerTransitionResult>
}
