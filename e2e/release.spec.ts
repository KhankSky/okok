import { expect, test, type Page } from '@playwright/test'

test.use({
  timezoneId: 'Asia/Ho_Chi_Minh',
  viewport: { width: 414, height: 896 },
  screen: { width: 414, height: 896 },
  deviceScaleFactor: 1,
  isMobile: true,
  hasTouch: true,
})

const frozenDay = new Date('2026-12-21T02:00:00.000Z')
const durationMs = 25 * 60 * 1000

function nav(page: Page) {
  return page.getByRole('navigation', { name: 'Điều hướng chính' })
}

function toggleStart(page: Page) {
  return page.getByRole('button', { name: 'Bắt đầu tập trung', exact: true })
}

function pauseButton(page: Page) {
  return page.getByRole('button', { name: 'Tạm dừng', exact: true })
}

async function completeFocus(page: Page) {
  await expect(pauseButton(page)).toBeVisible()
  await page.clock.fastForward(durationMs + 1_000)
  await expect(page.getByRole('button', { name: 'Bắt đầu nghỉ', exact: true })).toBeVisible()
}

async function closePwaNotice(page: Page) {
  const banner = page.getByRole('complementary', { name: 'Thông báo ứng dụng' })
  if (await banner.isVisible()) await banner.getByRole('button', { name: 'Đóng thông báo' }).click()
}

async function createProjectAndTask(
  page: Page,
  project: string,
  task: string,
  testInfo?: { outputPath: (name: string) => string },
) {
  await nav(page).getByRole('link', { name: 'Công việc' }).click()
  await page.getByRole('button', { name: 'Dự án', exact: true }).click()
  await page.getByRole('button', { name: 'Thêm dự án' }).click()
  const projectForm = page.getByRole('dialog', { name: 'Tạo dự án' })
  await projectForm.getByLabel('Tên dự án').fill(project)
  await projectForm.getByRole('button', { name: 'Tạo dự án' }).click()
  await page.getByRole('button', { name: new RegExp(project) }).click()
  await page.getByRole('button', { name: 'Thêm việc' }).click()
  const taskForm = page.getByRole('dialog', { name: 'Tạo công việc' })
  await taskForm.getByLabel('Tên công việc').fill(task)
  if (testInfo) await page.screenshot({ path: testInfo.outputPath('create-task-414.png') })
  await taskForm.getByRole('button', { name: 'Tạo công việc' }).click()
  await expect(page.getByRole('button', { name: `Tập trung: ${task}` })).toBeVisible()
  if (testInfo) await page.screenshot({ path: testInfo.outputPath('project-detail-414.png') })
}

async function durableTimerRows(page: Page) {
  return page.evaluate(async () => {
    return new Promise<{ active: number; history: number }>((resolve, reject) => {
      const open = indexedDB.open('focusflow')
      open.onerror = () => reject(open.error)
      open.onsuccess = () => {
        const database = open.result
        const tx = database.transaction(['activeSession', 'sessions'])
        const active = tx.objectStore('activeSession').count()
        const history = tx.objectStore('sessions').count()
        tx.oncomplete = () => {
          database.close()
          resolve({ active: active.result, history: history.result })
        }
        tx.onerror = () => {
          database.close()
          reject(tx.error)
        }
      }
    })
  })
}

