import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { ToastProvider } from '../../components/ui'
import { createDefaultSettings } from '../../constants/defaults'
import { createRepositories, FocusFlowDatabase } from '../../database'
import { SettingsPage } from './index'
import { preferencesOf, resetPreferences, savePreferences } from './preferences'

const databases: FocusFlowDatabase[] = []
let counter = 0

function setup() {
  const db = new FocusFlowDatabase(`focusflow-settings-test-${++counter}`)
  databases.push(db)
  const repos = createRepositories(db)
  return { db, repos }
}

afterEach(async () => {
  cleanup()
  for (const db of databases) {
    db.close()
    await db.delete()
  }
  databases.length = 0
})

describe('T10 persistence of settings', () => {
  it('saves and resets user preferences without overwriting the stored cycle or backup timestamp', async () => {
    const { db, repos } = setup()
    const initial = { ...createDefaultSettings(1000), completedFocusInCycle: 3, lastBackupAt: 900 }
    await repos.settings.save(initial)
    await savePreferences(
      db,
      { ...preferencesOf(initial), focusDurationSeconds: 3600, soundVolume: 0.4 },
      2000,
    )
    db.close()
    const reloaded = new FocusFlowDatabase(db.name)
    databases.push(reloaded)
    const persisted = createRepositories(reloaded)
    expect(await persisted.settings.get()).toMatchObject({
      completedFocusInCycle: 3,
      lastBackupAt: 900,
      focusDurationSeconds: 3600,
      soundVolume: 0.4,
    })
    await resetPreferences(reloaded, 3000)
    expect(await persisted.settings.get()).toMatchObject({
      completedFocusInCycle: 3,
      lastBackupAt: 900,
      focusDurationSeconds: 1500,
      soundVolume: 0.65,
    })
  })

  it('persists explicit settings changes and only resets calculated data after confirmation', async () => {
    const { db, repos } = setup()
    const initial = { ...createDefaultSettings(1000), completedFocusInCycle: 3 }
    await repos.settings.save(initial)
    render(
      <ToastProvider>
        <SettingsPage db={db} />
      </ToastProvider>,
    )
    const focus = await screen.findByLabelText('Tập trung (phút)')
    fireEvent.change(focus, { target: { value: '0' } })
    fireEvent.click(screen.getByRole('button', { name: 'Lưu cài đặt' }))
    expect(screen.getByText('Nhập số nguyên từ 1 đến 240.')).toBeInTheDocument()
    expect((await repos.settings.get())?.focusDurationSeconds).toBe(1500)
    fireEvent.change(focus, { target: { value: '33' } })
    fireEvent.click(screen.getByRole('switch', { name: 'Tự bắt đầu nghỉ' }))
    fireEvent.click(screen.getByRole('button', { name: 'Lưu cài đặt' }))
    await waitFor(async () =>
      expect(await repos.settings.get()).toMatchObject({
        focusDurationSeconds: 1980,
        autoStartBreak: true,
        completedFocusInCycle: 3,
      }),
    )

    fireEvent.click(screen.getByRole('button', { name: 'Đặt lại mặc định' }))
    let confirm = screen.getByRole('dialog', { name: 'Đặt lại cài đặt?' })
    fireEvent.click(within(confirm).getByRole('button', { name: 'Quay lại' }))
    expect((await repos.settings.get())?.focusDurationSeconds).toBe(1980)

    fireEvent.click(screen.getByRole('button', { name: 'Đặt lại mặc định' }))
    confirm = screen.getByRole('dialog', { name: 'Đặt lại cài đặt?' })
    fireEvent.click(within(confirm).getByRole('button', { name: 'Đặt lại cài đặt' }))
    await waitFor(async () =>
      expect(await repos.settings.get()).toMatchObject({
        focusDurationSeconds: 1500,
        completedFocusInCycle: 3,
      }),
    )
    await act(async () => {
      await repos.projects.save({
        id: 'scope',
        name: 'Giữ công việc khi chưa xác nhận',
        icon: 'folder',
        color: '#FF726D',
        description: '',
        archivedAt: null,
        createdAt: 1000,
        updatedAt: 1000,
      })
    })
    fireEvent.click(await screen.findByRole('button', { name: 'Xóa toàn bộ dữ liệu' }))
    confirm = screen.getByRole('dialog', { name: 'Xóa toàn bộ dữ liệu?' })
    expect(await repos.projects.get('scope')).toBeDefined()
    fireEvent.click(within(confirm).getByRole('button', { name: 'Xóa dữ liệu' }))
    await waitFor(async () => expect(await repos.projects.get('scope')).toBeUndefined())
    expect(await repos.settings.get()).toBeUndefined()
  })
})

it('moves in five-minute steps, keeps direct input, and clamps the limits', async () => {
  const { db, repos } = setup()
  render(
    <ToastProvider>
      <SettingsPage db={db} />
    </ToastProvider>,
  )
  const field = await screen.findByLabelText('Tập trung (phút)')
  const increase = screen.getByRole('button', { name: 'Tăng 5 phút' })
  const decrease = screen.getByRole('button', { name: 'Giảm 5 phút' })
  expect(field).toHaveValue(25)
  for (let i = 0; i < 4; i += 1) fireEvent.click(increase)
  expect(field).toHaveValue(45)
  fireEvent.click(decrease)
  expect(field).toHaveValue(40)
  fireEvent.change(field, { target: { value: '43' } })
  fireEvent.click(increase)
  expect(field).toHaveValue(48)
  fireEvent.change(field, { target: { value: '238' } })
  fireEvent.click(increase)
  expect(field).toHaveValue(240)
  expect(increase).toBeDisabled()
  fireEvent.change(field, { target: { value: '4' } })
  fireEvent.click(decrease)
  expect(field).toHaveValue(1)
  expect(decrease).toBeDisabled()
  fireEvent.change(field, { target: { value: '45' } })
  fireEvent.click(screen.getByRole('button', { name: 'Lưu cài đặt' }))
  await waitFor(async () => expect((await repos.settings.get())?.focusDurationSeconds).toBe(2700))
})
