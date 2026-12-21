import { expect, test } from '@playwright/test'

test('renders real charts from a completed Focus session without mobile overflow', async ({
  page,
}) => {
  await page.setViewportSize({ width: 414, height: 896 })
  await page.clock.install({ time: new Date('2026-12-21T09:00:00.000Z') })
  await page.goto('/#/focus')
  await page.getByRole('button', { name: 'Bắt đầu tập trung' }).click()
  await expect(page.getByRole('button', { name: 'Tạm dừng', exact: true })).toBeVisible()
  await page.clock.fastForward(26 * 60 * 1000)
  await expect(page.getByRole('button', { name: 'Bắt đầu nghỉ' })).toBeVisible()
  await page
    .getByRole('navigation', { name: 'Điều hướng chính' })
    .getByRole('link', { name: 'Thống kê' })
    .click()
  await expect(page.getByRole('heading', { level: 1, name: 'Thống kê' })).toBeVisible()
  await expect(page.getByLabel('1 trên 8 Pomodoro hôm nay')).toBeVisible()
  await expect(page.locator('svg.recharts-surface').first()).toBeVisible()
  await expect(page.getByRole('link', { name: 'Xem lịch sử phiên' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(414)
})
