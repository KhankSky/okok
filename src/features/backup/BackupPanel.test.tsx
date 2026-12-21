import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { ToastProvider } from '../../components/ui'
import { createDefaultSettings } from '../../constants/defaults'
import { createRepositories, FocusFlowDatabase } from '../../database'
import type { Project } from '../../types/domain'
import { BackupPanel } from './BackupPanel'
import { parseBackup, serializeBackup } from './format'
import { createBackup } from './service'

const databases: FocusFlowDatabase[] = []
let count = 0

function database() {
  const db = new FocusFlowDatabase(`focusflow-backup-panel-${++count}`)
  databases.push(db)
  return { db, repos: createRepositories(db) }
}

afterEach(async () => {
  cleanup()
  for (const db of databases) {
    db.close()
    await db.delete()
  }
  databases.length = 0
})

const before: Project = {
  id: 'before',
  name: 'Dự án hiện tại',
  description: '',
  icon: 'folder',
  color: '#FF726D',
  archivedAt: null,
  createdAt: 1000,
  updatedAt: 1000,
}

it('previews from a UTF-8 File before requiring a separate overwrite confirmation', async () => {
  const { db, repos } = database()
  await repos.projects.save(before)
  const after = { ...before, id: 'imported', name: 'Đồ án trong bản sao lưu' }
  const raw = serializeBackup({ ...(await createBackup(db, 10_000)), projects: [after] })
  const bytes = new TextEncoder().encode(raw)
  const file = new File([raw], 'focusflow-backup.json', { type: 'application/json' })
  Object.defineProperty(file, 'arrayBuffer', { value: async () => bytes.buffer })
  const onDataReset = vi.fn()
  render(
    <ToastProvider>
      <BackupPanel
        db={db}
        settings={createDefaultSettings(0)}
        hasActive={false}
        onDataReset={onDataReset}
      />
    </ToastProvider>,
  )

  await act(async () => {
    fireEvent.change(screen.getByLabelText('Chọn tệp JSON để khôi phục'), {
      target: { files: [file] },
    })
  })
  const preview = await screen.findByRole('region', { name: 'Xem trước bản sao lưu' })
  expect(within(preview).getByText('1 dự án · 0 công việc · 0 phiên.')).toBeInTheDocument()
  expect(await repos.projects.list()).toEqual([before])
  fireEvent.click(within(preview).getByRole('button', { name: 'Khôi phục từ tệp' }))
  let dialog = screen.getByRole('dialog', { name: 'Thay thế dữ liệu hiện tại?' })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Quay lại' }))
  expect(await repos.projects.list()).toEqual([before])
  fireEvent.click(within(preview).getByRole('button', { name: 'Khôi phục từ tệp' }))
  dialog = screen.getByRole('dialog', { name: 'Thay thế dữ liệu hiện tại?' })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Thay thế dữ liệu' }))
  await waitFor(async () => expect(await repos.projects.list()).toEqual([after]))
  expect(onDataReset).toHaveBeenCalledTimes(1)
})

it('passes real JSON with Vietnamese content to the download handler', async () => {
  const { db, repos } = database()
  await repos.projects.save(before)
  const download = vi.fn<(name: string, body: string, type: string) => void>()
  render(
    <ToastProvider>
      <BackupPanel
        db={db}
        settings={createDefaultSettings(0)}
        hasActive={false}
        onDataReset={() => undefined}
        download={download}
      />
    </ToastProvider>,
  )
  fireEvent.click(screen.getByRole('button', { name: 'Xuất JSON' }))
  await waitFor(() => expect(download).toHaveBeenCalledTimes(1))
  const call = download.mock.calls[0]
  if (!call) throw new Error('download not started')
  expect(call[0]).toMatch(/^focusflow-backup-.*\.json$/)
  expect(parseBackup(call[1]).projects).toEqual([before])
  expect(call[2]).toBe('application/json;charset=utf-8')
  await waitFor(async () =>
    expect((await repos.settings.get())?.lastBackupAt).toEqual(expect.any(Number)),
  )
})
