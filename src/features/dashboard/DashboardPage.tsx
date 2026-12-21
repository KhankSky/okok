import { useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  Archive,
  ArrowDownRight,
  ArrowUpRight,
  Check,
  ChevronRight,
  CircleCheck,
  Clock3,
  Folder,
  ListTodo,
  Play,
  Plus,
  Timer,
  Zap,
} from 'lucide-react'
import {
  BottomSheet,
  Button,
  EmptyState,
  ErrorState,
  Input,
  ProgressIndicator,
  Select,
  Skeleton,
  useToast,
} from '../../components/ui'
import { getRepositories } from '../../database'
import type { FocusFlowRepositories } from '../../database'
import type { Project, Task } from '../../types/domain'
import { colorForProject, projectIconComponents } from '../projects/model'
import { formatLocalDate } from '../tasks/queries'
import type { FocusTimerSnapshot } from '../timer/engine'
import { phaseLabels } from '../timer/format'
import { useFocusRuntime, useTimerSelection } from '../timer/runtime'
import { useDashboardData, useDashboardDay } from './data'
import {
  formatFocusTime,
  localDay,
  projectCounts,
  smartLists,
  smartTaskLists,
  summarizeDay,
} from './model'
import type { SmartListId } from './model'
import './dashboard.css'

const getActive = (snapshot: FocusTimerSnapshot) => snapshot.active
const descriptions: Record<SmartListId, string> = {
  today: 'Các công việc được lên lịch hôm nay sẽ hiện ở đây.',
  inbox: 'Đây là nơi tập hợp việc đang chờ chưa có ngày thực hiện.',
  tomorrow: 'Chưa có việc nào được lên lịch ngày mai.',
  'next-seven': 'Tính từ ngày mai đến hết bảy ngày theo giờ thiết bị.',
  overdue: 'Không có công việc đang chờ nào quá ngày.',
  completed: 'Các công việc bạn đánh dấu hoàn thành sẽ hiện ở đây.',
}

type QuickSchedule = 'none' | 'today' | 'tomorrow'

function DashboardHeading({ date }: { date: number }) {
  const weekday = new Intl.DateTimeFormat('vi-VN', { weekday: 'long' }).format(date)
  const calendarLabel = `${weekday} · ${formatLocalDate(localDay(date).key)}`
  return (
    <header className="ff-page-heading ff-dash-heading">
      <p className="ff-eyebrow">NHỊP LÀM VIỆC CỦA BẠN</p>
      <h1>FocusFlow</h1>
      <p className="ff-page-description">{calendarLabel}</p>
    </header>
  )
}

function QuickTaskSheet({
  open,
  title,
  when,
  busy,
  problem,
  setTitle,
  setWhen,
  close,
  submit,
}: {
  open: boolean
  title: string
  when: QuickSchedule
  busy: boolean
  problem: string
  setTitle: (value: string) => void
  setWhen: (value: QuickSchedule) => void
  close: () => void
  submit: (event: FormEvent<HTMLFormElement>) => void
}) {
  return (
    <BottomSheet
      open={open}
      title="Thêm công việc nhanh"
      description="Ghi lại việc tiếp theo, rồi quay lại tập trung."
      onClose={close}
      dismissible={!busy}
    >
      <form className="ff-dash-form" onSubmit={submit} noValidate>
        <Input
          label="Tên công việc"
          value={title}
          maxLength={120}
          required
          disabled={busy}
          data-initial-focus=""
          error={problem || undefined}
          onChange={(event) => setTitle(event.target.value)}
        />
        <Select
          label="Lên lịch"
          value={when}
          disabled={busy}
          onChange={(event) => {
            const value = event.target.value
            if (value === 'none' || value === 'today' || value === 'tomorrow') setWhen(value)
          }}
        >
          <option value="none">Chưa lên lịch · Hộp thư</option>
          <option value="today">Hôm nay</option>
          <option value="tomorrow">Ngày mai</option>
        </Select>
        <Button busy={busy} type="submit">
          Lưu công việc
        </Button>
      </form>
    </BottomSheet>
  )
}

