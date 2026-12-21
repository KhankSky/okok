import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { createDefaultSettings } from '../src/constants/defaults'

test.use({ serviceWorkers: 'block' })

async function prepare(page: Page, focusDurationSeconds = 60) {
  await page.clock.install({ time: new Date('2026-12-21T09:00:00.000Z') })
  await page.goto('/#/focus')
  await expect(page.getByRole('button', { name: 'Bắt đầu tập trung' })).toBeEnabled()
  const settings = {
    ...createDefaultSettings(1),
    soundEnabled: false,
    focusDurationSeconds,
    shortBreakDurationSeconds: 2,
  }
  await page.evaluate(async (value) => {
    await new Promise<void>((resolve, reject) => {
      const open = indexedDB.open('focusflow')
      open.onerror = () => reject(open.error)
      open.onsuccess = () => {
        const database = open.result
        const tx = database.transaction('settings', 'readwrite')
        tx.objectStore('settings').put(value)
        tx.oncomplete = () => {
          database.close()
          resolve()
        }
        tx.onerror = () => {
          database.close()
          reject(tx.error)
        }
      }
    })
  }, settings)
  await page.reload()
  await expect(page.getByRole('button', { name: 'Bắt đầu tập trung' })).toBeEnabled()
}

async function sessionRecords(page: Page) {
  return page.evaluate(
    async () =>
      new Promise<
        Array<{ id: string; status: string; actualDurationSeconds: number; taskId: string | null }>
      >((resolve, reject) => {
        const open = indexedDB.open('focusflow')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const database = open.result
          const request = database.transaction('sessions').objectStore('sessions').getAll()
          request.onsuccess = () => {
            database.close()
            resolve(request.result)
          }
          request.onerror = () => {
            database.close()
            reject(request.error)
          }
        }
      }),
  )
}

