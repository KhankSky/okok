import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { ToastProvider } from '../../components/ui'
import { createRepositories, FocusFlowDatabase } from '../../database'
import type { Session } from '../../types/domain'
import { completedFocusCounts } from '../tasks/queries'
import { SessionHistoryPage } from './index'
import {
  filterSessions,
  groupSessionsByEndDay,
  historyLinkOptions,
  initialHistoryFilters,
  localDateInputValue,
  localDayKey,
  parseLocalDateInput,
  reviseSession,
  sessionEditorValues,
} from './model'
import { createSessionHistoryService, StaleSessionError } from './service'

const small = 60_000
const start = new Date(2026, 0, 1, 23, 55).getTime()
const midnight = new Date(2026, 0, 2).getTime()
const created = midnight + 9 * small
const editTime = midnight + 4 * 24 * 60 * small

const overnight = (patch: Partial<Session> = {}): Session => ({
  id: 'session-a',
  type: 'FOCUS',
  status: 'COMPLETED',
  taskId: 'task-a',
  taskTitle: 'Chuẩn bị báo cáo',
  projectId: 'project-a',
  projectName: 'Đồ án',
  startedAt: start,
  endedAt: created,
  actualDurationSeconds: 7 * 60,
  plannedDurationSeconds: 25 * 60,
  pausedDurationSeconds: 7 * 60,
  workingSegments: [
    { startAt: start, endAt: start + 3 * small },
    { startAt: midnight + 3 * small, endAt: midnight + 7 * small },
  ],
  createdAt: created,
  updatedAt: created,
  ...patch,
})

describe('T07 session editing and calendar grouping', () => {
  it('compounds entity filters with inclusive local completion dates and keeps historical labels', () => {
    const focus = overnight()
    const quick = overnight({
      id: 'session-b',
      taskId: null,
      taskTitle: null,
      projectId: null,
      projectName: null,
    })
    const independent = overnight({ id: 'session-c', taskId: 'null', taskTitle: 'Tên có mã null' })
    const list = [focus, quick, independent]
    expect(
      filterSessions(list, {
        ...initialHistoryFilters,
        task: 'id:task-a',
        project: 'id:project-a',
        from: '2026-01-02',
        to: '2026-01-02',
      }),
    ).toEqual([focus])
    expect(filterSessions(list, { ...initialHistoryFilters, to: '2026-01-01' })).toEqual([])
    expect(filterSessions(list, { ...initialHistoryFilters, task: 'unlinked' })).toEqual([quick])
    expect(filterSessions(list, { ...initialHistoryFilters, task: 'id:null' })).toEqual([
      independent,
    ])
    expect(groupSessionsByEndDay(filterSessions(list, initialHistoryFilters))).toEqual([
      { day: '2026-01-02', records: list },
    ])
    expect(historyLinkOptions(list, [], []).projects).toEqual([
      { id: 'project-a', label: 'Đồ án · Đã xóa' },
    ])
  })

  it('trims only the latest real work segment across midnight and preserves pauses', () => {
    const source = overnight()
    const result = reviseSession(source, { ...sessionEditorValues(source), minutes: '4' }, editTime)
    expect(result).toMatchObject({
      actualDurationSeconds: 240,
      pausedDurationSeconds: 420,
      endedAt: source.endedAt,
      taskTitle: source.taskTitle,
      projectName: source.projectName,
      workingSegments: [
        source.workingSegments[0],
        { startAt: midnight + 3 * small, endAt: midnight + 4 * small },
      ],
    })
    expect(source.actualDurationSeconds).toBe(420)
  })

  it('adds declared time after the old end, without filling any recorded gap', () => {
    const source = overnight()
    const result = reviseSession(source, { ...sessionEditorValues(source), minutes: '9' }, editTime)
    expect(result.pausedDurationSeconds).toBe(source.pausedDurationSeconds)
    expect(result.workingSegments).toEqual([
      ...source.workingSegments,
      { startAt: source.endedAt, endAt: source.endedAt + 2 * small },
    ])
    expect(result.endedAt).toBe(source.endedAt + 2 * small)
    expect(result.actualDurationSeconds).toBe(9 * 60)
  })

  it('moves timeline as a unit and leaves the original session identity intact', () => {
    const source = overnight()
    const localStart = '2026-01-03T09:05:00'
    const next = reviseSession(source, { ...sessionEditorValues(source), localStart }, editTime)
    const offset = next.startedAt - source.startedAt
    expect(localDayKey(next.endedAt)).toBe('2026-01-03')
    expect(next.endedAt - source.endedAt).toBe(offset)
    expect(next.workingSegments).toEqual(
      source.workingSegments.map(({ startAt, endAt }) => ({
        startAt: startAt + offset,
        endAt: endAt + offset,
      })),
    )
    expect(next).toMatchObject({
      id: source.id,
      createdAt: source.createdAt,
      pausedDurationSeconds: 420,
    })
  })

  it('does not round a recorded timestamp or rewrite data on a no-op edit', () => {
    const source = overnight({
      startedAt: start + 500,
      actualDurationSeconds: 419,
      workingSegments: [
        { startAt: start + 500, endAt: start + 3 * small },
        { startAt: midnight + 3 * small, endAt: midnight + 7 * small },
      ],
    })
    expect(
      reviseSession(
        source,
        { ...sessionEditorValues(source), localStart: localDateInputValue(start).slice(0, 16) },
        editTime,
      ),
    ).toBe(source)
    const changed = reviseSession(
      source,
      { ...sessionEditorValues(source), status: 'STOPPED' },
      editTime,
    )
    expect(changed.startedAt).toBe(source.startedAt)
    expect(changed.workingSegments).toEqual(source.workingSegments)
  })

  it('rejects invalid appointments, zero edited activity and future ends', () => {
    const source = overnight()
    expect(parseLocalDateInput('2026-02-31T09:00')).toBeNull()
    expect(parseLocalDateInput('2026-01-01T99:00')).toBeNull()
    expect(() =>
      reviseSession(source, { ...sessionEditorValues(source), seconds: '60' }, editTime),
    ).toThrow('0 đến 59')
    expect(() =>
      reviseSession(source, { ...sessionEditorValues(source), minutes: '0' }, editTime),
    ).toThrow('ít nhất 1 giây')
    expect(() =>
      reviseSession(
        source,
        { ...sessionEditorValues(source), localStart: '2026-01-30T10:00' },
        editTime,
      ),
    ).toThrow('tương lai')
  })
})

