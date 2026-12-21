import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import type { Project, Session, Task } from '../src/types/domain'

test.use({ timezoneId: 'Asia/Ho_Chi_Minh' })

const midnight = Date.parse('2026-12-20T17:00:00Z')
function task(
  id: string,
  title: string,
  scheduledDate: string | null,
  projectId: string | null = null,
  completedAt: number | null = null,
): Task {
  return {
    id,
    projectId,
    title,
    description: '',
    notes: '',
    priority: 'P4',
    estimatedPomodoros: 0,
    scheduledDate,
    status: completedAt === null ? 'OPEN' : 'COMPLETED',
    completedAt,
    createdAt: 1,
    updatedAt: completedAt ?? 1,
  }
}
function project(id: string, name: string, archivedAt: number | null = null): Project {
  return {
    id,
    name,
    color: '#65CFE9',
    icon: 'book',
    description: '',
    archivedAt,
    createdAt: 1,
    updatedAt: archivedAt ?? 1,
  }
}
function session(
  id: string,
  type: Session['type'],
  status: Session['status'],
  startAt: number,
  endAt: number,
): Session {
  return {
    id,
    type,
    status,
    taskId: null,
    projectId: null,
    taskTitle: null,
    projectName: null,
    startedAt: startAt,
    endedAt: endAt,
    plannedDurationSeconds: 1500,
    actualDurationSeconds: (endAt - startAt) / 1000,
    pausedDurationSeconds: 0,
    workingSegments: [{ startAt, endAt }],
    createdAt: endAt,
    updatedAt: endAt,
  }
}

async function seed(
  page: Page,
  rows: { tasks?: Task[]; projects?: Project[]; sessions?: Session[] },
) {
  await expect(
    page.getByRole('progressbar', { name: 'Tiến độ mục tiêu Pomodoro hôm nay' }),
  ).toBeVisible()
  await page.evaluate(async (fixtures) => {
    await new Promise<void>((resolve, reject) => {
      const open = indexedDB.open('focusflow')
      open.onerror = () => reject(open.error)
      open.onsuccess = () => {
        const db = open.result
        const tx = db.transaction(['tasks', 'projects', 'sessions'], 'readwrite')
        for (const row of fixtures.tasks ?? []) tx.objectStore('tasks').put(row)
        for (const row of fixtures.projects ?? []) tx.objectStore('projects').put(row)
        for (const row of fixtures.sessions ?? []) tx.objectStore('sessions').put(row)
        tx.oncomplete = () => {
          db.close()
          resolve()
        }
        tx.onerror = () => {
          db.close()
          reject(tx.error)
        }
      }
    })
  }, rows)
  await page.reload()
}

async function dismissOptionalPwaNotice(page: Page) {
  const notice = page.getByRole('complementary', { name: 'Thông báo ứng dụng' })
  if (await notice.isVisible()) await notice.getByRole('button', { name: 'Đóng thông báo' }).click()
}