test('quick focus survives pause, route navigation and reload; reset clears without writing history', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 414, height: 896 })
  await prepare(page)
  const timer = page.getByRole('timer')
  await expect(timer).toHaveText('01:00')
  await page.screenshot({ path: testInfo.outputPath('timer-idle.png') })
  await page.getByRole('button', { name: 'Mở chế độ toàn màn hình' }).click()
  const immersive = page.getByRole('dialog', { name: 'Chế độ tập trung' })
  await expect(immersive).toBeVisible()
  await expect(immersive.getByRole('button', { name: 'Thoát toàn màn hình' })).toBeFocused()
  await immersive.getByRole('button', { name: 'Bắt đầu tập trung' }).click()
  await expect(immersive.getByRole('button', { name: 'Tạm dừng', exact: true })).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('timer-running.png') })
  await immersive.getByRole('button', { name: 'Thoát toàn màn hình' }).click()
  await expect(immersive).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Mở chế độ toàn màn hình' })).toBeFocused()
  await page.clock.fastForward(2500)
  await page.getByRole('button', { name: 'Tạm dừng', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Tiếp tục', exact: true })).toBeVisible()
  const paused = await timer.textContent()
  expect(paused).not.toBe('01:00')
  await page.screenshot({ path: testInfo.outputPath('timer-paused.png') })

  const nav = page.getByRole('navigation', { name: 'Điều hướng chính' })
  await nav.getByRole('link', { name: 'Cài đặt' }).click()
  const mini = page.getByRole('complementary', { name: 'Phiên đang mở' })
  await expect(mini.getByRole('timer')).toHaveText(paused ?? '')
  await page.clock.fastForward(4000)
  await expect(mini.getByRole('timer')).toHaveText(paused ?? '')
  await page.reload()
  await expect(mini.getByRole('timer')).toHaveText(paused ?? '')
  await mini.getByRole('link', { name: 'Về màn hình tập trung' }).click()
  await expect(mini).toHaveCount(0)
  await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Tạm dừng', exact: true })).toBeVisible()

  await page.getByRole('button', { name: 'Đặt lại', exact: true }).click()
  const reset = page.getByRole('dialog', { name: 'Đặt lại phiên này?' })
  await reset.getByRole('button', { name: 'Quay lại' }).click()
  await expect(page.getByRole('button', { name: 'Tạm dừng', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Đặt lại', exact: true }).click()
  await reset.getByRole('button', { name: 'Đặt lại', exact: true }).click()
  await expect(timer).toHaveText('01:00')
  await expect(page.getByRole('button', { name: 'Bắt đầu tập trung' })).toBeEnabled()
  expect(await sessionRecords(page)).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(414)
})

test('persists one completed focus, offers a short break, and records stop as stopped', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 375, height: 667 })
  await prepare(page, 3)
  await expect(page.getByRole('timer')).toHaveText('00:03')
  await page.getByRole('button', { name: 'Bắt đầu tập trung' }).click()
  await expect(page.getByRole('button', { name: 'Tạm dừng', exact: true })).toBeVisible()
  await page.clock.fastForward(4000)
  await expect(page.getByRole('button', { name: 'Bắt đầu nghỉ' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Nghỉ ngắn', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await page.screenshot({ path: testInfo.outputPath('timer-short-break.png') })
  await expect.poll(async () => (await sessionRecords(page)).length).toBe(1)
  const sessions = await sessionRecords(page)
  expect(sessions[0]).toMatchObject({ status: 'COMPLETED', actualDurationSeconds: 3, taskId: null })
  await page.getByRole('button', { name: 'Bỏ qua nghỉ' }).click()
  await page.getByRole('button', { name: 'Bắt đầu tập trung' }).click()
  await expect(page.getByRole('button', { name: 'Dừng', exact: true })).toBeVisible()
  await page.clock.fastForward(1200)
  await page.getByRole('button', { name: 'Dừng', exact: true }).click()
  await page
    .getByRole('dialog', { name: 'Dừng phiên này?' })
    .getByRole('button', { name: 'Dừng phiên' })
    .click()
  await expect(page.getByRole('button', { name: 'Bắt đầu tập trung' })).toBeEnabled()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Bắt đầu tập trung' })).toBeEnabled()
  const saved = await sessionRecords(page)
  expect(saved).toHaveLength(2)
  expect(saved.map((item) => item.status).sort()).toEqual(['COMPLETED', 'STOPPED'])
  expect(saved.find((item) => item.status === 'STOPPED')?.actualDurationSeconds).toBeGreaterThan(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375)
})

test('uses real tasks from IndexedDB and consumes a one-shot start intent', async ({ page }) => {
  await prepare(page, 60)
  await page.evaluate(async () => {
    await new Promise<void>((resolve, reject) => {
      const open = indexedDB.open('focusflow')
      open.onerror = () => reject(open.error)
      open.onsuccess = () => {
        const database = open.result
        const tx = database.transaction(['projects', 'tasks'], 'readwrite')
        tx.objectStore('projects').put({
          id: 'study',
          name: 'Ngoại ngữ',
          icon: 'book-open',
          color: '#ff726d',
          description: '',
          archivedAt: null,
          createdAt: 1,
          updatedAt: 1,
        })
        tx.objectStore('tasks').put({
          id: 'listen',
          projectId: 'study',
          title: 'Nghe và chữa bài',
          description: '',
          notes: '',
          priority: 'P2',
          estimatedPomodoros: 2,
          scheduledDate: null,
          status: 'OPEN',
          completedAt: null,
          createdAt: 1,
          updatedAt: 1,
        })
        tx.oncomplete = () => {
          database.close()
          resolve()
        }
        tx.onerror = () => {
          database.close()
          reject(tx.error)
        }
      }
    })
    // Mirrors the same public router state consumed from T05; no internal timer calls.
    const last = history.state as object
    history.replaceState(
      { ...last, key: 'test-task-intent', usr: { taskId: 'listen', autoStart: true } },
      '',
    )
  })
  await page.reload()
  await expect(page.getByRole('button', { name: 'Tạm dừng', exact: true })).toBeVisible()
  await expect(page.getByText('Ngoại ngữ', { exact: true })).toBeVisible()
  await expect(page.getByText('Nghe và chữa bài', { exact: true })).toBeVisible()
  await expect(page.getByText('0/2 Pomodoro hoàn thành cho công việc')).toBeVisible()
  await expect.poll(() => page.evaluate(() => history.state.usr)).toBeNull()
  await page.getByRole('button', { name: 'Đặt lại', exact: true }).click()
  await page
    .getByRole('dialog', { name: 'Đặt lại phiên này?' })
    .getByRole('button', { name: 'Đặt lại', exact: true })
    .click()
  const restart = page.getByRole('button', { name: 'Bắt đầu tập trung' })
  await expect(restart).toBeEnabled()
  await page.reload()
  await expect(restart).toBeEnabled()
  expect(await sessionRecords(page)).toEqual([])
})