const databases: FocusFlowDatabase[] = []

afterEach(async () => {
  cleanup()
  for (const database of databases) {
    database.close()
    await database.delete()
  }
  databases.length = 0
})

function fixture() {
  const database = new FocusFlowDatabase(`focusflow-history-${globalThis.crypto.randomUUID()}`)
  databases.push(database)
  const repositories = createRepositories(database)
  const service = createSessionHistoryService(database, repositories, () => editTime)
  const mount = () =>
    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/history']}>
          <SessionHistoryPage database={database} repositories={repositories} />
        </MemoryRouter>
      </ToastProvider>,
    )
  return { repository: repositories.sessions, mount, service }
}

describe('T07 live history against Dexie', () => {
  it('shows historical deleted names and groups real paired filters by the end day', async () => {
    const { mount, repository } = fixture()
    mount()
    expect(await screen.findByText('Chưa có phiên nào')).toBeVisible()
    await act(async () => {
      await repository.save(overnight())
      await repository.save(
        overnight({ id: 'session-b', type: 'SHORT_BREAK', taskId: null, taskTitle: null }),
      )
    })
    expect(await screen.findByRole('heading', { name: '02/01/2026' })).toBeVisible()
    expect(screen.getByRole('option', { name: 'Chuẩn bị báo cáo · Đã xóa' })).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Công việc'), { target: { value: 'id:task-a' } })
    expect(await screen.findByText('1 phiên phù hợp')).toBeVisible()
    expect(screen.getByRole('heading', { name: 'Chuẩn bị báo cáo' })).toBeVisible()
    fireEvent.change(screen.getByLabelText('Đến ngày'), { target: { value: '2026-01-01' } })
    expect(await screen.findByText('Không có phiên phù hợp')).toBeVisible()
  })

  it('edits with the form, reactively corrects task totals, and requires explicit deletion', async () => {
    const { mount, repository } = fixture()
    const user = userEvent.setup()
    const original = overnight()
    await repository.save(original)
    mount()
    await user.click(await screen.findByRole('button', { name: 'Sửa phiên: Chuẩn bị báo cáo' }))
    const edit = screen.getByRole('dialog', { name: 'Chỉnh sửa phiên' })
    expect(within(edit).getByText(/Không tính lại/)).toBeVisible()
    await user.selectOptions(within(edit).getByLabelText('Kết quả phiên'), 'STOPPED')
    fireEvent.change(within(edit).getByLabelText('Phút'), { target: { value: '4' } })
    await user.click(within(edit).getByRole('button', { name: 'Lưu phiên' }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Chỉnh sửa phiên' })).not.toBeInTheDocument(),
    )
    expect(await screen.findByText('4 phút')).toBeVisible()
    expect(screen.getByText('Dừng sớm')).toBeVisible()
    expect(screen.getByText('Đã chỉnh thủ công')).toBeVisible()
    expect((await repository.get(original.id))?.taskTitle).toBe(original.taskTitle)
    expect(completedFocusCounts(await repository.list()).byTask.size).toBe(0)
    await user.click(screen.getByRole('button', { name: 'Xóa phiên: Chuẩn bị báo cáo' }))
    expect(await repository.get(original.id)).toBeDefined()
    await user.click(screen.getByRole('button', { name: 'Quay lại' }))
    expect(await repository.get(original.id)).toBeDefined()
    await user.click(screen.getByRole('button', { name: 'Xóa phiên: Chuẩn bị báo cáo' }))
    const removal = screen.getByRole('dialog', { name: 'Xóa phiên khỏi lịch sử?' })
    await user.click(within(removal).getByRole('button', { name: 'Xóa phiên' }))
    expect(await screen.findByText('Chưa có phiên nào')).toBeVisible()
    expect(await repository.get(original.id)).toBeUndefined()
  })

  it('rejects stale edits and prevents deleted records from being recreated', async () => {
    const { repository, service } = fixture()
    const source = overnight()
    await repository.save(source)
    const edit = { ...sessionEditorValues(source), status: 'STOPPED' as const }
    const concurrent = await Promise.allSettled([
      service.edit(source, edit),
      service.edit(source, edit),
    ])
    expect(concurrent.filter(({ status }) => status === 'fulfilled')).toHaveLength(1)
    expect(concurrent).toContainEqual({ status: 'rejected', reason: expect.any(StaleSessionError) })
    await expect(service.delete(source)).rejects.toBeInstanceOf(StaleSessionError)
    const current = await repository.get(source.id)
    if (!current) throw new Error('Mất phiên sau khi sửa')
    await service.delete(current)
    await expect(service.edit(current, edit)).rejects.toBeInstanceOf(StaleSessionError)
    expect(await repository.list()).toHaveLength(0)
  })
})
