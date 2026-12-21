import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  CalendarDays,
  Check,
  ChevronRight,
  CircleCheck,
  Folder,
  FolderOpen,
  ListChecks,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Timer,
  Trash2,
} from 'lucide-react'
import {
  BottomSheet,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Input,
  ProgressIndicator,
  Select,
  Skeleton,
  useToast,
} from '../../components/ui'
import { type FocusFlowRepositories, getRepositories } from '../../database'
import type { Priority, Project, Task } from '../../types/domain'
import {
  colorForProject,
  projectIconComponents,
  projectProgress,
  projectTitle,
} from '../projects/model'
import { ProjectEditor, TaskEditor } from './editors'
import {
  defaultTaskFilters,
  filterTasks,
  formatLocalDate,
  priorityNames,
  type TaskFilters,
  type TaskProjectFilter,
  type TaskSort,
  type TaskStatusFilter,
} from './queries'
import { useWorkData } from './useWorkData'
import './work.css'

type Panel =
  | { kind: 'task-form'; id: string | null }
  | { kind: 'project-form'; id: string | null }
  | { kind: 'task-detail'; id: string }

interface DeleteRequest {
  kind: 'project' | 'task'
  id: string
  title: string
}

interface TaskManagementPageProps {
  repositories?: FocusFlowRepositories
}

function ProjectIcon({ project }: { project: Project }) {
  const Icon = projectIconComponents[project.icon] ?? Folder
  return (
    <span className="ff-work-project-icon" style={{ color: colorForProject(project.color) }}>
      <Icon size={20} aria-hidden="true" />
    </span>
  )
}

function projectSelectionValue(filter: TaskProjectFilter) {
  return filter.kind === 'project' ? `project:${filter.id}` : filter.kind
}

function fromProjectSelection(value: string): TaskProjectFilter {
  if (value.startsWith('project:')) return { kind: 'project', id: value.slice(8) }
  return { kind: value === 'unassigned' ? 'unassigned' : 'all' }
}

function TaskFiltersPanel({
  filters,
  projects,
  scopeProject,
  onChange,
}: {
  filters: TaskFilters
  projects: Project[]
  scopeProject: boolean
  onChange: (next: TaskFilters) => void
}) {
  return (
    <section className="ff-work-filters" aria-label="Lọc công việc">
      <Input
        label="Tìm công việc"
        value={filters.search}
        onChange={(event) => onChange({ ...filters, search: event.target.value })}
        type="search"
        placeholder="Tìm tên, mô tả hoặc ghi chú"
      />
      <div className="ff-work-filter-grid">
        <Select
          label="Trạng thái"
          value={filters.status}
          onChange={(event) =>
            onChange({ ...filters, status: event.target.value as TaskStatusFilter })
          }
        >
          <option value="ALL">Tất cả</option>
          <option value="OPEN">Chưa hoàn thành</option>
          <option value="COMPLETED">Đã hoàn thành</option>
        </Select>
        <Select
          label="Ưu tiên"
          value={filters.priority}
          onChange={(event) =>
            onChange({ ...filters, priority: event.target.value as Priority | 'ALL' })
          }
        >
          <option value="ALL">Tất cả</option>
          {Object.entries(priorityNames).map(([value, label]) => (
            <option key={value} value={value}>
              {value} · {label}
            </option>
          ))}
        </Select>
        {!scopeProject && (
          <Select
            label="Lọc theo dự án"
            value={projectSelectionValue(filters.project)}
            onChange={(event) =>
              onChange({ ...filters, project: fromProjectSelection(event.target.value) })
            }
          >
            <option value="all">Mọi dự án</option>
            <option value="unassigned">Không thuộc dự án</option>
            {projects.map((project) => (
              <option key={project.id} value={`project:${project.id}`}>
                {project.name}
              </option>
            ))}
          </Select>
        )}
        <Select
          label="Sắp xếp"
          value={filters.sort}
          onChange={(event) => onChange({ ...filters, sort: event.target.value as TaskSort })}
        >
          <option value="priority">Ưu tiên cao trước</option>
          <option value="scheduled">Ngày gần nhất</option>
          <option value="recent">Mới tạo trước</option>
          <option value="title">Tên A–Z</option>
        </Select>
      </div>
    </section>
  )
}

