import { expect, test } from '@playwright/test'
import { openApp } from './helpers'

test('phone: the 알림 tab carries the unread count', async ({ page }) => {
  await openApp(page) // the first visit opens the welcome page
  await page.goto('/#/notifications')
  await expect(page.locator('.tabbar')).toBeVisible()
  // a due reminder in the index's saved copy (its key depends on the workspace slot)
  await expect
    .poll(() => page.evaluate(() => Object.keys(localStorage).some((k) => k.endsWith(':reminders'))))
    .toBe(true)
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.endsWith(':reminders'))!
    localStorage.setItem(
      key,
      JSON.stringify({
        'doc/x': [{ key: 'k1', at: Date.now() - 1000, viewId: 'x', blockId: null, rowId: null, text: 'due' }],
      }),
    )
    localStorage.setItem(key + '-scanned', '1')
  })
  await page.reload()
  const tab = page.locator('.tabbar .tab', { hasText: '알림' })
  await expect(tab.locator('[data-notif-badge]')).toHaveText('1')
  const box = (await tab.boundingBox())!
  expect(box.height).toBeGreaterThanOrEqual(44)
})
