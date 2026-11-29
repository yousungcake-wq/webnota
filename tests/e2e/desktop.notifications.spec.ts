import { expect, test } from '@playwright/test'
import { failOnConsoleErrors, newPageFromSidebar, openApp, waitForNewPage } from './helpers'

test('inbox: a due reminder is unread with a badge, opens its block, then read; coming ones listed (M10-01)', async ({
  page,
}) => {
  const check = failOnConsoleErrors(page)
  await openApp(page)
  await newPageFromSidebar(page)
  await waitForNewPage(page)
  await page.fill('.page-title', 'Chores')
  const ed = page.locator('.wn-editor')
  await ed.click()
  // due already: today at 00:01
  await page.keyboard.type('water plants @오늘')
  await page.keyboard.press('Enter')
  await ed.locator('.mention[data-kind="date"]').first().click()
  await page.getByRole('combobox', { name: '알림' }).selectOption('custom')
  await page.getByLabel('알림 시각').fill('00:01')
  await page.keyboard.press('Escape')
  // coming up: tomorrow
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await page.keyboard.type('call mom @내일')
  await page.keyboard.press('Enter')
  await ed.locator('.mention[data-kind="date"]').nth(1).click()
  await page.getByRole('combobox', { name: '알림' }).selectOption('day9')
  await page.keyboard.press('Escape')

  // due while the app is open: a toast to open it (M10-02)
  const toast = page.locator('.toast', { hasText: 'water plants' })
  await expect(toast).toBeVisible({ timeout: 20000 })
  await expect(toast.getByRole('button', { name: '열기' })).toBeVisible()
  const side = page.locator('[data-side-notifications]')
  await expect(side.locator('[data-notif-badge]')).toHaveText('1', { timeout: 10000 })
  await side.click()
  const inbox = page.locator('[data-notifications]')
  await expect(inbox).toContainText('지난 알림')
  await expect(inbox).toContainText('예정')
  const due = inbox.locator('.notif-item.is-unread')
  await expect(due).toHaveCount(1)
  await expect(due).toContainText('water plants')
  await expect(inbox.locator('.notif-item', { hasText: 'call mom' })).not.toHaveClass(/is-unread/)
  await due.click()
  await expect(page.locator('.page-title')).toHaveValue('Chores')
  await expect(page).toHaveURL(/\/b\//) // straight to the block
  await expect(side.locator('[data-notif-badge]')).toHaveCount(0)
  check()
})

test('settings → notifications: device notifications switch and the default reminder time (M10-02, ST-09)', async ({
  page,
}) => {
  await openApp(page)
  await page.goto('/#/settings')
  const card = page.locator('[data-notification-settings]')
  await expect(card.getByRole('switch', { name: '기기 알림 받기' })).toBeVisible()
  await card.getByLabel('알림 기본 시각').fill('07:30')
  await page.goto('/')
  await newPageFromSidebar(page)
  await waitForNewPage(page)
  await page.locator('.wn-editor').click()
  await page.keyboard.type('run @내일')
  await page.keyboard.press('Enter')
  await page.locator('.wn-editor .mention[data-kind="date"]').click()
  await expect(page.getByRole('combobox', { name: '알림' }).locator('option', { hasText: '당일 07:30' })).toHaveCount(1)
})

test('push while closed: the switch subscribes, the worker gets only times, the device keeps titles (M10-03, NT-04)', async ({
  page,
  context,
}) => {
  const WORKER = 'https://worker.test'
  await context.grantPermissions(['notifications'])
  const posts: { path: string; body: { times?: number[]; subscription?: { endpoint: string }; endpoint?: string } }[] =
    []
  await page.addInitScript((w) => {
    localStorage.setItem('webnota:worker', w)
    // a stand-in push manager (no real push service in tests)
    let sub: unknown = null
    const fake = {
      endpoint: 'https://push.example/abc123456',
      toJSON: () => ({ endpoint: 'https://push.example/abc123456', keys: { p256dh: 'p', auth: 'a' } }),
      unsubscribe: async () => ((sub = null), true),
    }
    const reg = {
      pushManager: { getSubscription: async () => sub, subscribe: async () => ((sub = fake), fake) },
    }
    Object.defineProperty(navigator.serviceWorker, 'ready', { get: () => Promise.resolve(reg) })
  }, WORKER)
  await page.route(`${WORKER}/push/**`, async (r) => {
    const path = new URL(r.request().url()).pathname
    const headers = { 'Access-Control-Allow-Origin': '*' }
    if (path === '/push/key')
      return r.fulfill({ contentType: 'application/json', headers, body: JSON.stringify({ publicKey: 'BAAA' }) })
    if (r.request().method() === 'OPTIONS')
      return r.fulfill({ headers: { ...headers, 'Access-Control-Allow-Headers': 'Content-Type' } })
    posts.push({ path, body: r.request().postDataJSON() })
    return r.fulfill({ contentType: 'application/json', headers, body: '{"ok":true}' })
  })
  await openApp(page)
  await newPageFromSidebar(page)
  await waitForNewPage(page)
  await page.fill('.page-title', 'Trip')
  await page.locator('.wn-editor').click()
  await page.keyboard.type('pack bags @내일')
  await page.keyboard.press('Enter')
  await page.locator('.wn-editor .mention[data-kind="date"]').click()
  await page.getByRole('combobox', { name: '알림' }).selectOption('day9')
  await page.keyboard.press('Escape')

  await page.goto('/#/settings')
  const sw = page.locator('[data-notification-settings]').getByRole('switch', { name: /푸시/ })
  await sw.click()
  await expect(sw).toHaveAttribute('aria-checked', 'true')
  await expect.poll(() => posts.filter((p) => p.path === '/push/subscribe').length).toBeGreaterThan(0)
  const sent = posts.find((p) => p.path === '/push/subscribe')!.body
  expect(sent.subscription?.endpoint).toBe('https://push.example/abc123456')
  expect(sent.times).toHaveLength(1)
  expect(JSON.stringify(sent)).not.toContain('pack bags') // only times leave the device

  // the service worker's copy has the words
  const items = await page.evaluate(
    () =>
      new Promise<{ title: string; url: string }[]>((resolve) => {
        const r = indexedDB.open('wn:push', 1)
        r.onsuccess = () => {
          const g = r.result.transaction('kv').objectStore('kv').get('reminders')
          g.onsuccess = () => resolve(g.result)
        }
      }),
  )
  expect(items[0]!.title).toContain('pack bags')
  expect(items[0]!.url).toContain('#/')

  await sw.click()
  await expect(sw).toHaveAttribute('aria-checked', 'false')
  await expect.poll(() => posts.some((p) => p.path === '/push/unsubscribe')).toBe(true)
})

test('notifications refused by the browser: switches stay off and say how to allow them (M10-05)', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('webnota:worker', 'https://worker.test')
    // the person says "Block" in the browser's prompt
    Object.defineProperty(Notification, 'permission', { get: () => 'default', configurable: true })
    Notification.requestPermission = async () => 'denied'
  })
  await openApp(page)
  await page.goto('/#/settings')
  const card = page.locator('[data-notification-settings]')
  const device = card.getByRole('switch', { name: '기기 알림 받기' })
  await device.click()
  await expect(device).toHaveAttribute('aria-checked', 'false')
  await expect(card).toContainText('알림이 차단되어 있어요')
  const push = card.getByRole('switch', { name: /푸시/ })
  await push.click()
  await expect(push).toHaveAttribute('aria-checked', 'false')
  await expect(page.locator('.toast', { hasText: '알림이 차단되어 있어요' })).toBeVisible()
})
