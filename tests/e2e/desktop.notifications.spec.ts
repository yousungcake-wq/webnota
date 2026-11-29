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
