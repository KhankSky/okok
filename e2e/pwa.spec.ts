import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { extname, resolve, sep } from 'node:path'
import { expect, test, type Page } from '@playwright/test'

const dist = resolve(process.env.FOCUSFLOW_PWA_TEST_DIST ?? 'dist')
const contentTypes: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
}

async function serveBuild(prefix: '/' | '/focusflow/') {
  let workerVersion = 1
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1')
    if (prefix !== '/' && url.pathname === '/probe') {
      res.writeHead(200, { 'Content-Type': contentTypes['.html'] ?? 'text/html' })
      res.end('<!doctype html><title>Outside the app scope</title>')
      return
    }
    if (!url.pathname.startsWith(prefix)) {
      res.writeHead(404).end()
      return
    }
    const relative = decodeURIComponent(url.pathname.slice(prefix.length)) || 'index.html'
    const file = resolve(dist, relative)
    if (!file.startsWith(dist + sep)) {
      res.writeHead(404).end()
      return
    }
    try {
      const data = await readFile(file)
      res.writeHead(200, {
        'Content-Type': contentTypes[extname(file)] ?? 'application/octet-stream',
        'Cache-Control': 'no-store',
      })
      if (relative === 'sw.js' && workerVersion > 1) {
        // Only this test server changes the delivered worker to simulate a second deployment.
        res.end(
          `${data.toString()}\nself.addEventListener('message', (event) => { if (event.data === 'test-version') event.ports[0].postMessage(${workerVersion}); });\n`,
        )
      } else {
        res.end(data)
      }
    } catch {
      res.writeHead(404).end()
    }
  })
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready))
  const address = server.address() as AddressInfo
  const origin = `http://127.0.0.1:${address.port}`
  return {
    url: `${origin}${prefix}`,
    probeUrl: `${origin}/probe`,
    bumpWorker: () => {
      workerVersion++
    },
    close: () =>
      new Promise<void>((done, reject) => {
        server.close((error) => (error ? reject(error) : done()))
        server.closeAllConnections()
      }),
  }
}

async function readyScope(page: Page) {
  return page.evaluate(async () => (await navigator.serviceWorker.ready).scope)
}

async function verifyIcons(page: Page) {
  const metadata = await page.evaluate(async () => {
    const link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]')
    if (!link) return null
    const manifest = (await (await fetch(link.href)).json()) as {
      start_url: string
      scope: string
      display: string
      icons: { src: string; sizes: string; purpose: string }[]
    }
    const apple = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]')
    const load = async (url: string) => {
      const image = new Image()
      image.src = url
      await image.decode()
      return `${image.naturalWidth}x${image.naturalHeight}`
    }
    return {
      display: manifest.display,
      startUrl: new URL(manifest.start_url, link.href).href,
      scope: new URL(manifest.scope, link.href).href,
      icons: await Promise.all(
        manifest.icons.map(async (icon) => ({
          declared: icon.sizes,
          purpose: icon.purpose,
          actual: await load(new URL(icon.src, link.href).href),
        })),
      ),
      apple: apple ? await load(apple.href) : null,
    }
  })
  expect(metadata?.apple).toBe('180x180')
  expect(metadata?.icons).toEqual([
    { declared: '192x192', purpose: 'any', actual: '192x192' },
    { declared: '512x512', purpose: 'any', actual: '512x512' },
    { declared: '512x512', purpose: 'maskable', actual: '512x512' },
  ])
  return metadata
}

async function testStorage(page: Page, operation: 'write' | 'read') {
  return page.evaluate(async (action) => {
    return new Promise<string | undefined>((resolveValue, reject) => {
      const request = indexedDB.open('focusflow-e2e-upgrade-data', 1)
      request.onupgradeneeded = () => request.result.createObjectStore('data')
      request.onerror = () => reject(request.error)
      request.onsuccess = () => {
        const database = request.result
        const transaction = database.transaction(
          'data',
          action === 'write' ? 'readwrite' : 'readonly',
        )
        const data = transaction.objectStore('data')
        let value: string | undefined
        if (action === 'write') data.put('bền vững', 'persistent')
        else {
          const read = data.get('persistent')
          read.onsuccess = () => {
            value = typeof read.result === 'string' ? read.result : undefined
          }
        }
        transaction.oncomplete = () => {
          database.close()
          resolveValue(value)
        }
        transaction.onerror = () => {
          database.close()
          reject(transaction.error)
        }
      }
    })
  }, operation)
}

