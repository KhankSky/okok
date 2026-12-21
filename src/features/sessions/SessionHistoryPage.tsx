import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { CalendarClock, Clock3, Pencil, SlidersHorizontal, Trash2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import {
  BottomSheet,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Input,
  Select,
  Skeleton,
  useToast,
} from '../../components/ui'
import {
  createRepositories,
  getDatabase,
  getRepositories,
  type FocusFlowDatabase,
  type FocusFlowRepositories,
} from '../../database'
import type { Project, Session, Task } from '../../types/domain'
import {
  calendarDayLabel,
  filterError,
  filterSessions,
  groupSessionsByEndDay,
  historyDuration,
  historyLinkOptions,
  initialHistoryFilters,
  sessionEditorValues,
  SessionEditError,
  sessionStatusName,
  sessionTimeLabel,
  sessionTypeName,
  type HistoryFilters,
  type HistoryLinkFilter,
  type SessionEdit,
} from './model'
import {
  createSessionHistoryService,
  StaleSessionError,
  type SessionHistoryService,
} from './service'
import './history.css'

interface HistoryData {
  sessions: Session[]
  tasks: Task[]
  projects: Project[]
}

type LoadState =
  { status: 'loading' } | { status: 'loaded'; data: HistoryData } | { status: 'error' }

const pageSize = 50

function useHistory(service: SessionHistoryService, attempt: number) {
  const [state, setState] = useState<LoadState>({ status: 'loading' })
  useEffect(() => {
    const subscription = service.observe().subscribe({
      next: (data) => setState({ status: 'loaded', data }),
      error: () => setState({ status: 'error' }),
    })
    return () => subscription.unsubscribe()
  }, [service, attempt])
  return state
}

function sessionDisplayTitle(session: Session) {
  if (session.type !== 'FOCUS') return sessionTypeName[session.type]
  return session.taskTitle ?? 'Tập trung nhanh'
}

function SessionEditor({
  session,
  service,
  close,
}: {
  session: Session
  service: SessionHistoryService
  close: () => void
}) {
  const [edit, setEdit] = useState(() => sessionEditorValues(session))
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [fieldError, setFieldError] = useState<SessionEditError | null>(null)
  const { notify } = useToast()

  function change<K extends keyof SessionEdit>(key: K, value: SessionEdit[K]) {
    setEdit((previous) => ({ ...previous, [key]: value }))
    setFieldError(null)
    setNotice('')
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setNotice('')
    setFieldError(null)
    try {
      const next = await service.edit(session, edit)
      if (next.updatedAt !== session.updatedAt)
        notify({ text: 'Đã lưu chỉnh sửa phiên.', tone: 'success' })
      close()
    } catch (error) {
      if (error instanceof SessionEditError) setFieldError(error)
      else if (error instanceof StaleSessionError) setNotice(error.message)
      else setNotice('Không lưu được phiên. Dữ liệu cũ vẫn được giữ lại.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <BottomSheet
      open
      title="Chỉnh sửa phiên"
      description="Bạn đang chỉnh thủ công lịch sử, không thay đổi bộ đếm đang chạy."
      onClose={close}
      dismissible={!busy}
    >
      <form className="ff-history-editor" onSubmit={(event) => void submit(event)}>
        <Input
          label="Bắt đầu lúc"
          type="datetime-local"
          step={1}
          value={edit.localStart}
          onChange={(event) => change('localStart', event.target.value)}
          error={fieldError?.field === 'start' ? fieldError.message : undefined}
          required
          disabled={busy}
        />
        <Select
          label="Kết quả phiên"
          value={edit.status}
          onChange={(event) =>
            change('status', event.target.value === 'STOPPED' ? 'STOPPED' : 'COMPLETED')
          }
          disabled={busy}
        >
          <option value="COMPLETED">Hoàn tất</option>
          <option value="STOPPED">Dừng sớm</option>
        </Select>
        <fieldset className="ff-history-duration-fields" disabled={busy}>
          <legend>Thời lượng thực tế</legend>
          <Input
            label="Phút"
            type="number"
            inputMode="numeric"
            min={0}
            max={1440}
            step={1}
            value={edit.minutes}
            onChange={(event) => change('minutes', event.target.value)}
            error={fieldError?.field === 'duration' ? fieldError.message : undefined}
          />
          <Input
            label="Giây"
            type="number"
            inputMode="numeric"
            min={0}
            max={59}
            step={1}
            value={edit.seconds}
            onChange={(event) => change('seconds', event.target.value)}
          />
        </fieldset>
        <p className="ff-history-edit-policy">
          Đổi giờ bắt đầu sẽ dời cả phiên. Giảm thời lượng bỏ bớt hoạt động ở đoạn cuối; tăng thời
          lượng nối thêm hoạt động sau lúc kết thúc. Không tính lại các khoảng tạm dừng thành hoạt
          động.
        </p>
        {notice && (
          <p role="alert" className="ff-field-error">
            {notice}
          </p>
        )}
        <div className="ff-dialog-actions">
          <Button variant="secondary" onClick={close} disabled={busy}>
            Hủy
          </Button>
          <Button type="submit" busy={busy}>
            Lưu phiên
          </Button>
        </div>
      </form>
    </BottomSheet>
  )
}

function SessionRow({
  session,
  onEdit,
  onDelete,
}: {
  session: Session
  onEdit: () => void
  onDelete: () => void
}) {
  const title = sessionDisplayTitle(session)
  return (
    <li className="ff-history-row">
      <div className="ff-history-row-copy">
        <span className="ff-history-kind">{sessionTypeName[session.type]}</span>
        {session.type === 'FOCUS' && <h3>{title}</h3>}
        <p>
          <span>{sessionTimeLabel(session)}</span>
          {session.projectName && <span>{session.projectName}</span>}
        </p>
        <div className="ff-history-tags">
          <span className="ff-history-duration">
            {historyDuration(session.actualDurationSeconds)}
          </span>
          <span
            className={
              session.status === 'COMPLETED'
                ? 'ff-history-result ff-history-result--complete'
                : 'ff-history-result'
            }
          >
            {sessionStatusName[session.status]}
          </span>
          {session.updatedAt > session.createdAt && <span>Đã chỉnh thủ công</span>}
        </div>
        {session.pausedDurationSeconds > 0 && (
          <small>Tạm dừng: {historyDuration(session.pausedDurationSeconds)}</small>
        )}
      </div>
      <div className="ff-history-row-actions">
        <Button
          variant="ghost"
          className="ff-icon-button"
          onClick={onEdit}
          aria-label={`Sửa phiên: ${title}`}
        >
          <Pencil size={18} aria-hidden="true" />
        </Button>
        <Button
          variant="ghost"
          className="ff-icon-button"
          onClick={onDelete}
          aria-label={`Xóa phiên: ${title}`}
        >
          <Trash2 size={18} aria-hidden="true" />
        </Button>
      </div>
    </li>
  )
}

function readLinkFilter(value: string): HistoryLinkFilter {
  return value === 'unlinked' || value.startsWith('id:') ? (value as HistoryLinkFilter) : 'all'
}

export function SessionHistoryPage({
  database,
  repositories,
}: {
  database?: FocusFlowDatabase
  repositories?: FocusFlowRepositories
} = {}) {
  const db = database ?? getDatabase()
  const repo = useMemo(
    () => repositories ?? (database ? createRepositories(db) : getRepositories()),
    [database, db, repositories],
  )
  const service = useMemo(() => createSessionHistoryService(db, repo), [db, repo])
  const { notify } = useToast()
  const [attempt, setAttempt] = useState(0)
  const [filters, setFilters] = useState(initialHistoryFilters)
  const [limit, setLimit] = useState(pageSize)
  const [editor, setEditor] = useState<Session | null>(null)
  const [removal, setRemoval] = useState<Session | null>(null)
  const [deleting, setDeleting] = useState(false)
  const state = useHistory(service, attempt)
  const data = state.status === 'loaded' ? state.data : null
  const problem = filterError(filters)
  const selections = useMemo(
    () => (data ? historyLinkOptions(data.sessions, data.tasks, data.projects) : null),
    [data],
  )
  const records = useMemo(
    () => (data ? filterSessions(data.sessions, filters) : []),
    [data, filters],
  )
  const groups = useMemo(() => groupSessionsByEndDay(records.slice(0, limit)), [records, limit])

  function changeFilter<K extends keyof HistoryFilters>(key: K, value: HistoryFilters[K]) {
    setFilters((previous) => ({ ...previous, [key]: value }))
    setLimit(pageSize)
  }

  async function deleteSession() {
    if (!removal || deleting) return
    setDeleting(true)
    try {
      await service.delete(removal)
      setRemoval(null)
      notify({ text: 'Đã xóa phiên khỏi lịch sử.', tone: 'success' })
    } catch (error) {
      if (error instanceof StaleSessionError) {
        setRemoval(null)
        notify({ text: error.message, tone: 'error' })
      } else {
        notify({ text: 'Không xóa được phiên. Hãy thử lại.', tone: 'error' })
      }
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="ff-page-stack">
      <header className="ff-page-heading">
        <p className="ff-eyebrow">PHIÊN TẬP TRUNG</p>
        <h1>Lịch sử phiên</h1>
        <p className="ff-page-description">
          Xem các phiên đã kết thúc, nhóm theo ngày kết thúc trên thiết bị này.
        </p>
      </header>

      {state.status === 'loading' && <Skeleton rows={3} label="Đang tải lịch sử" />}
      {state.status === 'error' && (
        <ErrorState
          title="Không tải được lịch sử"
          description="Dữ liệu trên thiết bị chưa đọc được."
          action={
            <Button variant="secondary" onClick={() => setAttempt((previous) => previous + 1)}>
              Thử lại
            </Button>
          }
        />
      )}
      {data && selections && (
        <>
          <section className="ff-history-filter" aria-labelledby="ff-history-filter-title">
            <header>
              <SlidersHorizontal size={18} aria-hidden="true" />
              <h2 id="ff-history-filter-title">Lọc phiên</h2>
              <Button
                variant="ghost"
                onClick={() => {
                  setFilters(initialHistoryFilters)
                  setLimit(pageSize)
                }}
              >
                Xóa bộ lọc
              </Button>
            </header>
            <div className="ff-history-filter-grid">
              <Select
                label="Dự án"
                value={filters.project}
                onChange={(event) => changeFilter('project', readLinkFilter(event.target.value))}
              >
                <option value="all">Tất cả dự án</option>
                <option value="unlinked">Không gắn dự án</option>
                {filters.project.startsWith('id:') &&
                  !selections.projects.some(({ id }) => filters.project === `id:${id}`) && (
                    <option value={filters.project}>Dự án không còn dữ liệu</option>
                  )}
                {selections.projects.map(({ id, label }) => (
                  <option key={id} value={`id:${id}`}>
                    {label}
                  </option>
                ))}
              </Select>
              <Select
                label="Công việc"
                value={filters.task}
                onChange={(event) => changeFilter('task', readLinkFilter(event.target.value))}
              >
                <option value="all">Tất cả công việc</option>
                <option value="unlinked">Không gắn công việc</option>
                {filters.task.startsWith('id:') &&
                  !selections.tasks.some(({ id }) => filters.task === `id:${id}`) && (
                    <option value={filters.task}>Công việc không còn dữ liệu</option>
                  )}
                {selections.tasks.map(({ id, label }) => (
                  <option key={id} value={`id:${id}`}>
                    {label}
                  </option>
                ))}
              </Select>
              <Input
                label="Từ ngày"
                type="date"
                value={filters.from}
                onChange={(event) => changeFilter('from', event.target.value)}
              />
              <Input
                label="Đến ngày"
                type="date"
                value={filters.to}
                onChange={(event) => changeFilter('to', event.target.value)}
                error={problem || undefined}
              />
            </div>
          </section>
          {!problem && records.length === 0 && (
            <EmptyState
              title={data.sessions.length === 0 ? 'Chưa có phiên nào' : 'Không có phiên phù hợp'}
              description={
                data.sessions.length === 0
                  ? 'Phiên sẽ xuất hiện ở đây sau khi bạn hoàn tất hoặc dừng bộ đếm.'
                  : 'Đổi dự án, công việc hoặc khoảng ngày để xem thêm.'
              }
              icon={<Clock3 size={26} aria-hidden="true" />}
              action={
                data.sessions.length === 0 ? (
                  <Link className="ff-button ff-button--secondary" to="/focus">
                    Bắt đầu tập trung
                  </Link>
                ) : undefined
              }
            />
          )}
          {records.length > 0 && (
            <div className="ff-history-list" aria-label="Danh sách phiên">
              <p className="ff-history-summary">{records.length} phiên phù hợp</p>
              {groups.map(({ day, records: rows }) => (
                <section key={day} aria-labelledby={`ff-history-day-${day}`}>
                  <h2 id={`ff-history-day-${day}`}>
                    <CalendarClock size={18} aria-hidden="true" />
                    <time dateTime={day}>{calendarDayLabel(day)}</time>
                  </h2>
                  <ul>
                    {rows.map((record) => (
                      <SessionRow
                        key={record.id}
                        session={record}
                        onEdit={() => setEditor(record)}
                        onDelete={() => setRemoval(record)}
                      />
                    ))}
                  </ul>
                </section>
              ))}
              {records.length > limit && (
                <Button
                  variant="secondary"
                  onClick={() => setLimit((previous) => previous + pageSize)}
                >
                  Hiển thị thêm
                </Button>
              )}
            </div>
          )}
        </>
      )}
      {editor && (
        <SessionEditor
          key={editor.id}
          session={editor}
          service={service}
          close={() => setEditor(null)}
        />
      )}
      {removal && (
        <ConfirmDialog
          open
          title="Xóa phiên khỏi lịch sử?"
          description="Thống kê và tiến độ công việc sẽ cập nhật. Không thể hoàn tác."
          confirmLabel="Xóa phiên"
          destructive
          busy={deleting}
          onClose={() => setRemoval(null)}
          onConfirm={() => void deleteSession()}
        />
      )}
    </div>
  )
}
