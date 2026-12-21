import { expect, test } from '@playwright/test'

test('opens the built app at the intended mobile viewport', async ({ page }) => {
  await page.setViewportSize({ width: 414, height: 896 })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'FocusFlow' })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('lang', 'vi')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(414)
})
