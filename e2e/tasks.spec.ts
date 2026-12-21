import { expect, test } from '@playwright/test'

test('creates a project and a Vietnamese task, reloads, then starts a real Focus session', async ({
  page,
}) => {
  await page.goto('/#/tasks')
  await page.getByRole('button', { name: 'Dự án', exact: true }).click()
  await page.getByRole('button', { name: 'Thêm dự án' }).click()
  const project = page.getByRole('dialog', { name: 'Tạo dự án' })
  await project.getByLabel('Tên dự án').fill('Học tiếng Việt')
  await project.getByRole('button', { name: 'Tạo dự án' }).click()
  await page.getByRole('button', { name: /Học tiếng Việt/ }).click()
  await page.getByRole('button', { name: 'Thêm việc' }).click()
  const task = page.getByRole('dialog', { name: 'Tạo công việc' })
  await task.getByLabel('Tên công việc').fill('Ôn bài tập')
  await task.getByRole('button', { name: 'Tạo công việc' }).click()
  await expect(task).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Tập trung: Ôn bài tập' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Học tiếng Việt' })).toBeVisible()
  await page.getByRole('button', { name: 'Tập trung: Ôn bài tập' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Tập trung' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Tạm dừng', exact: true })).toBeVisible()
})
