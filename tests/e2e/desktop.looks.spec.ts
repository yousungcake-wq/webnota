import { expect, test } from '@playwright/test'
import { failOnConsoleErrors, newPageFromSidebar, openApp, reload, waitForNewPage } from './helpers'

test('display: accent colour, text size and body font apply to every page and stay (ST-05, M11-01)', async ({
  page,
}) => {
  const check = failOnConsoleErrors(page)
  await openApp(page)
  await page.goto('/#/settings')
  const card = page.locator('[data-looks]')
  await card.getByRole('radio', { name: '초록' }).click()
  await expect(card.getByRole('radio', { name: '초록' })).toHaveAttribute('aria-checked', 'true')
  await card.getByRole('radio', { name: '120%' }).click()
  await card.getByRole('radio', { name: '세리프' }).click()
  const accent = () =>
    page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim())
  // the main theme: the picked green replaces the terracotta
  expect(await accent()).not.toBe('#b4532a')
  await expect(page.locator('[data-looks-preview]')).toHaveCSS('font-size', '19.2px')

  await newPageFromSidebar(page)
  await waitForNewPage(page)
  await page.locator('.wn-editor').click()
  await page.keyboard.type('hello')
  const ed = page.locator('.wn-editor')
  await expect(ed).toHaveCSS('font-size', '19.2px')
  expect(await ed.evaluate((el) => getComputedStyle(el).fontFamily)).toMatch(/Serif/)
  await expect(page.locator('.page-title')).toHaveCSS('font-size', '43.2px')

  await reload(page)
  await expect(page.locator('.wn-editor')).toHaveCSS('font-size', '19.2px')
  // back to the theme's own accent
  await page.goto('/#/settings')
  await page.locator('[data-looks]').getByRole('radio', { name: '테마 기본' }).click()
  expect(await accent()).toBe('#b4532a')
  check()
})

test('date and time: a numeric date format shows on date chips; the choice stays (ST-05, M11-02)', async ({ page }) => {
  const check = failOnConsoleErrors(page)
  await openApp(page)
  await page.goto('/#/settings')
  const card = page.locator('[data-looks]')
  await card.getByLabel('날짜 형식').selectOption('iso')
  await card.getByRole('radio', { name: /12시간/ }).click()
  await card.getByRole('radio', { name: '월요일' }).click()
  await newPageFromSidebar(page)
  await waitForNewPage(page)
  await page.locator('.wn-editor').click()
  await page.keyboard.type('party @2027-03-14')
  await page.keyboard.press('Enter')
  await expect(page.locator('.wn-editor .mention[data-kind="date"]')).toHaveText('2027-03-14')
  await reload(page)
  await expect(page.locator('.wn-editor .mention[data-kind="date"]')).toHaveText('2027-03-14')
  await page.goto('/#/settings')
  await expect(page.locator('[data-looks]').getByRole('radio', { name: '월요일' })).toHaveAttribute(
    'aria-checked',
    'true',
  )
  check()
})
