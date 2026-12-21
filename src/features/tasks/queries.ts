import type { Priority, Session, Task } from '../../types/domain'

export const priorityNames: Record<Priority, string> = {
  P1: 'Cao',
  P2: 'Trung bình',
  P3: 'Thấp',
  P4: 'Không ưu tiên',
}

export type TaskStatusFilter = 'ALL' | 'OPEN' | 'COMPLETED'
export type TaskSort = 'priority' | 'scheduled' | 'recent' | 'title'
export type TaskProjectFilter = { kind: 'all' | 'unassigned' } | { kind: 'project'; id: string }

export interface TaskFilters {
  search: string
  status: TaskStatusFilter
  priority: Priority | 'ALL'
  project: TaskProjectFilter
  sort: TaskSort
}

export const defaultTaskFilters: TaskFilters = {
  search: '',
  status: 'ALL',
  priority: 'ALL',
  project: { kind: 'all' },
  sort: 'priority',
}

const priorityRank: Record<Priority, number> = { P1: 1, P2: 2, P3: 3, P4: 4 }
const collator = new Intl.Collator('vi', { numeric: true, sensitivity: 'base' })

function normalizeSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLocaleLowerCase('vi')
    .replace(/đ/g, 'd')
    .trim()
}

function compareDate(a: Task, b: Task) {
  if (a.scheduledDate === b.scheduledDate) return 0
  if (a.scheduledDate === null) return 1
  if (b.scheduledDate === null) return -1
  return a.scheduledDate < b.scheduledDate ? -1 : 1
}

export function filterTasks(tasks: readonly Task[], filters: TaskFilters): Task[] {
  const words = normalizeSearch(filters.search).split(/\s+/).filter(Boolean)
  return tasks
    .filter((task) => {
      const byProject =
        filters.project.kind === 'all' ||
        (filters.project.kind === 'unassigned'
          ? task.projectId === null
          : filters.project.kind === 'project' && task.projectId === filters.project.id)
      if (
        !byProject ||
        (filters.status !== 'ALL' && task.status !== filters.status) ||
        (filters.priority !== 'ALL' && task.priority !== filters.priority)
      ) {
        return false
      }
      if (!words.length) return true
      const searchable = normalizeSearch(`${task.title} ${task.description} ${task.notes}`)
      return words.every((word) => searchable.includes(word))
    })
    .sort((a, b) => {
      let score = 0
      if (filters.sort === 'priority') {
        score = priorityRank[a.priority] - priorityRank[b.priority] || compareDate(a, b)
      } else if (filters.sort === 'scheduled') {
        score = compareDate(a, b) || priorityRank[a.priority] - priorityRank[b.priority]
      } else if (filters.sort === 'title') {
        score = collator.compare(a.title, b.title)
      }
      return score || b.createdAt - a.createdAt || collator.compare(a.id, b.id)
    })
}

export function completedFocusCounts(sessions: readonly Session[]) {
  const byTask = new Map<string, number>()
  const byProject = new Map<string, number>()
  for (const session of sessions) {
    if (session.type !== 'FOCUS' || session.status !== 'COMPLETED') continue
    if (session.taskId !== null) {
      byTask.set(session.taskId, (byTask.get(session.taskId) ?? 0) + 1)
    }
    // Use historical session attribution, not a task's current project.
    if (session.projectId !== null) {
      byProject.set(session.projectId, (byProject.get(session.projectId) ?? 0) + 1)
    }
  }
  return { byTask, byProject }
}

export function formatLocalDate(date: string | null) {
  if (!date) return ''
  const [year, month, day] = date.split('-')
  return year && month && day ? `${day}/${month}/${year}` : date
}
