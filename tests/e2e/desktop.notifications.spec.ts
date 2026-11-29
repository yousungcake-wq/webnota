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