test('recommends a long break after four real Focus sessions', async ({ page }, testInfo) => {
  await page.clock.install({ time: frozenDay })
  await page.goto('/#/focus')
  await closePwaNotice(page)
  for (let cycle = 1; cycle <= 4; cycle++) {
    await toggleStart(page).click()
    await completeFocus(page)
    const expected = cycle === 4 ? 'Nghỉ dài' : 'Nghỉ ngắn'
    await expect(page.getByRole('button', { name: expected, exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(page.getByRole('timer')).toHaveText(cycle === 4 ? '15:00' : '05:00')
    if (cycle < 4) await page.getByRole('button', { name: 'Bỏ qua nghỉ' }).click()
  }
  await page.screenshot({ path: testInfo.outputPath('long-break-414.png') })
  expect(await durableTimerRows(page)).toEqual({ active: 0, history: 4 })
})

test('shares one durable Focus slot across two tabs and finalizes it only once', async ({
  context,
  page,
}) => {
  await page.clock.install({ time: frozenDay })
  const other = await context.newPage()
  await other.clock.install({ time: frozenDay })
  await page.goto('/#/focus')
  await other.goto('/#/focus')
  await closePwaNotice(page)
  await closePwaNotice(other)
  await page.bringToFront()
  await toggleStart(page).click()
  await expect(pauseButton(page)).toBeVisible()
  await other.bringToFront()
  await expect(pauseButton(other)).toBeVisible()
  expect(await durableTimerRows(other)).toEqual({ active: 1, history: 0 })
  await pauseButton(other).click()
  const resume = other.getByRole('button', { name: 'Tiếp tục', exact: true })
  await expect(resume).toBeVisible()

  await page.bringToFront()
  await expect(page.getByRole('button', { name: 'Tiếp tục', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click()
  await expect(pauseButton(page)).toBeVisible()
  await page.clock.fastForward(durationMs + 1_000)
  // Either tab may win durable finalization. The observer's local CTA is not evidence of a write.
  await expect.poll(() => durableTimerRows(page)).toEqual({ active: 0, history: 1 })
  await expect(page.getByText('Chu kỳ 1/4', { exact: true })).toBeVisible()
  await other.bringToFront()
  await other.reload()
  await other.clock.fastForward(durationMs + 2_000)
  await expect.poll(() => durableTimerRows(other)).toEqual({ active: 0, history: 1 })
  await expect(other.getByText('Chu kỳ 1/4', { exact: true })).toBeVisible()
})

test('uses dashboard, project, timer, history and settings while disconnected', async ({
  context,
  page,
}, testInfo) => {
  await page.goto('/')
  await expect(
    page.getByRole('progressbar', { name: 'Tiến độ mục tiêu Pomodoro hôm nay' }),
  ).toBeVisible()
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  await page.close()
  await context.setOffline(true)

  const offline = await context.newPage()
  await offline.clock.install({ time: frozenDay })
  await offline.goto('/')
  await expect(
    offline.getByRole('progressbar', { name: 'Tiến độ mục tiêu Pomodoro hôm nay' }),
  ).toHaveAttribute('value', '0')
  await createProjectAndTask(offline, 'Kế hoạch thử ngoại tuyến', 'Ôn bài tiếng Việt', testInfo)
  await offline.getByRole('button', { name: 'Tập trung: Ôn bài tiếng Việt' }).click()
  await completeFocus(offline)
  await nav(offline).getByRole('link', { name: 'Trang chủ' }).click()
  await expect(
    offline.getByRole('progressbar', { name: 'Tiến độ mục tiêu Pomodoro hôm nay' }),
  ).toHaveAttribute('value', '1')
  await offline.screenshot({ path: testInfo.outputPath('dashboard-offline-414.png') })
  await offline.goto('/#/history')
  await expect(offline.getByRole('heading', { name: 'Ôn bài tiếng Việt' })).toBeVisible()
  await offline.screenshot({ path: testInfo.outputPath('history-offline-414.png') })
  await nav(offline).getByRole('link', { name: 'Thống kê' }).click()
  await expect(offline.getByRole('heading', { name: 'Thống kê', exact: true })).toBeVisible()
  await offline.screenshot({ path: testInfo.outputPath('statistics-offline-414.png') })
  await nav(offline).getByRole('link', { name: 'Cài đặt' }).click()
  await expect(offline.getByRole('heading', { name: 'Cài đặt', exact: true })).toBeVisible()
  await offline.screenshot({ path: testInfo.outputPath('settings-offline-414.png') })

  await offline.close()
  const reopened = await context.newPage()
  await reopened.clock.install({ time: frozenDay })
  await reopened.goto('/#/history')
  await expect(reopened.getByText('1 phiên phù hợp')).toBeVisible()
  await expect(reopened.getByRole('heading', { name: 'Ôn bài tiếng Việt' })).toBeVisible()
  expect(
    await reopened.evaluate(() => !navigator.onLine && navigator.serviceWorker.controller !== null),
  ).toBe(true)
})

test('archives, restores and deletes a project without deleting its tasks or Focus history', async ({
  page,
}) => {
  await page.clock.install({ time: frozenDay })
  await page.goto('/')
  await expect(page.getByText('Đã sẵn sàng dùng ngoại tuyến')).toBeVisible()
  await createProjectAndTask(page, 'Dự án kiểm tra', 'Công việc được giữ')
  const projectView = page.url()
  await page.getByRole('button', { name: 'Tập trung: Công việc được giữ' }).click()
  await completeFocus(page)
  await page.goto(projectView)
  await page.getByRole('button', { name: 'Lưu trữ', exact: true }).click()
  await expect(page.getByText('Đã lưu trữ', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Thêm việc' })).toBeDisabled()
  await page.getByRole('button', { name: 'Tất cả dự án' }).click()
  await expect(page.getByText('Đã sẵn sàng dùng ngoại tuyến')).toBeVisible()
  await page.getByText('Đã lưu trữ (1)', { exact: true }).click()
  await page.getByRole('button', { name: /Dự án kiểm tra/ }).click()
  await page.getByRole('button', { name: 'Khôi phục', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Thêm việc' })).toBeEnabled()
  await page.getByRole('button', { name: 'Xóa dự án', exact: true }).click()
  const confirm = page.getByRole('dialog', { name: 'Xóa dự án?' })
  await confirm.getByRole('button', { name: 'Xóa dự án', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Dự án kiểm tra' })).toHaveCount(0)

  const taskMode = page.getByRole('button', { name: 'Công việc', exact: true })
  await taskMode.click()
  await expect(page.getByText('Công việc được giữ', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: /Chi tiết: Công việc được giữ/ }).click()
  const detail = page.getByRole('dialog', { name: 'Công việc được giữ' })
  await expect(detail.getByText('Không thuộc dự án', { exact: true })).toBeVisible()
  await page.goto('/#/history')
  await expect(page.getByRole('heading', { name: 'Công việc được giữ' })).toBeVisible()
  await expect(page.getByText('Dự án kiểm tra', { exact: true })).toBeVisible()
})

const routes = ['/', '/#/tasks', '/#/focus', '/#/history', '/#/statistics', '/#/settings'] as const

test('keeps all six screens within four mobile viewports without runtime or console errors', async ({
  page,
}, testInfo) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  for (const [width, height] of [
    [375, 667],
    [390, 844],
    [414, 896],
    [430, 932],
  ] as const) {
    await page.setViewportSize({ width, height })
    for (const route of routes) {
      await page.goto(route)
      const main = page.locator('main')
      await expect(main.getByRole('heading', { level: 1 })).toBeVisible()
      const links = nav(page).getByRole('link')
      await expect(links).toHaveCount(5)
      for (const link of await links.all()) {
        const bounds = await link.boundingBox()
        expect(bounds?.height).toBeGreaterThanOrEqual(44)
      }
      const measurement = await page.evaluate(() => ({
        viewport: document.documentElement.clientWidth,
        document: document.documentElement.scrollWidth,
      }))
      expect(measurement.document, `${route} tại ${width} × ${height}`).toBeLessThanOrEqual(
        measurement.viewport,
      )
      if (
        width === 414 &&
        (route === '/#/tasks' || route === '/#/statistics' || route === '/#/settings')
      ) {
        await closePwaNotice(page)
        await page.screenshot({ path: testInfo.outputPath(`${route.slice(3)}-414.png`) })
      }
    }
  }
  expect(errors).toEqual([])
})
