import { defineConfig, devices } from '@playwright/test'

const chromiumPath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
// XS Max layout target; this is a touch/browser emulation, not the actual iPhone.
const mobileProfile = {
  ...devices['iPhone 11 Pro Max'],
  viewport: { width: 414, height: 896 },
  screen: { width: 414, height: 896 },
  deviceScaleFactor: 1,
}
const projects = [
  {
    name: 'chromium-mobile',
    use: {
      ...mobileProfile,
      defaultBrowserType: 'chromium' as const,
      ...(chromiumPath ? { launchOptions: { executablePath: chromiumPath } } : {}),
    },
  },
  {
    name: 'webkit-mobile',
    use: {
      ...mobileProfile,
      defaultBrowserType: 'webkit' as const,
    },
  },
]

export default defineConfig({
  testDir: './e2e',
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  use: { baseURL: 'http://127.0.0.1:4173', trace: 'retain-on-failure' },
  projects,
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port 4173 --strictPort',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 30000,
  },
})
