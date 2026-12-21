import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { ToastProvider } from '../../components/ui'
import { createRepositories, FocusFlowDatabase } from '../../database'
import type { Project, Session, Task } from '../../types/domain'
import { projectProgress } from '../projects/model'
import { TaskManagementPage } from './index'
import { completedFocusCounts, defaultTaskFilters, filterTasks, formatLocalDate } from './queries'

const databases: FocusFlowDatabase[] = []
let nameIndex = 0

afterEach(async () => {
  cleanup()
  for (const db of databases) {
    db.close()
    await db.delete()
  }
  databases.length = 0
})

function mount(initialEntry = '/tasks') {
  const db = new FocusFlowDatabase(`focusflow-t05-${++nameIndex}`)
  databases.push(db)
  const repositories = createRepositories(db)
  function FocusTarget() {
    const location = useLocation()
    return <output aria-label="Điểm đến tập trung">{JSON.stringify(location.state)}</output>
  }
  render(
    <ToastProvider>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route path="/tasks" element={<TaskManagementPage repositories={repositories} />} />
          <Route path="/focus" element={<FocusTarget />} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>,
  )
  return repositories
}

const project: Project = {
  id: 'project-a',
  name: 'Đồ án',
  description: 'Dự án thử nghiệm',
  color: '#FF726D',
  icon: 'graduation',
  archivedAt: null,
  createdAt: 1_000,
  updatedAt: 1_000,
}

const task: Task = {
  id: 'task-a',
  projectId: project.id,
  title: 'Chuẩn bị báo cáo',
  description: 'Thử dữ liệu thật',
  notes: 'Soát lại đối chứng',
  priority: 'P1',
  estimatedPomodoros: 3,
  scheduledDate: '2027-01-01',
  status: 'OPEN',
  completedAt: null,
  createdAt: 1_000,
  updatedAt: 1_000,
}

function session(overrides: Partial<Session> = {}): Session {
  return {
    id: 'session-a',
    type: 'FOCUS',
    status: 'COMPLETED',
    taskId: task.id,
    taskTitle: task.title,
    projectId: project.id,
    projectName: project.name,
    startedAt: 1_000,
    endedAt: 2_000,
    plannedDurationSeconds: 1,
    actualDurationSeconds: 1,
    pausedDurationSeconds: 0,
    workingSegments: [{ startAt: 1_000, endAt: 2_000 }],
    createdAt: 2_000,
    updatedAt: 2_000,
    ...overrides,
  }
}

describe('T05 task filtering and progress', () => {
  it('combines accent-insensitive notes search, project, status, priority and sort without mutation', () => {
    const later = { ...task, id: 'later', scheduledDate: '2027-01-04' }
    const foreign = { ...task, id: 'foreign', projectId: 'other' }
    const done = { ...task, id: 'done', status: 'COMPLETED' as const }
    const low = { ...task, id: 'low', priority: 'P3' as const }
    const data = [later, foreign, done, low, task]
    expect(
      filterTasks(data, {
        ...defaultTaskFilters,
        project: { kind: 'project', id: project.id },
        search: 'doi chieu', // not an exact occurrence
        status: 'OPEN',
        priority: 'P1',
        sort: 'scheduled',
      }),
    ).toEqual([])
    expect(
      filterTasks(data, {
        ...defaultTaskFilters,
        project: { kind: 'project', id: project.id },
        search: 'bao cao doi chung',
        status: 'OPEN',
        priority: 'P1',
        sort: 'scheduled',
      }).map((item) => item.id),
    ).toEqual(['task-a', 'later'])
    expect(data.map((item) => item.id)).toEqual(['later', 'foreign', 'done', 'low', 'task-a'])
    expect(formatLocalDate(task.scheduledDate)).toBe('01/01/2027')
  })

  it('counts historical projects by session attribution and excludes stops and breaks', () => {
    const by = completedFocusCounts([
      session(),
      session({ id: 'stop', status: 'STOPPED' }),
      session({ id: 'break', type: 'LONG_BREAK' }),
      session({ id: 'quick', projectId: null, taskId: null }),
    ])
    expect(by.byTask.get(task.id)).toBe(1)
    expect(by.byProject.get(project.id)).toBe(1)
    expect(
      projectProgress([{ ...task, status: 'COMPLETED' }], by.byProject.get(project.id) ?? 0),
    ).toEqual({
      totalTasks: 1,
      completedTasks: 1,
      openTasks: 0,
      completionPercent: 100,
      estimated: 3,
      pomodoros: 1,
    })
    expect(projectProgress([], 1).pomodoros).toBe(1)
  })
})

