import { useState } from 'react'
import type { ReactNode } from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { EmptyState, Input, Select } from '../../components/ui'
import {
  buildHeatmap,
  buildTrend,
  displayDate,
  focusDuration,
  groupOptions,
  type DateRange,
  type Grouping,
  type StatsReport,
} from './model'

const primary = 'var(--color-accent)'
const estimateColor = '#a1a6fd'
const gridColor = 'var(--ff-line)'
const textColor = 'var(--color-muted)'

const compact = (text: string, limit = 17) => {
  const chars = [...text]
  return chars.length > limit ? `${chars.slice(0, limit - 1).join('')}…` : text
}
const minutes = (seconds: number) => (seconds > 0 ? Number((seconds / 60).toFixed(3)) : 0)
const minuteLabel = (value: string | number) => `${Math.round(Number(value) * 100) / 100}`
const tooltipContent = {
  backgroundColor: 'var(--color-panel)',
  border: '1px solid var(--ff-line)',
  borderRadius: 10,
  color: 'var(--color-ink)',
}

export function StatsChartCard({
  title,
  description,
  children,
}: {
  title: string
  description?: string
  children: ReactNode
}) {
  return (
    <section className="ff-stats-card">
      <header className="ff-stats-card-title">
        <h2>{title}</h2>
        {description && <p>{description}</p>}
      </header>
      {children}
    </section>
  )
}

interface MinutesPoint {
  id: string
  label: string
  seconds: number
}

function ChartEmpty({ title = 'Chưa có thời gian tập trung' }: { title?: string }) {
  return (
    <div className="ff-stats-empty">
      <EmptyState title={title} description="Khi có dữ liệu phù hợp, biểu đồ sẽ tự cập nhật." />
    </div>
  )
}

