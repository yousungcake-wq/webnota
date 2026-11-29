import { expect, test, type Page } from '@playwright/test'
import {
  failOnConsoleErrors,
  gridCell,
  newPageFromSidebar,
  openApp,
  openQaDatabase,
  reload,
  waitForNewPage,
} from './helpers'

const indexed = (page: Page) =>
  page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.endsWith('reminders'))
    return key ? (Object.values(JSON.parse(localStorage.getItem(key)!)) as unknown[][]).flat().length : 0
  })

test('a date mention gets a reminder: picker, bell, kept after reload, indexed (M10-00)', async ({ page }) => {
  const check = failOnConsoleErrors(page)
  await openApp(page)
  await newPageFromSidebar(page)
  await waitForNewPage(page)
  const ed = page.locator('.wn-editor')
  await ed.click()
  await page.keyboard.type('pay rent @내일')
  await page.keyboard.press('Enter')
  const date = ed.locator('.mention[data-kind="date"]')
  await expect(date).toHaveText('내일')
  await date.click()
  await page.getByRole('combobox', { name: '알림' }).selectOption('dayBefore9')
  await expect(date.locator('[data-reminder-bell]')).toBeVisible()
  // the block gets an id, so the alert can open right there
  await expect(ed.locator('p[data-block-id]')).toHaveCount(1)
  await page.keyboard.press('Escape')
  await expect.poll(() => indexed(page), { timeout: 10000 }).toBe(1)
  await page.waitForTimeout(300)
  await reload(page)
  await expect(page.locator('.wn-editor .mention[data-kind="date"] [data-reminder-bell]')).toBeVisible()
  // custom time
  await page.locator('.wn-editor .mention[data-kind="date"]').click()
  await page.getByRole('combobox', { name: '알림' }).selectOption('custom')
  await page.getByLabel('알림 시각').fill('18:30')
  await page.keyboard.press('Escape')
  // turned off: gone from the index
  await page.locator('.wn-editor .mention[data-kind="date"]').click()
  await page.getByRole('combobox', { name: '알림' }).selectOption('none')
  await expect(page.locator('.wn-editor [data-reminder-bell]')).toHaveCount(0)
  await expect.poll(() => indexed(page), { timeout: 10000 }).toBe(0)
  check()
})

test('a database date cell gets a reminder that moves with its date (M10-00)', async ({ page }) => {
  await openQaDatabase(page)
  const due = await gridCell(page, 0, 'Due')
  await due.click()
  await page.keyboard.press('Enter')
  const dp = page.getByRole('dialog', { name: 'Due' })
  await dp.locator('.db-cal-day:not(.is-other)', { hasText: /^15$/ }).click()
  await dp.getByRole('combobox', { name: '알림' }).selectOption('day9')
  await expect(dp.getByRole('combobox', { name: '알림' })).toHaveValue('day9')
  await dp.locator('.db-cal-day:not(.is-other)', { hasText: /^20$/ }).click()
  await expect(dp.getByRole('combobox', { name: '알림' })).toHaveValue('day9') // moved along
  await page.keyboard.press('Escape')
  await expect.poll(() => indexed(page), { timeout: 10000 }).toBeGreaterThanOrEqual(1)
})
