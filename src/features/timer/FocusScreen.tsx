import { liveQuery } from 'dexie'
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  ChevronRight,
  CircleCheck,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  Square,
  Timer,
} from 'lucide-react'
import { Button, ConfirmDialog, ErrorState, Select, Skeleton, useToast } from '../../components/ui'
import { getRepositories } from '../../database'
import type { SessionContext, SessionType, Task } from '../../types/domain'
import { sessionTypes } from '../../types/domain'
import { plannedDurationMs } from './engine'
import type { FocusTimerSnapshot } from './engine'
import { formatCountdown, formatDeadline, phaseLabels, secondsRemaining } from './format'
import { useFocusRuntime, useFocusUi, useTimerSelection } from './runtime'
import './focus.css'

const readState = (snapshot: FocusTimerSnapshot) => snapshot.state
const readActive = (snapshot: FocusTimerSnapshot) => snapshot.active
const readType = (snapshot: FocusTimerSnapshot) => snapshot.type
const readNextType = (snapshot: FocusTimerSnapshot) => snapshot.nextType
const readSeconds = (snapshot: FocusTimerSnapshot) => secondsRemaining(snapshot.remainingMs)
const readCycle = (snapshot: FocusTimerSnapshot) => snapshot.completedFocusInCycle
const readLastSession = (snapshot: FocusTimerSnapshot) => snapshot.lastSession

const quickContext: SessionContext = {
  taskId: null,
  projectId: null,
  taskTitle: null,
  projectName: null,
}

type Risk = 'reset' | 'stop' | 'skip'
const risks = {
  reset: {
    title: 'Đặt lại phiên này?',
    description: 'Thời gian đã tập trung trong phiên này sẽ không được ghi vào lịch sử.',
    label: 'Đặt lại',
  },
  stop: {
    title: 'Dừng phiên này?',
    description:
      'FocusFlow sẽ lưu thời gian thực tế đã thực hiện, nhưng không tính đây là một Pomodoro hoàn thành.',
    label: 'Dừng phiên',
  },
  skip: {
    title: 'Bỏ qua giờ nghỉ?',
    description: 'Giờ nghỉ sẽ kết thúc sớm và bộ đếm sẵn sàng cho phiên tập trung tiếp theo.',
    label: 'Bỏ qua',
  },
} as const

function readRequest(value: unknown): { taskId: string; autoStart: boolean } | null {
  if (
    typeof value !== 'object' ||
    value === null ||
    !('taskId' in value) ||
    typeof value.taskId !== 'string'
  )
    return null
  return { taskId: value.taskId, autoStart: 'autoStart' in value && value.autoStart === true }
}

function useTimerActions() {
  const { notify } = useToast()
  const [pending, setPending] = useState(false)
  const inFlight = useRef(false)
  const run = useCallback(
    async (action: () => Promise<void>) => {
      if (inFlight.current) return false
      inFlight.current = true
      setPending(true)
      try {
        await action()
        return true
      } catch {
        notify({ text: 'Chưa thể thực hiện thao tác. Vui lòng thử lại.', tone: 'error' })
        return false
      } finally {
        inFlight.current = false
        setPending(false)
      }
    },
    [notify],
  )
  return { pending, run }
}

function TimerReadout({ active, durationMs }: { active: boolean; durationMs: number }) {
  const engineSeconds = useTimerSelection(readSeconds)
  const planned = Math.max(1, secondsRemaining(durationMs))
  const seconds = active ? engineSeconds : planned
  const progress = Math.max(0, Math.min(100, (100 * seconds) / planned))
  return (
    <div className="ff-focus-dial">
      <svg viewBox="0 0 200 200" aria-hidden="true" className="ff-focus-ring">
        <circle className="ff-focus-ring-rail" cx="100" cy="100" r="92" />
        <circle
          className="ff-focus-ring-value"
          cx="100"
          cy="100"
          r="92"
          pathLength="100"
          strokeDasharray={100}
          strokeDashoffset={100 - progress}
          transform="rotate(-90 100 100)"
        />
      </svg>
      <div className="ff-focus-dial-inner">
        <span className="ff-focus-dial-kicker">THỜI GIAN CÒN LẠI</span>
        <span role="timer" aria-live="off" className="ff-focus-time">
          {formatCountdown(seconds)}
        </span>
      </div>
    </div>
  )
}

