import { version as appVersion } from '../../../package.json'
import {
  DataValidationError,
  validateProject,
  validateSession,
  validateSettings,
  validateTask,
} from '../../database'
import type { Project, Session, Settings, Task, TimeSegment } from '../../types/domain'

export const BACKUP_VERSION = 1
export const MAX_BACKUP_BYTES = 16 * 1024 * 1024
const MAX_RECORDS = 150_000

export interface BackupData {
  schemaVersion: typeof BACKUP_VERSION
  exportedAt: string
  appVersion: string
  projects: Project[]
  tasks: Task[]
  sessions: Session[]
  settings: Settings
  // JSON backup always represents an idle timer. The persisted cycle still round-trips.
  activeSession: null
}

export class BackupError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = 'BackupError'
  }
}

const envelopeKeys = [
  'schemaVersion',
  'exportedAt',
  'appVersion',
  'projects',
  'tasks',
  'sessions',
  'settings',
  'activeSession',
] as const satisfies readonly (keyof BackupData)[]
const projectKeys = [
  'id',
  'name',
  'color',
  'icon',
  'description',
  'archivedAt',
  'createdAt',
  'updatedAt',
] as const satisfies readonly (keyof Project)[]
const taskKeys = [
  'id',
  'projectId',
  'title',
  'description',
  'notes',
  'priority',
  'estimatedPomodoros',
  'scheduledDate',
  'status',
  'completedAt',
  'createdAt',
  'updatedAt',
] as const satisfies readonly (keyof Task)[]
const sessionKeys = [
  'id',
  'type',
  'status',
  'taskId',
  'projectId',
  'taskTitle',
  'projectName',
  'startedAt',
  'endedAt',
  'plannedDurationSeconds',
  'actualDurationSeconds',
  'pausedDurationSeconds',
  'workingSegments',
  'createdAt',
  'updatedAt',
] as const satisfies readonly (keyof Session)[]
const settingsKeys = [
  'id',
  'focusDurationSeconds',
  'shortBreakDurationSeconds',
  'longBreakDurationSeconds',
  'longBreakInterval',
  'autoStartFocus',
  'autoStartBreak',
  'dailyGoal',
  'soundEnabled',
  'soundVolume',
  'wakeLockEnabled',
  'completedFocusInCycle',
  'lastBackupAt',
  'updatedAt',
] as const satisfies readonly (keyof Settings)[]
const segmentKeys = ['startAt', 'endAt'] as const satisfies readonly (keyof TimeSegment)[]

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function assertExactKeys(value: unknown, keys: readonly string[], context: string) {
  if (
    !isRecord(value) ||
    Object.keys(value).length !== keys.length ||
    keys.some((key) => !Object.hasOwn(value, key))
  ) {
    throw new BackupError(`Cấu trúc ${context} không hợp lệ.`)
  }
  return value
}

function assertValue<T>(
  raw: unknown,
  keys: readonly string[],
  label: string,
  validate: (value: T) => void,
): T {
  const value = assertExactKeys(raw, keys, label) as T
  try {
    validate(value)
  } catch (error) {
    const details = error instanceof DataValidationError ? ` (${error.field})` : ''
    throw new BackupError(`Dữ liệu ${label} không hợp lệ${details}.`, { cause: error })
  }
  return value
}

function assertArray(value: unknown, label: string): unknown[] {
  if (!Array.isArray(value) || value.length > MAX_RECORDS) {
    throw new BackupError(`Danh sách ${label} không hợp lệ hoặc vượt giới hạn.`)
  }
  return value
}

function requireUniqueIds(records: readonly { id: string }[], label: string) {
  const ids = new Set<string>()
  for (const record of records) {
    if (ids.has(record.id)) throw new BackupError(`Có mã bị trùng trong ${label}.`)
    ids.add(record.id)
  }
  return ids
}

