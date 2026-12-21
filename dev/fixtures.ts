import { createDefaultSettings } from '../src/constants/defaults'
import type { Project, Task } from '../src/types/domain'

/** Explicitly import in tests or a local development harness. Never seed production storage. */
export function makeDevelopmentFixture(now = Date.UTC(2026, 0, 1, 2, 30)) {
  const projects: Project[] = [
    {
      id: 'dev-project',
      name: 'Dự án kiểm thử',
      color: '#ff625f',
      icon: 'folder',
      description: 'Dữ liệu giả lập chỉ dùng khi phát triển.',
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
    },
  ]
  const tasks: Task[] = [
    {
      id: 'dev-task',
      projectId: 'dev-project',
      title: 'Kiểm tra điều hướng',
      description: '',
      notes: '',
      priority: 'P2',
      estimatedPomodoros: 2,
      scheduledDate: null,
      status: 'OPEN',
      completedAt: null,
      createdAt: now,
      updatedAt: now,
    },
  ]
  return { projects, tasks, settings: createDefaultSettings(now) }
}