function MinutesChart({
  points,
  name,
  horizontal = false,
}: {
  points: readonly MinutesPoint[]
  name: string
  horizontal?: boolean
}) {
  if (!points.some(({ seconds }) => seconds > 0)) return <ChartEmpty />
  const data = points.map((point) => ({
    ...point,
    short: compact(point.label),
    minutes: minutes(point.seconds),
  }))
  return (
    <div role="group" className="ff-stats-chart" aria-label={name}>
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <BarChart
          data={data}
          layout={horizontal ? 'vertical' : 'horizontal'}
          margin={
            horizontal
              ? { top: 3, right: 8, left: 0, bottom: 8 }
              : { top: 4, right: 10, left: 0, bottom: 5 }
          }
          accessibilityLayer
        >
          <CartesianGrid
            stroke={gridColor}
            vertical={horizontal}
            horizontal={!horizontal}
            strokeDasharray="3 4"
          />
          {horizontal ? (
            <>
              <XAxis
                type="number"
                tickFormatter={minuteLabel}
                tick={{ fill: textColor, fontSize: 10 }}
                tickLine={false}
                axisLine={false}
              />
              <YAxis
                type="category"
                dataKey="short"
                width={91}
                tick={{ fill: textColor, fontSize: 10 }}
                tickLine={false}
                axisLine={false}
              />
            </>
          ) : (
            <>
              <XAxis
                dataKey="short"
                minTickGap={18}
                tick={{ fill: textColor, fontSize: 10 }}
                tickLine={false}
                axisLine={false}
              />
              <YAxis
                width={39}
                tickFormatter={minuteLabel}
                tick={{ fill: textColor, fontSize: 10 }}
                tickLine={false}
                axisLine={false}
              />
            </>
          )}
          <Tooltip
            trigger="click"
            contentStyle={tooltipContent}
            labelStyle={{ color: 'var(--color-ink)' }}
            labelFormatter={(label, payload) => String(payload?.[0]?.payload?.label ?? label)}
            formatter={(value, _label, item) => [
              focusDuration(Number(item.payload?.seconds ?? Number(value) * 60)),
              'Tập trung',
            ]}
          />
          <Bar
            dataKey="minutes"
            name="Phút tập trung"
            fill={primary}
            radius={horizontal ? [0, 6, 6, 0] : [6, 6, 0, 0]}
            isAnimationActive={false}
            maxBarSize={horizontal ? 22 : 28}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

function MinutesDetails({ points, label }: { points: readonly MinutesPoint[]; label: string }) {
  const positive = points.filter((point) => point.seconds > 0)
  if (!positive.length) return null
  return (
    <details className="ff-stats-details">
      <summary>{label}</summary>
      <ul>
        {positive.map((point) => (
          <li key={point.id}>
            <span>{point.label}</span>
            <strong>{focusDuration(point.seconds)}</strong>
          </li>
        ))}
      </ul>
    </details>
  )
}

export function TrendChart({
  report,
  range,
  grouping,
  setGrouping,
}: {
  report: StatsReport
  range: DateRange
  grouping: Grouping
  setGrouping: (value: Grouping) => void
}) {
  const trend = buildTrend(report.secondsByDay, range, grouping)
  return (
    <StatsChartCard
      title="Thời gian tập trung"
      description="Số phút trong từng mốc của khoảng đã chọn. Chạm cột để xem thời lượng."
    >
      <Select
        label="Gộp theo"
        value={grouping}
        onChange={(event) => setGrouping(event.target.value as Grouping)}
      >
        {Object.entries(groupOptions).map(([value, label]) => (
          <option value={value} key={value}>
            {label}
          </option>
        ))}
      </Select>
      {trend.truncated && (
        <p className="ff-stats-footnote">
          Biểu đồ hiện 400 mốc gần nhất. Chọn cách gộp lớn hơn để xem cả khoảng.
        </p>
      )}
      <MinutesChart points={trend.points} name="Thời gian tập trung, đơn vị phút" />
      <MinutesDetails points={trend.points} label="Xem thời lượng từng mốc" />
    </StatsChartCard>
  )
}

export function DistributionCharts({ report }: { report: StatsReport }) {
  const byProject = report.projects.map((project) => ({
    id: project.id === null ? 'unassigned' : `project:${project.id}`,
    label: project.label,
    seconds: project.seconds,
  }))
  const visibleProjects =
    byProject.length > 8
      ? [
          ...byProject.slice(0, 7),
          {
            id: 'other',
            label: `Các dự án khác (${byProject.length - 7})`,
            seconds: byProject.slice(7).reduce((sum, value) => sum + value.seconds, 0),
          },
        ]
      : byProject
  const hours = report.secondsByHour.map((seconds, hour): MinutesPoint => {
    const prefix = String(hour).padStart(2, '0')
    return { id: prefix, label: `${prefix}:00`, seconds }
  })
  return (
    <>
      <StatsChartCard
        title="Tập trung theo dự án"
        description="Phiên được tính theo dự án tại lúc tập trung, kể cả sau khi chuyển công việc."
      >
        <MinutesChart points={visibleProjects} name="Số phút tập trung theo dự án" horizontal />
        <MinutesDetails points={byProject} label="Xem tất cả dự án" />
      </StatsChartCard>
      <StatsChartCard
        title="Tập trung theo giờ"
        description="Giờ địa phương của thiết bị, từ 00:00 đến 23:59."
      >
        <MinutesChart points={hours} name="Số phút tập trung theo giờ trong ngày" />
        <MinutesDetails points={hours} label="Xem từng khung giờ" />
      </StatsChartCard>
    </>
  )
}

export function HeatmapChart({
  report,
  range,
  today,
}: {
  report: StatsReport
  range: DateRange
  today: string
}) {
  const grid = buildHeatmap(range, today)
  const [selected, setSelected] = useState('')
  const active = selected >= grid.first && selected <= grid.end ? selected : grid.end
  const activity = report.completedByDay.get(active) ?? 0
  const activeSeconds = report.secondsByDay.get(active) ?? 0
  return (
    <StatsChartCard
      title="Nhịp tập trung"
      description="Mỗi ô là một ngày, xếp theo tuần bắt đầu thứ Hai. Màu đậm hơn là nhiều Pomodoro hơn."
    >
      {grid.truncated && (
        <p className="ff-stats-footnote">Bản đồ hiện 365 ngày cuối của khoảng đã chọn.</p>
      )}
      <div
        className="ff-stats-heat-wrap"
        role="region"
        aria-label="Bản đồ hoạt động theo tuần"
        tabIndex={0}
      >
        <div
          className="ff-stats-heat"
          aria-hidden="true"
          style={{ gridTemplateColumns: `repeat(${Math.max(1, grid.weeks)}, 0.76rem)` }}
        >
          {grid.cells.map((cell) => (
            <span
              key={cell.day}
              data-level={cell.visible ? Math.min(report.completedByDay.get(cell.day) ?? 0, 4) : -1}
              data-today={cell.day === today ? true : undefined}
              title={
                cell.visible
                  ? `${displayDate(cell.day)}: ${report.completedByDay.get(cell.day) ?? 0} Pomodoro`
                  : undefined
              }
              style={{ gridColumn: cell.week + 1, gridRow: cell.weekday + 1 }}
            />
          ))}
        </div>
      </div>
      <div className="ff-stats-heat-key" aria-hidden="true">
        Ít
        {[0, 1, 2, 3, 4].map((level) => (
          <span key={level} data-level={level} />
        ))}
        Nhiều
      </div>
      <Input
        label="Xem hoạt động một ngày"
        type="date"
        value={active}
        min={grid.first}
        max={grid.end}
        onChange={(event) => setSelected(event.target.value)}
      />
      <p className="ff-stats-footnote" role="status">
        {displayDate(active)}: {activity} Pomodoro hoàn thành · {focusDuration(activeSeconds)} tập
        trung.
      </p>
    </StatsChartCard>
  )
}

export function TaskEstimateChart({ report }: { report: StatsReport }) {
  const rows = report.tasks.filter(({ estimated, actual }) => (estimated ?? 0) !== 0 || actual > 0)
  const points = rows.slice(0, 8).map((row) => ({ ...row, short: compact(row.label, 15) }))
  return (
    <StatsChartCard
      title="Dự kiến và thực tế"
      description="So sánh ước tính hiện tại của công việc với số Pomodoro đã hoàn thành trong khoảng đã chọn."
    >
      {!points.length ? (
        <ChartEmpty title="Chưa có công việc phù hợp" />
      ) : (
        <>
          <div
            className="ff-stats-chart ff-stats-chart--tasks"
            role="group"
            aria-label="Pomodoro dự kiến và thực tế theo công việc"
          >
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <BarChart
                data={points}
                layout="vertical"
                margin={{ left: 0, right: 10 }}
                accessibilityLayer
              >
                <CartesianGrid
                  stroke={gridColor}
                  vertical
                  horizontal={false}
                  strokeDasharray="3 4"
                />
                <XAxis
                  type="number"
                  allowDecimals={false}
                  tick={{ fill: textColor, fontSize: 10 }}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="short"
                  width={88}
                  tick={{ fill: textColor, fontSize: 10 }}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  trigger="click"
                  contentStyle={tooltipContent}
                  labelStyle={{ color: 'var(--color-ink)' }}
                  labelFormatter={(label, payload) => String(payload?.[0]?.payload?.label ?? label)}
                  formatter={(value, name) => [value ?? 'Không có', name]}
                />
                <Bar
                  dataKey="estimated"
                  name="Dự kiến"
                  fill={estimateColor}
                  radius={[0, 5, 5, 0]}
                  isAnimationActive={false}
                  maxBarSize={14}
                />
                <Bar
                  dataKey="actual"
                  name="Thực tế"
                  fill={primary}
                  radius={[0, 5, 5, 0]}
                  isAnimationActive={false}
                  maxBarSize={14}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="ff-stats-bars-key" aria-label="Chú thích">
            <span>
              <i style={{ backgroundColor: estimateColor }} /> Dự kiến
            </span>
            <span>
              <i style={{ backgroundColor: primary }} /> Thực tế
            </span>
          </div>
          <details className="ff-stats-details">
            <summary>
              {rows.length > 8 ? 'Xem tất cả công việc' : 'Xem số phiên của từng công việc'}
            </summary>
            <ul>
              {rows.map((row) => (
                <li key={row.id}>
                  <span>{row.label}</span>
                  <strong>
                    {row.estimated === null ? 'Chưa có ước tính' : `Dự kiến ${row.estimated}`} · $
                    {row.actual} thực tế
                  </strong>
                </li>
              ))}
            </ul>
          </details>
        </>
      )}
    </StatsChartCard>
  )
}