interface TaskActions {
  onDetail: (task: Task) => void
  onToggle: (task: Task) => void
  onFocus: (task: Task) => void
}

function TasksList({
  tasks,
  projectMap,
  focusCounts,
  actions,
  loadingAction,
}: {
  tasks: Task[]
  projectMap: ReadonlyMap<string, Project>
  focusCounts: ReadonlyMap<string, number>
  actions: TaskActions
  loadingAction: boolean
}) {
  return (
    <ul className="ff-work-list">
      {tasks.map((task) => {
        const project = task.projectId ? projectMap.get(task.projectId) : undefined
        const complete = task.status === 'COMPLETED'
        return (
          <li key={task.id} className="ff-work-task">
            <Button
              variant="ghost"
              className="ff-work-task-check"
              aria-label={`${complete ? 'Mở lại' : 'Hoàn thành'} ${task.title}`}
              disabled={loadingAction}
              onClick={() => actions.onToggle(task)}
            >
              <span aria-hidden="true">{complete && <Check size={16} />}</span>
            </Button>
            <button
              type="button"
              className="ff-work-task-copy"
              aria-label={`Chi tiết: ${task.title}`}
              onClick={() => actions.onDetail(task)}
            >
              <span className="ff-work-task-name" data-complete={complete || undefined}>
                {task.title}
              </span>
              <span className="ff-work-task-meta">
                {project && <span>{project.name}</span>}
                {task.scheduledDate && <span>{formatLocalDate(task.scheduledDate)}</span>}
                {task.priority !== 'P4' && (
                  <span data-priority={task.priority}>{task.priority}</span>
                )}
                <span>
                  <Timer size={13} aria-hidden="true" />
                  {focusCounts.get(task.id) ?? 0}
                  {task.estimatedPomodoros > 0 ? `/${task.estimatedPomodoros}` : ''} Pomodoro
                </span>
              </span>
            </button>
            {!complete && (
              <Button
                variant="secondary"
                className="ff-work-play"
                aria-label={`Tập trung: ${task.title}`}
                onClick={() => actions.onFocus(task)}
              >
                <Play size={18} aria-hidden="true" />
              </Button>
            )}
          </li>
        )
      })}
    </ul>
  )
}

function ProjectsList({
  projects,
  tasks,
  projectFocusCounts,
  onOpen,
}: {
  projects: Project[]
  tasks: Task[]
  projectFocusCounts: ReadonlyMap<string, number>
  onOpen: (project: Project) => void
}) {
  return (
    <ul className="ff-work-list">
      {projects.map((project) => {
        const progress = projectProgress(
          tasks.filter((task) => task.projectId === project.id),
          projectFocusCounts.get(project.id) ?? 0,
        )
        return (
          <li key={project.id}>
            <button type="button" className="ff-work-project-card" onClick={() => onOpen(project)}>
              <ProjectIcon project={project} />
              <span className="ff-work-project-card-copy">
                <strong>{project.name}</strong>
                <span>
                  {progress.openTasks} việc chưa xong · {progress.pomodoros} Pomodoro
                </span>
                <ProgressIndicator
                  value={progress.completionPercent}
                  label={`Tiến độ ${project.name}: ${progress.completionPercent}%`}
                />
              </span>
              <ChevronRight size={20} aria-hidden="true" />
            </button>
          </li>
        )
      })}
    </ul>
  )
}