describe('T05 task and project management with IndexedDB', () => {
  it('creates, edits, archives, restores and deletes a project without deleting task or history', async () => {
    const repositories = mount()
    fireEvent.click(await screen.findByRole('button', { name: 'Dự án' }))
    fireEvent.click(screen.getByRole('button', { name: 'Thêm dự án' }))
    const create = screen.getByRole('dialog', { name: 'Tạo dự án' })
    fireEvent.change(within(create).getByLabelText('Tên dự án'), {
      target: { value: project.name },
    })
    fireEvent.click(within(create).getByRole('radio', { name: 'Xanh biển' }))
    fireEvent.click(within(create).getByRole('radio', { name: 'Học tập' }))
    fireEvent.click(within(create).getByRole('button', { name: 'Tạo dự án' }))
    fireEvent.click(await screen.findByRole('button', { name: /Đồ án/ }))
    expect(await screen.findByRole('heading', { name: 'Đồ án' })).toBeInTheDocument()
    const [savedProject] = await repositories.projects.list()
    if (!savedProject) throw new Error('Expected project to persist')
    expect(savedProject).toMatchObject({ color: '#65CFE9', icon: 'graduation' })

    await act(async () => {
      await repositories.tasks.save({ ...task, projectId: savedProject.id })
      await repositories.sessions.save(session({ projectId: savedProject.id }))
    })
    expect(await screen.findByText(/1 Pomodoro đã hoàn thành/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Sửa dự án' }))
    const edit = screen.getByRole('dialog', { name: 'Sửa dự án' })
    fireEvent.change(within(edit).getByLabelText('Tên dự án'), { target: { value: 'Đồ án 2027' } })
    fireEvent.click(within(edit).getByRole('button', { name: 'Lưu dự án' }))
    expect(await screen.findByRole('heading', { name: 'Đồ án 2027' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Lưu trữ' }))
    await waitFor(async () =>
      expect((await repositories.projects.get(savedProject.id))?.archivedAt).not.toBeNull(),
    )
    expect(await screen.findByText('Đã lưu trữ', { exact: true })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Thêm việc' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Khôi phục' }))
    await waitFor(async () =>
      expect((await repositories.projects.get(savedProject.id))?.archivedAt).toBeNull(),
    )
    await waitFor(() => expect(screen.getByRole('button', { name: 'Thêm việc' })).toBeEnabled())

    fireEvent.click(screen.getByRole('button', { name: 'Xóa dự án' }))
    const confirm = screen.getByRole('dialog', { name: 'Xóa dự án?' })
    expect(within(confirm).getByText(/Lịch sử tập trung vẫn được giữ/)).toBeInTheDocument()
    fireEvent.click(within(confirm).getByRole('button', { name: 'Xóa dự án' }))
    expect(await screen.findByText('Chưa có dự án đang hoạt động')).toBeInTheDocument()
    expect(await repositories.tasks.get(task.id)).toMatchObject({ projectId: null })
    expect(await repositories.sessions.get('session-a')).toMatchObject({
      projectId: savedProject.id,
      taskId: task.id,
    })
  })

  it('creates and edits a task, changes project, keeps valid dates, and reopens completed work', async () => {
    const repositories = mount()
    await act(async () => {
      await repositories.projects.save(project)
    })
    fireEvent.click(await screen.findByRole('button', { name: 'Thêm việc' }))
    const create = screen.getByRole('dialog', { name: 'Tạo công việc' })
    fireEvent.click(within(create).getByRole('button', { name: 'Tạo công việc' }))
    expect(within(create).getByText('Nhập tên công việc.')).toBeInTheDocument()
    fireEvent.change(within(create).getByLabelText('Tên công việc'), {
      target: { value: 'Luyện TOEIC' },
    })
    fireEvent.change(within(create).getByLabelText('Dự án'), { target: { value: project.id } })
    fireEvent.change(within(create).getByLabelText('Mức ưu tiên'), { target: { value: 'P2' } })
    fireEvent.change(within(create).getByLabelText('Pomodoro dự kiến'), { target: { value: '4' } })
    fireEvent.change(within(create).getByLabelText('Ngày dự kiến'), {
      target: { value: '2027-01-03' },
    })
    fireEvent.change(within(create).getByLabelText('Ghi chú'), { target: { value: 'Ôn bài nghe' } })
    fireEvent.click(within(create).getByRole('button', { name: 'Tạo công việc' }))
    const [created] = await waitFor(async () => {
      const tasks = await repositories.tasks.list()
      expect(tasks).toHaveLength(1)
      return tasks
    })
    if (!created) throw new Error('Expected task to persist')
    expect(created).toMatchObject({
      title: 'Luyện TOEIC',
      projectId: project.id,
      priority: 'P2',
      estimatedPomodoros: 4,
      scheduledDate: '2027-01-03',
      notes: 'Ôn bài nghe',
    })
    fireEvent.click(await screen.findByRole('button', { name: 'Chi tiết: Luyện TOEIC' }))
    let dialog = screen.getByRole('dialog', { name: 'Luyện TOEIC' })
    expect(within(dialog).getByText('03/01/2027')).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Sửa công việc' }))
    dialog = screen.getByRole('dialog', { name: 'Sửa công việc' })
    fireEvent.change(within(dialog).getByLabelText('Dự án'), { target: { value: '' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Lưu công việc' }))
    await waitFor(async () =>
      expect((await repositories.tasks.get(created.id))?.projectId).toBeNull(),
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Hoàn thành Luyện TOEIC' }))
    await waitFor(async () =>
      expect((await repositories.tasks.get(created.id))?.status).toBe('COMPLETED'),
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Mở lại Luyện TOEIC' }))
    await waitFor(async () =>
      expect(await repositories.tasks.get(created.id)).toMatchObject({
        status: 'OPEN',
        completedAt: null,
      }),
    )
    await act(async () => {
      await repositories.sessions.save(session({ taskId: created.id, taskTitle: created.title }))
    })
    fireEvent.click(await screen.findByRole('button', { name: 'Chi tiết: Luyện TOEIC' }))
    dialog = screen.getByRole('dialog', { name: 'Luyện TOEIC' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Xóa công việc' }))
    dialog = screen.getByRole('dialog', { name: 'Xóa công việc?' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Xóa công việc' }))
    await waitFor(async () => expect(await repositories.tasks.get(created.id)).toBeUndefined())
    expect(await repositories.sessions.get('session-a')).toMatchObject({ taskId: created.id })
  })

  it('updates focus counts through live queries and passes the correct task ID to the Focus route', async () => {
    const repositories = mount()
    await act(async () => {
      await repositories.projects.save(project)
      await repositories.tasks.save(task)
    })
    expect(await screen.findByText('0/3 Pomodoro')).toBeInTheDocument()
    await act(async () => {
      await repositories.sessions.save(session())
    })
    expect(await screen.findByText('1/3 Pomodoro')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: `Tập trung: ${task.title}` }))
    expect(await screen.findByLabelText('Điểm đến tập trung')).toHaveTextContent(
      JSON.stringify({ taskId: task.id, autoStart: true }),
    )
  })
})
