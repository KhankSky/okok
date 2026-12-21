import { useEffect, useMemo, useState } from 'react'
import { liveQuery } from 'dexie'
import { Link } from 'react-router-dom'
import {
  CalendarDays,
  ChartNoAxesColumnIncreasing,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Flame,
  History,
  Target,
  Timer,
} from 'lucide-react'
import { Button, ErrorState, Input, ProgressIndicator, Skeleton } from '../../components/ui'
import { createDefaultSettings } from '../../constants/defaults'
import { type FocusFlowDatabase, getDatabase } from '../../database'
import { DistributionCharts, HeatmapChart, TaskEstimateChart, TrendChart } from './charts'
import {
  aggregateStatistics,
  calendarDayCount,
  displayDate,
  focusDuration,
  presetRange,
  rangeError,
  shiftDay,
  shiftGroup,
  statsDayKey,
  type DateRange,
  type Grouping,
  type Period,
  type StatsReport,
  type StatsSource,
} from './model'
import './statistics.css'

interface InputData extends StatsSource {
  goal: number
}
type DataState = { type: 'loading' } | { type: 'error' } | { type: 'ready'; value: InputData }

const periodLabel: Record<Period, string> = {
  day: 'Ngày',
  week: 'Tuần',
  month: 'Tháng',
  year: 'Năm',
  custom: 'Tùy chọn',
}
const localNumber = new Intl.NumberFormat('vi-VN')
const displayNumber = (amount: number) => localNumber.format(amount)

function useStatsData(db: FocusFlowDatabase, attempt: number) {
  const [state, setState] = useState<DataState>({ type: 'loading' })
  useEffect(() => {
    const subscription = liveQuery(() =>
      db.transaction('r', [db.sessions, db.tasks, db.projects, db.settings], async () => {
        const [sessions, tasks, projects, settings] = await Promise.all([
          db.sessions.toArray(),
          db.tasks.toArray(),
          db.projects.toArray(),
          db.settings.get('settings'),
        ])
        return {
          sessions,
          tasks,
          projects,
          goal: settings?.dailyGoal ?? createDefaultSettings(0).dailyGoal,
        }
      }),
    ).subscribe({
      next: (value) => setState({ type: 'ready', value }),
      error: () => setState({ type: 'error' }),
    })
    return () => subscription.unsubscribe()
  }, [db, attempt])
  return state
}