function TaskProgress({ id, estimate }: { id: string; estimate: number }) {
  const [measurement, setMeasurement] = useState<{ id: string; count: number } | null>(null)
  useEffect(() => {
    const subscription = liveQuery(async () => {
      const sessions = await getRepositories().sessions.query({ taskId: id })
      return sessions.reduce(
        (count, session) =>
          session.type === 'FOCUS' && session.status === 'COMPLETED' ? count + 1 : count,
        0,
      )
    }).subscribe({
      next: (count) => setMeasurement({ id, count }),
      error: () => setMeasurement(null),
    })
    return () => subscription.unsubscribe()
  }, [id])

  if (measurement?.id !== id) return null
  return (
    <span className="ff-focus-task-progress">
      {measurement.count}
      {estimate > 0 ? `/${estimate}` : ''} Pomodoro hoàn thành cho công việc
    </span>
  )
}

function Immersive({ close, children }: { close: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const dismiss = useRef<HTMLButtonElement>(null)
  const heading = useId()
  useEffect(() => {
    const node = dialog.current
    if (!node) return
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null
    if (typeof node.showModal === 'function') node.showModal()
    else node.setAttribute('open', '')
    dismiss.current?.focus({ preventScroll: true })
    return () => {
      if (typeof node.close === 'function') node.close()
      else node.removeAttribute('open')
      if (trigger?.isConnected) trigger.focus({ preventScroll: true })
    }
  }, [])
  return (
    <dialog
      ref={dialog}
      className="ff-immersive"
      aria-labelledby={heading}
      onCancel={(event) => {
        event.preventDefault()
        close()
      }}
    >
      <div className="ff-immersive-frame">
        <header>
          <h2 id={heading}>Chế độ tập trung</h2>
          <Button
            ref={dismiss}
            variant="ghost"
            className="ff-icon-button"
            aria-label="Thoát toàn màn hình"
            onClick={close}
          >
            <Minimize2 size={21} aria-hidden="true" />
          </Button>
        </header>
        {children}
      </div>
    </dialog>
  )
}

export function FocusScreen() {
  const { timer, data, ready, failed, reload, armSound, wake } = useFocusRuntime()
  const { notify } = useToast()
  const navigate = useNavigate()
  const location = useLocation()
  const { pending, run } = useTimerActions()
  const [immersive, setImmersive] = useState(false)
  const expandButton = useRef<HTMLButtonElement>(null)
  const [risk, setRisk] = useState<Risk | null>(null)
  const selectedTaskId = useFocusUi((state) => state.selectedTaskId)
  const selectTask = useFocusUi((state) => state.selectTask)
  const active = useTimerSelection(readActive)
  const state = useTimerSelection(readState)
  const selectedType = useTimerSelection(readType)
  const suggested = useTimerSelection(readNextType)
  const cycle = useTimerSelection(readCycle)
  const lastSession = useTimerSelection(readLastSession)
  const received = useRef<string | undefined>(undefined)
  const request = useMemo(() => readRequest(location.state), [location.state])
  const available = useMemo(
    () =>
      data?.tasks.filter(
        (task) =>
          task.status === 'OPEN' &&
          !data.projects.some(
            (project) => project.id === task.projectId && project.archivedAt !== null,
          ),
      ) ?? [],
    [data],
  )
  const chosen = available.find((task) => task.id === selectedTaskId)
  const activeTask = active?.taskId
    ? data?.tasks.find((task) => task.id === active.taskId)
    : undefined
  const settings = data?.settings
  const mode = active?.type ?? (state === 'COMPLETED' ? suggested : selectedType)
  const isPaused = state === 'PAUSED'
  const isRunning = state === 'RUNNING'

  const contextFor = useCallback(
    (task?: Task): SessionContext =>
      task
        ? {
            taskId: task.id,
            projectId: task.projectId,
            taskTitle: task.title,
            projectName:
              data?.projects.find((project) => project.id === task.projectId)?.name ?? null,
          }
        : quickContext,
    [data],
  )
  const start = useCallback(
    (type: SessionType, task?: Task, gesture = false) => {
      if (!settings) return Promise.resolve(false)
      if (gesture) armSound()
      return run(() => timer.start({ type, context: contextFor(task), configuration: settings }))
    },
    [settings, run, timer, contextFor, armSound],
  )

  useEffect(() => {
    if (!ready || !request || received.current === location.key) return
    received.current = location.key
    const task = available.find((item) => item.id === request.taskId)
    // Consume route history state independently of the database's authoritative single slot.
    // A refresh, Back navigation or StrictMode effect replay must not begin a second timer.
    queueMicrotask(() => {
      void navigate('/focus', { replace: true, state: null })
      if (!task) {
        notify({
          text: 'Công việc này không còn sẵn sàng. Bạn có thể chọn việc khác.',
          tone: 'info',
        })
        return
      }
      selectTask(task.id)
      if (timer.getSnapshot().active) {
        notify({
          text: 'Phiên hiện tại vẫn tiếp tục. Đã chọn công việc cho phiên sau.',
          tone: 'info',
        })
      } else if (request.autoStart)
        void start('FOCUS', task, navigator.userActivation?.isActive === true)
    })
  }, [available, location.key, navigate, notify, ready, request, selectTask, start, timer])

  const titleId = useId()
  const expand = () => setImmersive(true)
  const exitImmersive = () => {
    setImmersive(false)
    requestAnimationFrame(() => expandButton.current?.focus({ preventScroll: true }))
  }

  const confirmRisk = async () => {
    const action = risk
    if (!action) return
    const success = await run(() =>
      action === 'reset' ? timer.reset() : action === 'stop' ? timer.stop() : timer.skipBreak(),
    )
    if (success) setRisk(null)
  }

  const activate = () => {
    if (isRunning) void run(() => timer.pause())
    else if (isPaused) {
      armSound()
      void run(() => timer.resume())
    } else void start(mode, chosen, true)
  }

  const riskDialog = risk ? (
    <ConfirmDialog
      open
      destructive={risk !== 'skip'}
      busy={pending}
      title={risks[risk].title}
      description={risks[risk].description}
      confirmLabel={risks[risk].label}
      onClose={() => setRisk(null)}
      onConfirm={() => void confirmRisk()}
    />
  ) : null

  if (failed)
    return (
      <div className="ff-page-stack">
        <h1 className="ff-focus-title">Tập trung</h1>
        <ErrorState
          description="Không đọc được dữ liệu tập trung trên thiết bị này."
          action={
            <Button variant="secondary" onClick={reload}>
              Thử lại
            </Button>
          }
        />
      </div>
    )
  if (!ready || !settings)
    return (
      <div className="ff-page-stack">
        <h1 className="ff-focus-title">Tập trung</h1>
        <Skeleton label="Đang khôi phục phiên tập trung" />
      </div>
    )

  const duration = plannedDurationMs(mode, active?.configuration ?? settings)
  const taskTitle = active ? active.taskTitle : chosen?.title
  const projectTitle = active
    ? active.projectName
    : data?.projects.find((project) => project.id === chosen?.projectId)?.name
  const task = active ? activeTask : chosen
  const status = isRunning
    ? 'ĐANG TIẾP DIỄN'
    : isPaused
      ? 'ĐANG TẠM DỪNG'
      : state === 'COMPLETED'
        ? 'PHIÊN TRƯỚC ĐÃ HOÀN THÀNH'
        : state === 'STOPPED'
          ? 'PHIÊN TRƯỚC ĐÃ DỪNG'
          : 'SẴN SÀNG'
  const controlLabel = isRunning
    ? 'Tạm dừng'
    : isPaused
      ? 'Tiếp tục'
      : mode === 'FOCUS'
        ? 'Bắt đầu tập trung'
        : 'Bắt đầu nghỉ'
  const limit = active?.configuration.longBreakInterval ?? settings.longBreakInterval

  const panel = (
    <section
      className={`ff-focus-panel ff-focus-panel--${mode.toLowerCase()}`}
      aria-label="Bộ đếm Pomodoro"
    >
      <div className="ff-focus-modes" role="group" aria-label="Loại phiên">
        {sessionTypes.map((type) => (
          <Button
            key={type}
            variant={mode === type ? 'secondary' : 'ghost'}
            aria-pressed={mode === type}
            disabled={active !== null || pending}
            onClick={() =>
              void run(() =>
                timer.select({ type, context: contextFor(chosen), configuration: settings }),
              )
            }
          >
            {phaseLabels[type]}
          </Button>
        ))}
      </div>
      <div className="ff-focus-status" role="status">
        <span aria-hidden="true" />
        {status}
      </div>
      <TimerReadout active={active !== null} durationMs={duration} />
      <div className="ff-focus-meta">
        <span>
          <CircleCheck size={16} aria-hidden="true" /> Chu kỳ {Math.min(cycle, limit)}/{limit}
        </span>
        {active?.expectedEndAt != null && (
          <span>
            <Timer size={16} aria-hidden="true" /> Kết thúc {formatDeadline(active.expectedEndAt)}
          </span>
        )}
      </div>
      {settings.wakeLockEnabled && isRunning && wake === 'unavailable' && (
        <p className="ff-focus-device-note">
          Thiết bị chưa cho phép giữ màn hình sáng. Đồng hồ vẫn tính lại khi mở app.
        </p>
      )}
      {(isRunning || isPaused) && taskTitle && (
        <p className="ff-focus-current">
          <span>{projectTitle || 'Công việc'}</span>
          <strong>{taskTitle}</strong>
        </p>
      )}
      {task && <TaskProgress id={task.id} estimate={task.estimatedPomodoros} />}
      {!active && lastSession?.status === 'COMPLETED' && state === 'COMPLETED' && (
        <p className="ff-focus-summary">
          Gợi ý tiếp theo: {phaseLabels[suggested].toLocaleLowerCase('vi-VN')}.
        </p>
      )}
      <Button className="ff-focus-primary" disabled={pending} onClick={activate}>
        {isRunning ? <Pause size={20} aria-hidden="true" /> : <Play size={20} aria-hidden="true" />}
        {controlLabel}
      </Button>
      {(active || mode !== 'FOCUS') && (
        <div className="ff-focus-secondary">
          {active && (
            <Button variant="secondary" disabled={pending} onClick={() => setRisk('reset')}>
              <RotateCcw size={16} aria-hidden="true" /> Đặt lại
            </Button>
          )}
          {active && (
            <Button variant="secondary" disabled={pending} onClick={() => setRisk('stop')}>
              <Square size={15} aria-hidden="true" /> Dừng
            </Button>
          )}
          {mode !== 'FOCUS' && (
            <Button
              variant="ghost"
              disabled={pending}
              onClick={() => {
                if (active) setRisk('skip')
                else void run(() => timer.skipBreak())
              }}
            >
              <SkipForward size={17} aria-hidden="true" /> Bỏ qua nghỉ
            </Button>
          )}
        </div>
      )}
    </section>
  )

  return (
    <div className="ff-page-stack">
      <header className="ff-focus-header">
        <div className="ff-page-heading">
          <p className="ff-eyebrow">PHIÊN POMODORO</p>
          <h1 id={titleId}>Tập trung</h1>
        </div>
        <Button
          variant="secondary"
          ref={expandButton}
          className="ff-icon-button"
          aria-label="Mở chế độ toàn màn hình"
          onClick={expand}
        >
          <Maximize2 size={19} aria-hidden="true" />
        </Button>
      </header>
      {immersive ? (
        <Immersive close={exitImmersive}>
          {panel}
          {riskDialog}
        </Immersive>
      ) : (
        <>
          {panel}
          {riskDialog}
        </>
      )}
      {!active && (
        <section className="ff-focus-context" aria-label="Công việc cho phiên tiếp theo">
          <Select
            label="Công việc cho phiên này"
            value={chosen?.id ?? ''}
            disabled={pending}
            onChange={(event) => selectTask(event.currentTarget.value)}
            hint={
              projectTitle
                ? `Dự án: ${projectTitle}`
                : 'Có thể tập trung ngay mà không cần chọn việc.'
            }
          >
            <option value="">Tập trung nhanh · Không gắn công việc</option>
            {available.map((task) => (
              <option key={task.id} value={task.id}>
                {task.title}
              </option>
            ))}
          </Select>
        </section>
      )}
      <Link className="ff-button ff-button--secondary" to="/history">
        Lịch sử phiên <ChevronRight size={16} aria-hidden="true" />
      </Link>
      <p className="ff-focus-footnote">
        Đồng hồ tự khớp lại khi bạn quay về app. Âm báo có thể không phát khi màn hình khóa.
      </p>
    </div>
  )
}

export function MiniTimer() {
  const location = useLocation()
  const { armSound, timer, ready } = useFocusRuntime()
  const state = useTimerSelection(readState)
  const active = useTimerSelection(readActive)
  const seconds = useTimerSelection(readSeconds)
  const { pending, run } = useTimerActions()
  if (!ready || location.pathname === '/focus' || !active) return null

  const pause = state === 'RUNNING'
  const control = pause ? 'Tạm dừng phiên' : 'Tiếp tục phiên'
  return (
    <aside className="ff-mini-timer" aria-label="Phiên đang mở">
      <Link to="/focus" className="ff-mini-link" aria-label="Về màn hình tập trung">
        <Timer size={20} aria-hidden="true" />
        <span>
          <strong>{phaseLabels[active.type]}</strong>
          <span role="timer" aria-live="off">
            {formatCountdown(seconds)}
          </span>
        </span>
        <ChevronRight size={17} aria-hidden="true" />
      </Link>
      <Button
        variant="secondary"
        className="ff-icon-button"
        aria-label={control}
        disabled={pending}
        onClick={() => {
          if (!pause) armSound()
          void run(() => (pause ? timer.pause() : timer.resume()))
        }}
      >
        {pause ? <Pause size={17} aria-hidden="true" /> : <Play size={17} aria-hidden="true" />}
      </Button>
    </aside>
  )
}