test('uses live dashboard data, writes a quick task, opens project and starts a real timer', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 414, height: 896 })
  await page.clock.install({ time: new Date('2026-12-21T04:00:00Z') })
  await page.goto('/')
  await seed(page, {
    projects: [project('routine', 'Nếp học'), project('archive', 'Mùa trước', midnight - 1)],
    tasks: [
      task('t1', 'Đọc hôm nay', '2026-12-21', 'routine'),
      task('t2', 'Đọc ngày mai', '2026-12-22'),
      task('t3', 'Việc quá hạn', '2026-12-20'),
      task('t4', 'Việc hộp thư', null),
      task('t5', 'Việc sau bảy ngày', '2026-12-28'),
      task('t6', 'Xong buổi sáng', '2026-12-21', 'routine', midnight + 600_000),
      task('t7', 'Không hiện trong hôm nay', '2026-12-21', 'archive'),
    ],
    sessions: [
      session('closed', 'FOCUS', 'COMPLETED', midnight - 60_000, midnight + 60_000),
      session('stopped', 'FOCUS', 'STOPPED', midnight + 100_000, midnight + 160_000),
      session('break', 'SHORT_BREAK', 'COMPLETED', midnight + 180_000, midnight + 360_000),
    ],
  })
  const hero = page.getByRole('region', { name: 'Hôm nay', exact: true })
  await expect(hero.getByText('2 phút', { exact: true })).toBeVisible()
  await expect(hero.getByRole('progressbar')).toHaveAttribute('value', '1')
  const filter = page.getByRole('group', { name: 'Lọc danh sách thông minh' })
  const visibleTasks = page.getByRole('list', { name: 'Công việc trong danh sách đã chọn' })
  await expect(visibleTasks.getByText('Đọc hôm nay', { exact: true })).toBeVisible()
  await expect(visibleTasks.getByText('Không hiện trong hôm nay')).toHaveCount(0)
  await dismissOptionalPwaNotice(page)
  await page.screenshot({ path: testInfo.outputPath('dashboard-414.png') })
  const listed = [
    ['Hộp thư', 'Việc hộp thư'],
    ['Ngày mai', 'Đọc ngày mai'],
    ['7 ngày tới', 'Việc sau bảy ngày'],
    ['Quá hạn', 'Việc quá hạn'],
    ['Hoàn thành', 'Xong buổi sáng'],
  ] as const
  for (const [label, name] of listed) {
    await filter.getByRole('button', { name: label, exact: true }).click()
    await expect(visibleTasks.getByText(name, { exact: true })).toBeVisible()
  }
  await filter.getByRole('button', { name: 'Hôm nay', exact: true }).click()
  await page.getByRole('button', { name: 'Thêm việc' }).click()
  const sheet = page.getByRole('dialog', { name: 'Thêm công việc nhanh' })
  await expect(sheet.getByRole('textbox', { name: 'Tên công việc' })).toBeFocused()
  await sheet.getByRole('textbox', { name: 'Tên công việc' }).fill('Ôn từ vựng')
  await sheet.getByRole('button', { name: 'Lưu công việc' }).click()
  await expect(sheet).toHaveCount(0)
  await expect(visibleTasks.getByText('Ôn từ vựng', { exact: true })).toBeVisible()
  await page.reload()
  await expect(visibleTasks.getByText('Ôn từ vựng', { exact: true })).toBeVisible()
  await dismissOptionalPwaNotice(page)
  await page.getByRole('button', { name: 'Hoàn thành Ôn từ vựng' }).click()
  await expect(visibleTasks.getByText('Ôn từ vựng', { exact: true })).toHaveCount(0)
  await filter.getByRole('button', { name: 'Hoàn thành', exact: true }).click()
  await expect(visibleTasks.getByText('Ôn từ vựng', { exact: true })).toBeVisible()

  await page.getByText('Lưu trữ (1)', { exact: true }).click()
  await expect(page.getByRole('link', { name: 'Mở dự án: Mùa trước' })).toBeVisible()
  await page.getByRole('link', { name: 'Mở dự án: Nếp học' }).click()
  await expect(page).toHaveURL(/#\/tasks\?project=routine$/)
  await page
    .getByRole('navigation', { name: 'Điều hướng chính' })
    .getByRole('link', { name: 'Trang chủ' })
    .click()
  await page.getByRole('button', { name: 'Tập trung nhanh' }).click()
  await expect(page.getByRole('button', { name: 'Tạm dừng', exact: true })).toBeEnabled()
  await page.getByRole('button', { name: 'Tạm dừng', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Tiếp tục', exact: true })).toBeEnabled()
  await page
    .getByRole('navigation', { name: 'Điều hướng chính' })
    .getByRole('link', { name: 'Trang chủ' })
    .click()
  await page
    .getByRole('group', { name: 'Thao tác nhanh' })
    .getByRole('button', { name: 'Tiếp tục phiên', exact: true })
    .click()
  await expect(page.getByRole('button', { name: 'Tạm dừng', exact: true })).toBeEnabled()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(414)
})

test('switches today and overdue lists at local midnight without navigation', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 })
  await page.clock.install({ time: new Date('2026-12-21T16:59:45Z') })
  await page.goto('/')
  await seed(page, {
    tasks: [task('old', 'Ngày cũ', '2026-12-21'), task('new', 'Ngày mới', '2026-12-22')],
  })
  const list = page.getByRole('list', { name: 'Công việc trong danh sách đã chọn' })
  await expect(list.getByText('Ngày cũ', { exact: true })).toBeVisible()
  await page.clock.fastForward(18_000)
  await expect(list.getByText('Ngày mới', { exact: true })).toBeVisible()
  const filter = page.getByRole('group', { name: 'Lọc danh sách thông minh' })
  await dismissOptionalPwaNotice(page)
  await filter.getByRole('button', { name: 'Quá hạn', exact: true }).click()
  await expect(list.getByText('Ngày cũ', { exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375)
})
