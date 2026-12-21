import { expect, test } from '@playwright/test'

test('adds five-minute steps and remembers a new duration without changing an active Pomodoro', async ({
  page,
}) => {
  await page.clock.install({ time: new Date('2026-12-21T09:00:00.000Z') })
  await page.goto('/#/focus')
  const timer = page.getByRole('timer')
  await expect(timer).toHaveText('25:00')
  await page.getByRole('button', { name: 'Bắt đầu tập trung' }).click()
  await page.getByRole('button', { name: 'Tạm dừng', exact: true }).click()
  const remaining = await timer.textContent()
  const nav = page.getByRole('navigation', { name: 'Điều hướng chính' })
  await nav.getByRole('link', { name: 'Cài đặt' }).click()
  const field = page.getByLabel('Tập trung (phút)')
  for (let i = 0; i < 4; i += 1) await page.getByRole('button', { name: 'Tăng 5 phút' }).click()
  await expect(field).toHaveValue('45')
  await page.getByRole('button', { name: 'Lưu cài đặt' }).click()
  await expect(page.getByText('Đã lưu cài đặt.', { exact: true })).toBeVisible()
  await page.reload()
  await expect(field).toHaveValue('45')
  await nav.getByRole('link', { name: 'Tập trung', exact: true }).click()
  await expect(timer).toHaveText(remaining ?? '')
  await page.getByRole('button', { name: 'Đặt lại', exact: true }).click()
  const confirm = page.getByRole('dialog')
  await confirm.getByRole('button', { name: 'Đặt lại', exact: true }).click()
  await expect(timer).toHaveText('45:00')
})