export function validateBackup(raw: unknown): BackupData {
  if (!isRecord(raw)) throw new BackupError('Tệp không chứa bản sao lưu FocusFlow.')
  if (raw.schemaVersion !== BACKUP_VERSION) {
    throw new BackupError('Phiên bản bản sao lưu không được hỗ trợ.')
  }
  const data = assertExactKeys(raw, envelopeKeys, 'bản sao lưu')
  const exportedAt = data.exportedAt
  if (
    typeof exportedAt !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(exportedAt)
  ) {
    throw new BackupError('Ngày tạo bản sao lưu không hợp lệ.')
  }
  const date = new Date(exportedAt)
  if (!Number.isFinite(date.getTime()) || date.getTime() < 0 || date.toISOString() !== exportedAt) {
    throw new BackupError('Ngày tạo bản sao lưu không tồn tại.')
  }
  if (
    typeof data.appVersion !== 'string' ||
    !/^\d+\.\d+\.\d+(?:-[A-Za-z0-9.-]+)?(?:\+[A-Za-z0-9.-]+)?$/.test(data.appVersion) ||
    data.appVersion.length > 64
  ) {
    throw new BackupError('Phiên bản ứng dụng không hợp lệ.')
  }
  if (data.activeSession !== null) {
    throw new BackupError('Bản sao lưu không được chứa phiên tập trung đang chạy hoặc tạm dừng.')
  }

  const projects = assertArray(data.projects, 'dự án').map((raw, index) =>
    assertValue(raw, projectKeys, `dự án số ${index + 1}`, validateProject),
  )
  const tasks = assertArray(data.tasks, 'công việc').map((raw, index) =>
    assertValue(raw, taskKeys, `công việc số ${index + 1}`, validateTask),
  )
  const sessions = assertArray(data.sessions, 'phiên').map((raw, index) =>
    assertValue(raw, sessionKeys, `phiên số ${index + 1}`, (value: Session) => {
      for (const segment of assertArray(value.workingSegments, 'khoảng tập trung')) {
        assertExactKeys(segment, segmentKeys, 'khoảng tập trung')
      }
      validateSession(value)
    }),
  )
  const settings = assertValue(data.settings, settingsKeys, 'cài đặt', validateSettings)
  const projectIds = requireUniqueIds(projects, 'dự án')
  requireUniqueIds(tasks, 'công việc')
  requireUniqueIds(sessions, 'phiên')
  for (const task of tasks) {
    if (task.projectId !== null && !projectIds.has(task.projectId)) {
      throw new BackupError('Có công việc thuộc một dự án không tồn tại trong bản sao lưu.')
    }
  }
  // Historical name/ID snapshots may refer to deliberately deleted tasks and projects.
  return {
    schemaVersion: BACKUP_VERSION,
    exportedAt,
    appVersion: data.appVersion,
    activeSession: null,
    projects,
    tasks,
    sessions,
    settings,
  }
}

function limitText(text: string): void {
  if (
    text.length > MAX_BACKUP_BYTES ||
    new TextEncoder().encode(text).byteLength > MAX_BACKUP_BYTES
  ) {
    throw new BackupError('Tệp sao lưu vượt giới hạn 16 MiB.')
  }
}

export function parseBackup(text: string): BackupData {
  limitText(text)
  let value: unknown
  try {
    value = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch (error) {
    throw new BackupError('Tệp không phải JSON hợp lệ.', { cause: error })
  }
  return validateBackup(value)
}

export async function readBackupFile(file: File): Promise<BackupData> {
  if (file.size === 0) throw new BackupError('Tệp sao lưu đang trống.')
  if (file.size > MAX_BACKUP_BYTES) throw new BackupError('Tệp sao lưu vượt giới hạn 16 MiB.')
  try {
    const data = await file.arrayBuffer()
    return parseBackup(new TextDecoder('utf-8', { fatal: true }).decode(data))
  } catch (error) {
    if (error instanceof BackupError) throw error
    throw new BackupError('Không đọc được tệp. Chọn bản sao lưu JSON UTF-8 của FocusFlow.', {
      cause: error,
    })
  }
}

export function serializeBackup(data: BackupData): string {
  const text = JSON.stringify(validateBackup(data), null, 2)
  limitText(text)
  return text
}

export function backupEnvelope(
  value: Pick<BackupData, 'projects' | 'tasks' | 'sessions' | 'settings'>,
  exportedAt: number,
): BackupData {
  return {
    schemaVersion: BACKUP_VERSION,
    exportedAt: new Date(exportedAt).toISOString(),
    appVersion,
    activeSession: null,
    ...value,
  }
}