function useToday() {
  const [today, setToday] = useState(() => statsDayKey(Date.now()))
  useEffect(() => {
    const refresh = () => setToday(statsDayKey(Date.now()))
    const id = window.setInterval(refresh, 30_000)
    window.addEventListener('pageshow', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearInterval(id)
      window.removeEventListener('pageshow', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])
  return today
}

function Metrics({ report, today }: { report: StatsReport; today: string }) {
  return (
    <>
      <section className="ff-stats-card ff-stats-goal" aria-labelledby="ff-stats-goal-title">
        <header className="ff-stats-goal-header">
          <span className="ff-stats-icon">
            <Target size={20} aria-hidden="true" />
          </span>
          <div>
            <h2 id="ff-stats-goal-title">Mục tiêu hôm nay</h2>
            <p>{displayDate(today)}</p>
          </div>
          <strong aria-label={`${report.todayCount} trên ${report.dailyGoal} Pomodoro hôm nay`}>
            {displayNumber(report.todayCount)}/{displayNumber(report.dailyGoal)}
          </strong>
        </header>
        <ProgressIndicator
          label="Tiến độ mục tiêu hôm nay"
          value={report.todayCount}
          max={report.dailyGoal}
        />
        <p className="ff-stats-footnote">
          {report.todayCount >= report.dailyGoal
            ? 'Đã đạt mục tiêu hôm nay.'
            : 'Chỉ Pomodoro hoàn thành được tính vào mục tiêu.'}
        </p>
      </section>
      <section className="ff-stats-metrics" aria-label="Chỉ số của khoảng đã chọn">
        <article className="ff-stats-metric ff-stats-metric--main">
          <Timer size={20} aria-hidden="true" />
          <h2>Tổng thời gian tập trung</h2>
          <strong>{focusDuration(report.seconds)}</strong>
          <p>Gồm thời gian tập trung của phiên dừng sớm, không gồm nghỉ và tạm dừng.</p>
        </article>
        <article className="ff-stats-metric">
          <CircleCheck size={18} aria-hidden="true" />
          <h2>Pomodoro hoàn thành</h2>
          <strong>{displayNumber(report.completed)}</strong>
        </article>
        <article className="ff-stats-metric">
          <Timer size={18} aria-hidden="true" />
          <h2>Phiên dừng sớm</h2>
          <strong>{displayNumber(report.stopped)}</strong>
        </article>
        <article className="ff-stats-metric">
          <h2>Việc đã hoàn thành</h2>
          <strong>{displayNumber(report.doneTasks)}</strong>
        </article>
        <article className="ff-stats-metric">
          <h2>Tỷ lệ hoàn thành</h2>
          <strong>
            {report.completionRate === null
              ? '—'
              : `${displayNumber(Math.round(report.completionRate * 100))}%`}
          </strong>
          <p>Hoàn thành / (hoàn thành + dừng sớm).</p>
        </article>
        <article className="ff-stats-metric">
          <h2>Trung bình mỗi ngày</h2>
          <strong>{focusDuration(report.averageSeconds)}</strong>
          <p>Trên {displayNumber(report.observedDays)} ngày, gồm cả ngày 0 phút.</p>
        </article>
        <article className="ff-stats-metric">
          <h2>Ngày đạt mục tiêu</h2>
          <strong>{displayNumber(report.goalDays)}</strong>
          <p>Tính theo mục tiêu hiện tại.</p>
        </article>
        <article className="ff-stats-metric">
          <Flame size={18} aria-hidden="true" />
          <h2>Chuỗi gần nhất</h2>
          <strong>{displayNumber(report.currentStreak)} ngày</strong>
          <p>Tính đến cuối khoảng hoặc hôm nay, cho phép ngày cuối chưa có phiên.</p>
        </article>
        <article className="ff-stats-metric">
          <Flame size={18} aria-hidden="true" />
          <h2>Chuỗi dài nhất</h2>
          <strong>{displayNumber(report.longestStreak)} ngày</strong>
          <p>Mỗi ngày có ít nhất một Pomodoro hoàn thành.</p>
        </article>
      </section>
      {report.unplacedSessions > 0 && (
        <p className="ff-stats-footnote" role="note">
          {displayNumber(report.unplacedSessions)} phiên thiếu mốc thời gian hoạt động; không tự ước
          lượng thời lượng trên biểu đồ.
        </p>
      )}
    </>
  )
}

export function StatisticsPage({ db: provided }: { db?: FocusFlowDatabase } = {}) {
  const db = provided ?? getDatabase()
  const [attempt, setAttempt] = useState(0)
  const data = useStatsData(db, attempt)
  const today = useToday()
  const [period, setPeriod] = useState<Period>('week')
  const [anchor, setAnchor] = useState('')
  const [custom, setCustom] = useState<DateRange | null>(null)
  const [grouping, setGrouping] = useState<Grouping>('day')
  const picker = custom ?? { from: shiftDay(today, -6), to: today }
  const range = period === 'custom' ? picker : presetRange(anchor || today, period)
  const invalid = period === 'custom' ? rangeError(range, today) : null
  const from = range.from
  const to = range.to
  const report = useMemo(
    () =>
      data.type === 'ready' && !invalid
        ? aggregateStatistics(data.value, { from, to }, today, data.value.goal)
        : null,
    [data, from, to, today, invalid],
  )
  const nextAnchor = period === 'custom' ? '' : shiftGroup(anchor || today, period, 1)
  const previousAnchor = period === 'custom' ? '' : shiftGroup(anchor || today, period, -1)
  function changePeriod(next: Period) {
    setPeriod(next)
    if (next === 'custom') {
      setGrouping(calendarDayCount(picker) > 62 ? 'week' : 'day')
    } else {
      setAnchor('')
      setGrouping(next === 'year' ? 'month' : 'day')
    }
  }

  return (
    <div className="ff-page-stack ff-stats">
      <header className="ff-page-heading">
        <p className="ff-eyebrow">
          <ChartNoAxesColumnIncreasing size={14} aria-hidden="true" /> TIẾN ĐỘ
        </p>
        <h1>Thống kê</h1>
        <p className="ff-page-description">Nhìn lại nhịp tập trung từ những phiên bạn đã lưu.</p>
      </header>
      <section className="ff-stats-card ff-stats-range" aria-label="Khoảng thống kê">
        <div className="ff-stats-periods" aria-label="Loại khoảng thời gian">
          {(Object.entries(periodLabel) as [Period, string][]).map(([kind, label]) => (
            <Button
              variant="ghost"
              key={kind}
              aria-pressed={period === kind}
              onClick={() => changePeriod(kind)}
            >
              {label}
            </Button>
          ))}
        </div>
        {period === 'custom' ? (
          <div className="ff-stats-custom">
            <Input
              label="Từ ngày"
              type="date"
              max={today}
              value={picker.from}
              onChange={(event) => setCustom({ ...picker, from: event.target.value })}
            />
            <Input
              label="Đến ngày"
              type="date"
              min={picker.from || undefined}
              max={today}
              value={picker.to}
              onChange={(event) => {
                const next = { ...picker, to: event.target.value }
                if (!rangeError(next, today) && calendarDayCount(next) > 62) setGrouping('week')
                setCustom(next)
              }}
            />
          </div>
        ) : (
          <div className="ff-stats-range-nav">
            <Button
              variant="ghost"
              aria-label="Khoảng trước"
              onClick={() => setAnchor(previousAnchor)}
            >
              <ChevronLeft size={22} aria-hidden="true" />
            </Button>
            <div role="status">
              <CalendarDays size={16} aria-hidden="true" />
              <span>
                {range.from === range.to
                  ? displayDate(range.from)
                  : `${displayDate(range.from)} – ${displayDate(range.to)}`}
              </span>
            </div>
            <Button
              variant="ghost"
              aria-label="Khoảng sau"
              disabled={nextAnchor > today}
              onClick={() => setAnchor(nextAnchor)}
            >
              <ChevronRight size={22} aria-hidden="true" />
            </Button>
          </div>
        )}
        {invalid && (
          <p className="ff-field-error" role="alert">
            {invalid}
          </p>
        )}
      </section>

      {data.type === 'loading' && <Skeleton label="Đang tính thống kê" />}
      {data.type === 'error' && (
        <ErrorState
          description="Không đọc được lịch sử lưu trên thiết bị."
          action={<Button onClick={() => setAttempt((value) => value + 1)}>Thử lại</Button>}
        />
      )}
      {report && (
        <>
          <Metrics report={report} today={today} />
          <TrendChart report={report} range={range} grouping={grouping} setGrouping={setGrouping} />
          <DistributionCharts report={report} />
          <HeatmapChart report={report} range={range} today={today} />
          <TaskEstimateChart report={report} />
        </>
      )}
      <Link className="ff-button ff-button--secondary ff-stats-history" to="/history">
        <History size={18} aria-hidden="true" /> Xem lịch sử phiên
      </Link>
    </div>
  )
}
