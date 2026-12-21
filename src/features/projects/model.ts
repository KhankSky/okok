import {
  BookOpen,
  BriefcaseBusiness,
  Code2,
  Dumbbell,
  Folder,
  GraduationCap,
  House,
  Sparkles,
} from 'lucide-react'
import type { Project, Task } from '../../types/domain'

export const projectColors = [
  { value: '#FF726D', label: 'San hô' },
  { value: '#FFB258', label: 'Hổ phách' },
  { value: '#58DB86', label: 'Lá non' },
  { value: '#65CFE9', label: 'Xanh biển' },
  { value: '#A1A6FD', label: 'Chàm' },
  { value: '#E58DFC', label: 'Tím' },
] as const

export const projectIcons = [
  { value: 'folder', label: 'Thư mục', icon: Folder },
  { value: 'book', label: 'Sách', icon: BookOpen },
  { value: 'briefcase', label: 'Cặp tài liệu', icon: BriefcaseBusiness },
  { value: 'code', label: 'Lập trình', icon: Code2 },
  { value: 'graduation', label: 'Học tập', icon: GraduationCap },
  { value: 'house', label: 'Cá nhân', icon: House },
  { value: 'dumbbell', label: 'Rèn luyện', icon: Dumbbell },
  { value: 'sparkles', label: 'Sáng tạo', icon: Sparkles },
] as const

export const defaultProjectColor = projectColors[0].value
export const defaultProjectIcon = projectIcons[0].value

export const projectIconComponents: Record<string, typeof Folder | undefined> = Object.fromEntries(
  projectIcons.map((option) => [option.value, option.icon]),
)

// Legacy backup labels may not belong to this version's icon set.
Object.setPrototypeOf(projectIconComponents, null)

export function colorForProject(color: string) {
  // Backups may come from older versions. Only apply well-formed color tokens to UI styles.
  return /^#[0-9a-f]{6}$/i.test(color) ? color : defaultProjectColor
}

export function projectTitle(project: Project) {
  return project.name.trim()
}

export function projectProgress(tasks: Task[], pomodoros: number) {
  let completedTasks = 0
  let estimated = 0
  for (const task of tasks) {
    if (task.status === 'COMPLETED') completedTasks += 1
    estimated += task.estimatedPomodoros
  }
  return {
    totalTasks: tasks.length,
    completedTasks,
    openTasks: tasks.length - completedTasks,
    pomodoros,
    estimated,
    completionPercent: tasks.length ? Math.round((completedTasks / tasks.length) * 100) : 0,
  }
}