function DetailSection({
  task,
  project,
  focusCount,
  busy,
  onClose,
  onFocus,
  onToggle,
  onEdit,
  onDelete,
}: {
  task: Task
  project: Project | undefined
  focusCount: number
  busy: boolean
  onClose: () => void
  onFocus: () => void
  onToggle: () => void
  onEdit: () => void
  onDelete: () => void
}) {
  const complete = task.status === 'COMPLETED'
  return (
    <BottomSheet open title={task.title} onClose={onClose} dismissible={!busy}>
      <div className="ff-work-detail">
        <p className="ff-work-detail-status">
          {complete ? (
            <CircleCheck size={17} aria-hidden="true" />
          ) : (
            <ListChecks size={17} aria-hidden="true" />
          )}
          {complete ? 'Đã hoàn thành' : 'Chưa hoàn thành'}
        </p>
        <dl className="ff-work-detail-facts">
          <div>
            <dt>Dự án</dt>
            <dd>{project?.name ?? 'Không thuộc dự án'}</dd>
          </div>
          <div>
            <dt>Ưu tiên</dt>
            <dd>
              {task.priority} · {priorityNames[task.priority]}
            </dd>
          </div>
          <div>
            <dt>
              <CalendarDays size={16} aria-hidden="true" /> Ngày dự kiến
            </dt>
            <dd>{formatLocalDate(task.scheduledDate) || 'Chưa đặt ngày'}</dd>
          </div>
          <div>
            <dt>
              <Timer size={16} aria-hidden="true" /> Pomodoro
            </dt>
            <dd>
              {focusCount} hoàn thành
              {task.estimatedPomodoros > 0 ? ` / ${task.estimatedPomodoros} dự kiến` : ''}
            </dd>
          </div>
        </dl>
        {task.estimatedPomodoros > 0 && (
          <ProgressIndicator
            value={focusCount}
            max={task.estimatedPomodoros}
            label="Tiến độ Pomodoro"
          />
        )}
        {task.description && (
          <section className="ff-work-detail-text">
            <h3>Mô tả</h3>
            <p>{task.description}</p>
          </section>
        )}
        {task.notes && (
          <section className="ff-work-detail-text">
            <h3>Ghi chú</h3>
            <p>{task.notes}</p>
          </section>
        )}
        <div className="ff-work-detail-actions">
          {!complete && (
            <Button onClick={onFocus} disabled={busy}>
              <Play size={18} aria-hidden="true" /> Bắt đầu tập trung
            </Button>
          )}
          <Button variant="secondary" busy={busy} onClick={onToggle}>
            {complete ? (
              <RotateCcw size={17} aria-hidden="true" />
            ) : (
              <Check size={17} aria-hidden="true" />
            )}
            {complete ? 'Mở lại' : 'Hoàn thành'}
          </Button>
          <Button variant="secondary" disabled={busy} onClick={onEdit}>
            <Pencil size={17} aria-hidden="true" /> Sửa công việc
          </Button>
          <Button variant="danger" disabled={busy} onClick={onDelete}>
            <Trash2 size={17} aria-hidden="true" /> Xóa công việc
          </Button>
        </div>
      </div>
    </BottomSheet>
  )
}