for (const prefix of ['/', '/focusflow/'] as const) {
  test(`installs and cold-opens offline on ${prefix}`, async ({ page, context, browserName }) => {
    const fixture = await serveBuild(prefix)
    try {
      await page.goto(fixture.url)
      await expect(page.locator('main')).toBeVisible()
      const metadata = await verifyIcons(page)
      expect(metadata).toMatchObject({
        display: 'standalone',
        startUrl: fixture.url,
        scope: fixture.url,
      })
      expect(await readyScope(page)).toBe(fixture.url)
      await expect(page.getByText('Đã sẵn sàng dùng ngoại tuyến')).toBeVisible()
      await expect(page.getByText('FocusFlow có bản mới')).toHaveCount(0)
      const nav = page.getByRole('navigation', { name: 'Điều hướng chính' })
      if ((await nav.count()) > 0) {
        const navBox = await nav.boundingBox()
        const noticeBox = await page.getByLabel('Thông báo ứng dụng').boundingBox()
        if (!navBox || !noticeBox) throw new Error('Thiếu thanh điều hướng hoặc thông báo PWA')
        expect(noticeBox.y + noticeBox.height).toBeLessThan(navBox.y)
      }
      await page.close()
      await context.setOffline(true)
      const cold = await context.newPage()
      const response = await cold.goto(`${fixture.url}#/`)
      await expect(cold.locator('main')).toBeVisible()
      expect(await cold.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true)
      if (browserName === 'chromium') expect(response?.fromServiceWorker()).toBe(true)
    } finally {
      await fixture.close()
    }
  })
}

test('announces a waiting update without reloading and keeps IndexedDB through activation', async ({
  page,
  context,
}) => {
  const fixture = await serveBuild('/focusflow/')
  try {
    await page.goto(fixture.url)
    await readyScope(page)
    await page.reload()
    await expect(page.locator('main')).toBeVisible()
    expect(await page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true)
    await testStorage(page, 'write')

    const probe = await context.newPage()
    await probe.goto(fixture.probeUrl)
    expect(await probe.evaluate(() => navigator.serviceWorker.controller)).toBe(null)

    let navigations = 0
    page.on('framenavigated', (frame) => {
      if (frame === page.mainFrame()) navigations++
    })
    fixture.bumpWorker()
    await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.update())
    await expect(page.getByText('FocusFlow có bản mới')).toBeVisible()
    await expect
      .poll(async () =>
        page.evaluate(async () => (await navigator.serviceWorker.ready).waiting?.state),
      )
      .toBe('installed')
    expect(navigations).toBe(0)
    expect(await testStorage(page, 'read')).toBe('bền vững')
    await page.getByRole('button', { name: 'Đóng thông báo' }).click()
    await expect(page.getByText('FocusFlow có bản mới')).toHaveCount(0)
    await page.close()

    await expect
      .poll(async () =>
        probe.evaluate(async (url) => {
          const registration = await navigator.serviceWorker.getRegistration(url)
          return registration?.waiting === null && registration.active?.state === 'activated'
        }, fixture.url),
      )
      .toBe(true)
    const reopened = await context.newPage()
    await reopened.goto(fixture.url)
    const version = await reopened.evaluate(
      () =>
        new Promise<number | null>((resolveVersion) => {
          const worker = navigator.serviceWorker.controller
          if (!worker) return resolveVersion(null)
          const channel = new MessageChannel()
          const timeout = window.setTimeout(() => resolveVersion(null), 1_000)
          channel.port1.onmessage = (event: MessageEvent<number>) => {
            window.clearTimeout(timeout)
            channel.port1.close()
            resolveVersion(event.data)
          }
          worker.postMessage('test-version', [channel.port2])
        }),
    )
    expect(version).toBe(2)
    expect(await testStorage(reopened, 'read')).toBe('bền vững')
  } finally {
    await fixture.close()
  }
})
