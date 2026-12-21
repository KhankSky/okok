import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { FocusFlowDatabase, createRepositories } from '../../database'
import type { Session } from '../../types/domain'
import { StatisticsPage } from './index'
import { shiftDay, statsDayKey } from './model'

vi.mock('recharts', () => {
  const Container = ({ children }: { children?: ReactNode }) => <div>{children}</div>
  const Leaf = () => null
  return {
    ResponsiveContainer: Container,
    BarChart: Container,
    Bar: Leaf,
    CartesianGrid: Leaf,
    Tooltip: Leaf,
    XAxis: Leaf,
    YAxis: Leaf,
  }
})

const opened: FocusFlowDatabase[] = []
let sequence = 0

afterEach(async () => {
  cleanup()
  for (const db of opened) {
    db.close()
    await db.delete()
  }
  opened.length = 0
})

function metric(title: string) {
  const card = screen.getByRole('heading', { name: title }).closest('article')
  if (!card) throw new Error(`Missing metric: ${title}`)
  return within(card)
}

it('keeps mounted reports synchronized with IndexedDB edits/deletes and supports custom ranges', async () => {
  const db = new FocusFlowDatabase(`focusflow-t09-ui-${++sequence}`)
  opened.push(db)
  const repositories = createRepositories(db)

  const today = statsDayKey(Date.now())
  const start = new Date(`${today}T00:01:00`).getTime()
  const session: Session = {
    id: 'report-live',
    taskId: null,
    taskTitle: null,
    projectId: null,
    projectName: null,
    type: 'FOCUS',
    status: 'COMPLETED',
    startedAt: start,
    endedAt: start + 120_000,
    workingSegments: [{ startAt: start, endAt: start + 120_000 }],
    plannedDurationSeconds: 120,
    actualDurationSeconds: 120,
    pausedDurationSeconds: 0,
    createdAt: start + 120_000,
    updatedAt: start + 120_000,
  }
  await repositories.sessions.save(session)
  render(
    <MemoryRouter initialEntries={['/statistics']}>
      <StatisticsPage db={db} />
    </MemoryRouter>,
  )

  await screen.findByRole('heading', { name: 'Tổng thời gian tập trung' })
  expect(metric('Tổng thời gian tập trung').getByText('2 phút')).toBeInTheDocument()
  expect(metric('Pomodoro hoàn thành').getByText('1')).toBeInTheDocument()
  expect(metric('Tỷ lệ hoàn thành').getByText('100%')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Xem lịch sử phiên' })).toHaveAttribute(
    'href',
    '/history',
  )

  await act(async () => {
    await repositories.sessions.save({ ...session, status: 'STOPPED' })
  })
  await waitFor(() => expect(metric('Phiên dừng sớm').getByText('1')).toBeInTheDocument())
  expect(metric('Tổng thời gian tập trung').getByText('2 phút')).toBeInTheDocument()
  expect(metric('Tỷ lệ hoàn thành').getByText('0%')).toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: 'Tùy chọn' }))
  fireEvent.change(screen.getByLabelText('Đến ngày'), { target: { value: shiftDay(today, -1) } })
  expect(metric('Tổng thời gian tập trung').getByText('0 giây')).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Từ ngày'), { target: { value: today } })
  expect(screen.getByRole('alert')).toHaveTextContent(
    'Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.',
  )
  expect(
    screen.queryByRole('heading', { name: 'Tổng thời gian tập trung' }),
  ).not.toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Đến ngày'), { target: { value: today } })
  expect(metric('Tổng thời gian tập trung').getByText('2 phút')).toBeInTheDocument()

  await act(async () => {
    await repositories.sessions.delete(session.id)
  })
  await waitFor(() =>
    expect(metric('Tổng thời gian tập trung').getByText('0 giây')).toBeInTheDocument(),
  )
  expect(metric('Tỷ lệ hoàn thành').getByText('—')).toBeInTheDocument()
})