export function TaskManagementPage({ repositories }: TaskManagementPageProps = {}) {
  const repos = repositories ?? getRepositories()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const { notify } = useToast()
  const [initialRetry, setInitialRetry] = useState(0)
  const state = useWorkData(repos, initialRetry)
  const [section, setSection] = useState<'tasks' | 'projects'>('tasks')
  const [filters, setFilters] = useState<TaskFilters>(defaultTaskFilters)
  const [panel, setPanel] = useState<Panel | null>(null)
  const [deletion, setDeletion] = useState<DeleteRequest | null>(null)
  const [busy, setBusy] = useState(false)
  const selectedId = params.get('project')

  if (state.status === 'loading') return <Skeleton label="Đang tải công việc và dự án" />
  if (state.status === 'error') {
    return (
      <ErrorState
        description="Không đọc được dữ liệu trên thiết bị."
        action={<Button onClick={() => setInitialRetry((value) => value + 1)}>Thử lại</Button>}
      />
    )
  }

  const { projects, tasks, focusCounts } = state.data
  const projectMap = new Map(projects.map((project) => [project.id, project]))
  const selected = selectedId ? projectMap.get(selectedId) : undefined
  const selectedTasks = selected ? tasks.filter((task) => task.projectId === selected.id) : []
  const selectedProgress = projectProgress(
    selectedTasks,
    selected ? (focusCounts.byProject.get(selected.id) ?? 0) : 0,
  )
  const openProjects = projects.filter((project) => project.archivedAt === null)
  const archivedProjects = projects.filter((project) => project.archivedAt !== null)
  const usableFilters: TaskFilters = {
    ...filters,
    project: selected
      ? { kind: 'project', id: selected.id }
      : filters.project.kind === 'project' && !projectMap.has(filters.project.id)
        ? { kind: 'all' }
        : filters.project,
  }
  const visible = filterTasks(tasks, usableFilters)
  const chosenTask =
    panel?.id && panel.kind !== 'project-form'
      ? tasks.find((task) => task.id === panel.id)
      : undefined
  const chosenProject =
    panel?.kind === 'project-form' && panel.id ? projectMap.get(panel.id) : undefined

  function closeProject() {
    const next = new URLSearchParams(params)
    next.delete('project')
    setParams(next, { replace: true })
    setSection('projects')
    setFilters(defaultTaskFilters)
  }

  function openProject(project: Project) {
    const next = new URLSearchParams(params)
    next.set('project', project.id)
    setFilters(defaultTaskFilters)
    setParams(next)
    setSection('projects')
  }

  async function withBusy(action: () => Promise<void>) {
    setBusy(true)
    try {
      await action()
    } finally {
      setBusy(false)
    }
  }

  function run(action: () => Promise<void>) {
    void withBusy(action).catch(() => {
      notify({ text: 'Không thể cập nhật dữ liệu. Thử lại nhé.', tone: 'error' })
    })
  }

  function toggleTask(task: Task) {
    run(async () => {
      const current = await repos.tasks.get(task.id)
      if (!current) throw new Error('Task no longer exists')
      const now = Math.max(Date.now(), current.updatedAt)
      const isOpen = current.status === 'OPEN'
      await repos.tasks.save({
        ...current,
        status: isOpen ? 'COMPLETED' : 'OPEN',
        completedAt: isOpen ? now : null,
        updatedAt: now,
      })
      notify({
        text: isOpen ? 'Đã hoàn thành công việc.' : 'Đã mở lại công việc.',
        tone: 'success',
      })
    })
  }

  function startFocus(task: Task) {
    navigate('/focus', { state: { taskId: task.id, autoStart: true } })
  }

  function archiveProject(project: Project) {
    run(async () => {
      const current = await repos.projects.get(project.id)
      if (!current) throw new Error('Project no longer exists')
      const now = Math.max(Date.now(), current.updatedAt)
      const archive = current.archivedAt === null
      await repos.projects.save({ ...current, archivedAt: archive ? now : null, updatedAt: now })
      notify({ text: archive ? 'Đã lưu trữ dự án.' : 'Đã khôi phục dự án.', tone: 'success' })
    })
  }

  async function saveTask(task: Task) {
    await withBusy(async () => {
      const existing = panel?.id ? await repos.tasks.get(task.id) : undefined
      if (panel?.id && !existing) throw new Error('Task no longer exists')
      await repos.tasks.save(
        existing
          ? {
              ...task,
              status: existing.status,
              completedAt: existing.completedAt,
              updatedAt: Math.max(task.updatedAt, existing.updatedAt),
            }
          : task,
      )
      setPanel(null)
      notify({ text: panel?.id ? 'Đã lưu công việc.' : 'Đã tạo công việc.', tone: 'success' })
    })
  }

  async function saveProject(project: Project) {
    await withBusy(async () => {
      const existing = panel?.id ? await repos.projects.get(project.id) : undefined
      if (panel?.id && !existing) throw new Error('Project no longer exists')
      await repos.projects.save(
        existing
          ? {
              ...project,
              archivedAt: existing.archivedAt,
              updatedAt: Math.max(project.updatedAt, existing.updatedAt),
            }
          : project,
      )
      setPanel(null)
      notify({ text: panel?.id ? 'Đã lưu dự án.' : 'Đã tạo dự án.', tone: 'success' })
    })
  }

  function deleteSelected(request: DeleteRequest) {
    run(async () => {
      if (request.kind === 'project') {
        await repos.projects.delete(request.id)
        if (selectedId === request.id) closeProject()
      } else {
        await repos.tasks.delete(request.id)
      }
      setDeletion(null)
      notify({
        text: request.kind === 'project' ? 'Đã xóa dự án.' : 'Đã xóa công việc.',
        tone: 'success',
      })
    })
  }

  const taskActions: TaskActions = {
    onDetail: (task) => setPanel({ kind: 'task-detail', id: task.id }),
    onToggle: toggleTask,
    onFocus: startFocus,
  }

  return (
    <div className="ff-page-stack ff-work">
      {selected ? (
        <>
          <header className="ff-page-heading">
            <Button variant="ghost" className="ff-work-back" onClick={closeProject}>
              <ArrowLeft size={18} aria-hidden="true" /> Tất cả dự án
            </Button>
            <div className="ff-work-project-title">
              <ProjectIcon project={selected} />
              <h1>{projectTitle(selected)}</h1>
            </div>
            {selected.description && <p className="ff-page-description">{selected.description}</p>}
          </header>
          <section className="ff-work-project-summary" aria-label="Tiến độ dự án">
            {selected.archivedAt !== null && (
              <span className="ff-work-archived-label">Đã lưu trữ</span>
            )}
            <div className="ff-work-progress-line">
              <span>
                {selectedProgress.completedTasks}/{selectedProgress.totalTasks} việc đã xong
              </span>
              <strong>{selectedProgress.completionPercent}%</strong>
            </div>
            <ProgressIndicator
              label="Tiến độ hoàn thành công việc"
              value={selectedProgress.completionPercent}
            />
            <p>
              {selectedProgress.pomodoros} Pomodoro đã hoàn thành
              {selectedProgress.estimated > 0 ? ` / ${selectedProgress.estimated} dự kiến` : ''}
            </p>
            <div className="ff-work-project-actions">
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => setPanel({ kind: 'project-form', id: selected.id })}
              >
                <Pencil size={17} aria-hidden="true" /> Sửa dự án
              </Button>
              <Button variant="secondary" disabled={busy} onClick={() => archiveProject(selected)}>
                {selected.archivedAt === null ? (
                  <Archive size={17} aria-hidden="true" />
                ) : (
                  <ArchiveRestore size={17} aria-hidden="true" />
                )}
                {selected.archivedAt === null ? 'Lưu trữ' : 'Khôi phục'}
              </Button>
              <Button
                variant="danger"
                className="ff-work-project-delete"
                aria-label="Xóa dự án"
                disabled={busy}
                onClick={() =>
                  setDeletion({ kind: 'project', id: selected.id, title: selected.name })
                }
              >
                <Trash2 size={17} aria-hidden="true" />
              </Button>
            </div>
          </section>
        </>
      ) : (
        <header className="ff-page-heading">
          <p className="ff-eyebrow">KẾ HOẠCH</p>
          <h1>Công việc</h1>
          <p className="ff-page-description">Sắp xếp việc cần làm theo cách của bạn.</p>
        </header>
      )}

      {!selected && (
        <div className="ff-work-tabs" aria-label="Danh mục quản lý">
          <Button
            variant="ghost"
            aria-pressed={section === 'tasks'}
            onClick={() => setSection('tasks')}
          >
            <ListChecks size={18} aria-hidden="true" /> Công việc
          </Button>
          <Button
            variant="ghost"
            aria-pressed={section === 'projects'}
            onClick={() => setSection('projects')}
          >
            <FolderOpen size={18} aria-hidden="true" /> Dự án
          </Button>
        </div>
      )}

      {selectedId && !selected ? (
        <EmptyState
          title="Không tìm thấy dự án"
          description="Dự án có thể đã bị xóa ở nơi khác."
          action={<Button onClick={closeProject}>Về danh sách dự án</Button>}
        />
      ) : selected || section === 'tasks' ? (
        <>
          <div className="ff-work-list-heading">
            <h2>{selected ? 'Công việc trong dự án' : 'Danh sách'}</h2>
            <Button
              disabled={selected?.archivedAt != null}
              onClick={() => setPanel({ kind: 'task-form', id: null })}
            >
              <Plus size={18} aria-hidden="true" /> Thêm việc
            </Button>
          </div>
          <TaskFiltersPanel
            filters={usableFilters}
            projects={projects}
            scopeProject={Boolean(selected)}
            onChange={setFilters}
          />
          <span className="ff-work-result-count" role="status">
            {visible.length} công việc
          </span>
          {visible.length ? (
            <TasksList
              tasks={visible}
              projectMap={projectMap}
              focusCounts={focusCounts.byTask}
              actions={taskActions}
              loadingAction={busy}
            />
          ) : (
            <EmptyState
              title={
                tasks.length && (!selected || selectedTasks.length)
                  ? 'Không tìm thấy công việc'
                  : 'Chưa có công việc'
              }
              description={
                tasks.length && (!selected || selectedTasks.length)
                  ? 'Thử thay đổi từ khóa hoặc bộ lọc.'
                  : 'Thêm một việc để bắt đầu theo dõi tiến độ.'
              }
              action={
                tasks.length && (!selected || selectedTasks.length) ? (
                  <Button variant="secondary" onClick={() => setFilters(defaultTaskFilters)}>
                    Xóa bộ lọc
                  </Button>
                ) : undefined
              }
            />
          )}
        </>
      ) : (
        <>
          <div className="ff-work-list-heading">
            <h2>Dự án đang hoạt động</h2>
            <Button onClick={() => setPanel({ kind: 'project-form', id: null })}>
              <Plus size={18} aria-hidden="true" /> Thêm dự án
            </Button>
          </div>
          {openProjects.length ? (
            <ProjectsList
              projects={openProjects}
              tasks={tasks}
              projectFocusCounts={focusCounts.byProject}
              onOpen={openProject}
            />
          ) : (
            <EmptyState
              title="Chưa có dự án đang hoạt động"
              description="Nhóm các công việc liên quan vào một dự án."
            />
          )}
          {archivedProjects.length > 0 && (
            <details className="ff-work-archive">
              <summary>Đã lưu trữ ({archivedProjects.length})</summary>
              <ProjectsList
                projects={archivedProjects}
                tasks={tasks}
                projectFocusCounts={focusCounts.byProject}
                onOpen={openProject}
              />
            </details>
          )}
        </>
      )}

      {panel?.kind === 'project-form' && (panel.id === null || chosenProject) && (
        <ProjectEditor
          initial={chosenProject ?? null}
          busy={busy}
          onClose={() => setPanel(null)}
          onSave={saveProject}
        />
      )}
      {panel?.kind === 'task-form' && (panel.id === null || chosenTask) && (
        <TaskEditor
          initial={chosenTask ?? null}
          selectedProject={selected?.id ?? null}
          projects={projects}
          busy={busy}
          onClose={() => setPanel(null)}
          onSave={saveTask}
        />
      )}
      {panel?.kind === 'task-detail' && chosenTask && (
        <DetailSection
          task={chosenTask}
          project={chosenTask.projectId ? projectMap.get(chosenTask.projectId) : undefined}
          focusCount={focusCounts.byTask.get(chosenTask.id) ?? 0}
          busy={busy}
          onClose={() => setPanel(null)}
          onFocus={() => startFocus(chosenTask)}
          onToggle={() => toggleTask(chosenTask)}
          onEdit={() => setPanel({ kind: 'task-form', id: chosenTask.id })}
          onDelete={() => {
            setPanel(null)
            setDeletion({ kind: 'task', id: chosenTask.id, title: chosenTask.title })
          }}
        />
      )}
      {deletion && (
        <ConfirmDialog
          open
          title={deletion.kind === 'project' ? 'Xóa dự án?' : 'Xóa công việc?'}
          description={
            deletion.kind === 'project'
              ? `“${deletion.title}” sẽ bị xóa. Các công việc được giữ lại nhưng không còn thuộc dự án. Lịch sử tập trung vẫn được giữ.`
              : `“${deletion.title}” sẽ bị xóa. Lịch sử tập trung của việc này vẫn được giữ.`
          }
          destructive
          busy={busy}
          confirmLabel={deletion.kind === 'project' ? 'Xóa dự án' : 'Xóa công việc'}
          onClose={() => setDeletion(null)}
          onConfirm={() => deleteSelected(deletion)}
        />
      )}
    </div>
  )
}