function DashboardTaskList({
  tasks,
  projects,
  list,
  busy,
  toggle,
  focus,
}: {
  tasks: Task[]
  projects: ReadonlyMap<string, Project>
  list: SmartListId
  busy: boolean
  toggle: (task: Task) => void
  focus: (task: Task) => void
}) {
  if (!tasks.length)
    return (
      <EmptyState
        title={list === 'today' ? 'Hôm nay chưa có công việc' : 'Không có công việc'}
        description={descriptions[list]}
        icon={<ListTodo size={23} aria-hidden="true" />}
      />
    )
  return (
    <ul className="ff-dash-task-list" aria-label="Công việc trong danh sách đã chọn">
      {tasks.map((task) => {
        const complete = task.status === 'COMPLETED'
        const project = task.projectId === null ? undefined : projects.get(task.projectId)
        const subtitle = [project?.name, formatLocalDate(task.scheduledDate)]
          .filter(Boolean)
          .join(' · ')
        return (
          <li key={task.id} className="ff-dash-task">
            <Button
              variant="ghost"
              className="ff-icon-button ff-dash-task-toggle"
              aria-label={`${complete ? 'Mở lại' : 'Hoàn thành'} ${task.title}`}
              disabled={busy}
              onClick={() => toggle(task)}
            >
              <span
                className={
                  complete ? 'ff-dash-task-mark ff-dash-task-mark--done' : 'ff-dash-task-mark'
                }
              >
                {complete && <Check size={15} aria-hidden="true" />}
              </span>
            </Button>
            <span className="ff-dash-task-copy">
              <strong data-complete={complete || undefined}>{task.title}</strong>
              <small>{subtitle || 'Chưa lên lịch'}</small>
            </span>
            {!complete && (
              <Button
                variant="ghost"
                className="ff-icon-button ff-dash-task-focus"
                aria-label={`Tập trung: ${task.title}`}
                disabled={busy}
                onClick={() => focus(task)}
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

function ProjectSummary({
  project,
  count,
}: {
  project: Project
  count: { total: number; done: number } | undefined
}) {
  const Icon = projectIconComponents[project.icon] ?? Folder
  const total = count?.total ?? 0
  const done = count?.done ?? 0
  const destination = `/tasks?${new URLSearchParams({ project: project.id })}`
  return (
    <li>
      <Link className="ff-dash-project" to={destination} aria-label={`Mở dự án: ${project.name}`}>
        <span className="ff-dash-project-icon" style={{ color: colorForProject(project.color) }}>
          <Icon size={19} aria-hidden="true" />
        </span>
        <span className="ff-dash-project-copy">
          <strong>{project.name}</strong>
          <small>{total ? `${done}/${total} hoàn thành` : 'Chưa có công việc'}</small>
        </span>
        <ChevronRight size={17} aria-hidden="true" />
      </Link>
    </li>
  )
}

export function DashboardPage({ repositories }: { repositories?: FocusFlowRepositories } = {}) {
  const repos = repositories ?? getRepositories()
  const day = useDashboardDay()
  const [retry, setRetry] = useState(0)
  const read = useDashboardData(repos, day, retry)
  const { timer, ready, armSound } = useFocusRuntime()
  const active = useTimerSelection(getActive)
  const { notify } = useToast()
  const navigate = useNavigate()
  const [list, setList] = useState<SmartListId>('today')
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState(false)
  const [title, setTitle] = useState('')
  const [when, setWhen] = useState<QuickSchedule>('today')
  const [problem, setProblem] = useState('')
  const pending = useRef(false)
  const data = read.status === 'ready' ? read.value : null
  const lists = useMemo(
    () => (data ? smartTaskLists(data.tasks, data.projects, day) : null),
    [data, day],
  )
  const stats = useMemo(
    () => (data ? summarizeDay(data.tasks, data.sessions, day) : null),
    [data, day],
  )
  const counts = useMemo(() => projectCounts(data?.tasks ?? []), [data?.tasks])
  const projectMap = useMemo(
    () => new Map(data?.projects.map((project) => [project.id, project])),
    [data?.projects],
  )

  async function action(work: () => Promise<void>, error: string) {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    try {
      await work()
    } catch {
      notify({ text: error, tone: 'error' })
    } finally {
      pending.current = false
      setBusy(false)
    }
  }

  function openQuickAdd() {
    setTitle('')
    setWhen(list === 'today' ? 'today' : list === 'tomorrow' ? 'tomorrow' : 'none')
    setProblem('')
    setEditing(true)
  }

  function saveQuickTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const value = title.trim()
    if (!value) {
      setProblem('Hãy nhập tên công việc.')
      return
    }
    void action(async () => {
      const timestamp = Date.now()
      const current = localDay(timestamp)
      await repos.tasks.save({
        id: globalThis.crypto.randomUUID(),
        projectId: null,
        title: value,
        description: '',
        notes: '',
        priority: 'P4',
        estimatedPomodoros: 0,
        scheduledDate:
          when === 'today' ? current.key : when === 'tomorrow' ? current.tomorrow : null,
        status: 'OPEN',
        completedAt: null,
        createdAt: timestamp,
        updatedAt: timestamp,
      })
      setEditing(false)
      setList(when === 'none' ? 'inbox' : when)
      notify({ text: 'Đã thêm công việc.', tone: 'success' })
    }, 'Chưa thể thêm công việc. Dữ liệu chưa được lưu.')
  }

  function toggleTask(task: Task) {
    void action(async () => {
      const current = await repos.tasks.get(task.id)
      if (!current) {
        notify({ text: 'Công việc không còn tồn tại.', tone: 'info' })
        return
      }
      const complete = current.status !== 'COMPLETED'
      const now = Math.max(Date.now(), current.updatedAt)
      await repos.tasks.save({
        ...current,
        status: complete ? 'COMPLETED' : 'OPEN',
        completedAt: complete ? now : null,
        updatedAt: now,
      })
      notify({
        text: complete ? 'Đã hoàn thành công việc.' : 'Đã mở lại công việc.',
        tone: 'success',
      })
    }, 'Chưa thể cập nhật công việc.')
  }

  function quickFocus() {
    if (!ready || !data) return
    const snapshot = timer.getSnapshot()
    if (!snapshot.active || snapshot.state === 'PAUSED') armSound()
    void action(async () => {
      const current = timer.getSnapshot()
      if (current.state === 'PAUSED') await timer.resume()
      else if (!current.active)
        await timer.start({
          type: 'FOCUS',
          context: { taskId: null, projectId: null, taskTitle: null, projectName: null },
          configuration: data.settings,
        })
      void navigate('/focus')
    }, 'Chưa thể mở phiên tập trung. Vui lòng thử lại.')
  }

  if (read.status === 'error')
    return (
      <div className="ff-page-stack">
        <DashboardHeading date={day.start} />
        <ErrorState
          description="Không đọc được dữ liệu tổng quan trên thiết bị này."
          action={
            <Button variant="secondary" onClick={() => setRetry((value) => value + 1)}>
              Thử lại
            </Button>
          }
        />
      </div>
    )
  if (!data || !lists || !stats)
    return (
      <div className="ff-page-stack">
        <DashboardHeading date={day.start} />
        <Skeleton label="Đang tải tổng quan hôm nay" />
      </div>
    )

  const runningProjects = data.projects.filter((project) => project.archivedAt === null)
  const archived = data.projects.filter((project) => project.archivedAt !== null)
  const goal = Math.max(1, data.settings.dailyGoal)
  const listLabel = smartLists.find(({ id }) => id === list)?.label ?? 'Hôm nay'
  return (
    <div className="ff-page-stack ff-dashboard">
      <DashboardHeading date={day.start} />
      <section className="ff-dash-hero" aria-labelledby="dash-today">
        <header>
          <span className="ff-dash-hero-icon">
            <Zap size={21} aria-hidden="true" />
          </span>
          <h2 id="dash-today">Hôm nay</h2>
          <span className="ff-dash-live-label">GIỜ ĐỊA PHƯƠNG</span>
        </header>
        <div className="ff-dash-hero-total">
          <strong>{formatFocusTime(stats.focusMs)}</strong>
          <span>Tập trung đã ghi</span>
        </div>
        <dl className="ff-dash-metrics">
          <div>
            <dt>
              <Timer size={15} aria-hidden="true" /> Pomodoro
            </dt>
            <dd>{stats.pomodoros}</dd>
          </div>
          <div>
            <dt>
              <CircleCheck size={15} aria-hidden="true" /> Việc hoàn thành
            </dt>
            <dd>{stats.finishedTasks}</dd>
          </div>
        </dl>
        <div className="ff-dash-goal">
          <p>
            <span>Mục tiêu hôm nay</span>
            <strong>
              {stats.pomodoros}/{goal}
            </strong>
          </p>
          <ProgressIndicator
            label="Tiến độ mục tiêu Pomodoro hôm nay"
            max={goal}
            value={stats.pomodoros}
          />
        </div>
      </section>
      <div className="ff-dash-actions" role="group" aria-label="Thao tác nhanh">
        <Button className="ff-dash-primary" disabled={!ready || busy} onClick={quickFocus}>
          {active ? <Clock3 size={17} aria-hidden="true" /> : <Play size={17} aria-hidden="true" />}
          {active ? 'Tiếp tục phiên' : 'Tập trung nhanh'}
        </Button>
        <Button variant="secondary" disabled={busy} onClick={openQuickAdd}>
          <Plus size={18} aria-hidden="true" /> Thêm việc
        </Button>
      </div>
      {active && (
        <p className="ff-dash-active">
          Đang có phiên {phaseLabels[active.type].toLocaleLowerCase('vi-VN')}
          {active.taskTitle ? ` · ${active.taskTitle}` : ''}
          {active.state === 'PAUSED' ? ' (tạm dừng)' : ''}
        </p>
      )}
      <section className="ff-dash-section" aria-labelledby="dash-smart">
        <header className="ff-dash-section-header">
          <h2 id="dash-smart">Danh sách thông minh</h2>
          <Link to="/tasks" aria-label="Mở tất cả công việc">
            Quản lý <ArrowUpRight size={16} aria-hidden="true" />
          </Link>
        </header>
        <div className="ff-dash-tabs" role="group" aria-label="Lọc danh sách thông minh">
          {smartLists.map(({ id, label }) => (
            <Button
              key={id}
              variant="secondary"
              aria-label={label}
              aria-pressed={id === list}
              onClick={() => setList(id)}
            >
              {label}
              <span aria-hidden="true">{lists[id].length}</span>
            </Button>
          ))}
        </div>
        <div className="ff-dash-list-heading">
          <h3>{listLabel}</h3>
          <span>{lists[list].length} việc</span>
        </div>
        <DashboardTaskList
          tasks={lists[list]}
          projects={projectMap}
          list={list}
          busy={busy}
          toggle={toggleTask}
          focus={(task) => {
            armSound()
            void navigate('/focus', { state: { taskId: task.id, autoStart: true } })
          }}
        />
      </section>
      <section className="ff-dash-section" aria-labelledby="dash-projects">
        <header className="ff-dash-section-header">
          <h2 id="dash-projects">Dự án</h2>
          <Link to="/tasks" aria-label="Mở quản lý công việc và dự án">
            Xem công việc <ArrowUpRight size={16} aria-hidden="true" />
          </Link>
        </header>
        {runningProjects.length ? (
          <ul className="ff-dash-project-list">
            {runningProjects.map((project) => (
              <ProjectSummary key={project.id} project={project} count={counts.get(project.id)} />
            ))}
          </ul>
        ) : (
          <EmptyState
            title="Chưa có dự án đang hoạt động"
            description="Tạo dự án trong mục Công việc để xem tiến độ ở đây."
            icon={<Folder size={24} aria-hidden="true" />}
          />
        )}
        {archived.length > 0 && (
          <details className="ff-dash-project-archive">
            <summary>
              <Archive size={18} aria-hidden="true" /> Lưu trữ ({archived.length}){' '}
              <ArrowDownRight size={16} aria-hidden="true" />
            </summary>
            <ul className="ff-dash-project-list">
              {archived.map((project) => (
                <ProjectSummary key={project.id} project={project} count={counts.get(project.id)} />
              ))}
            </ul>
          </details>
        )}
      </section>
      <QuickTaskSheet
        open={editing}
        title={title}
        when={when}
        busy={busy}
        problem={problem}
        setTitle={(value) => {
          setTitle(value)
          if (problem) setProblem('')
        }}
        setWhen={setWhen}
        close={() => setEditing(false)}
        submit={saveQuickTask}
      />
    </div>
  )
}
