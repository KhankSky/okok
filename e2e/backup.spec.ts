import { expect, test } from '@playwright/test'

test('exports, confirms reset, previews and restores Vietnamese browser data', async ({
  page,
}, testInfo) => {
  await page.goto('/#/tasks')
  await page.getByRole('button', { name: 'Thêm việc' }).click()
  const create = page.getByRole('dialog', { name: 'Tạo công việc' })
  await create.getByLabel('Tên công việc').fill('Ghi chú có dấu')
  await create.getByRole('button', { name: 'Tạo công việc' }).click()
  const navigation = page.getByRole('navigation', { name: 'Điều hướng chính' })
  await navigation.getByRole('link', { name: 'Cài đặt' }).click()
  const ready = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Xuất JSON' }).click()
  const backupPath = testInfo.outputPath('focusflow-backup.json')
  await (await ready).saveAs(backupPath)

  await page.getByRole('button', { name: 'Xóa toàn bộ dữ liệu' }).click()
  const reset = page.getByRole('dialog', { name: 'Xóa toàn bộ dữ liệu?' })
  await reset.getByRole('button', { name: 'Xóa dữ liệu', exact: true }).click()
  await navigation.getByRole('link', { name: 'Công việc' }).click()
  await expect(page.getByText('Chưa có công việc', { exact: true })).toBeVisible()
  await navigation.getByRole('link', { name: 'Cài đặt' }).click()

  await page.getByLabel('Chọn tệp JSON để khôi phục').setInputFiles(backupPath)
  await page.getByRole('button', { name: 'Khôi phục từ tệp' }).click()
  const confirm = page.getByRole('dialog', { name: 'Thay thế dữ liệu hiện tại?' })
  await confirm.getByRole('button', { name: 'Thay thế dữ liệu' }).click()
  await expect(page.getByText('Đã khôi phục bản sao lưu.', { exact: true })).toBeVisible()
  await navigation.getByRole('link', { name: 'Công việc' }).click()
  await expect(page.getByText('Ghi chú có dấu', { exact: true })).toBeVisible()
})
