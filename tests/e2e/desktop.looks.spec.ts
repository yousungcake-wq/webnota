import { readFileSync } from 'node:fs'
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

test('shortcuts: search, reassign (the old one stops), a taken one is refused, back to default (ST-07, M11-03)', async ({
  page,
}) => {
  const check = failOnConsoleErrors(page)
  await openApp(page)
  await page.goto('/#/settings')
  const card = page.locator('[data-shortcuts]')
  await card.getByLabel('단축키 검색').fill('도움말')
  await expect(card.locator('[data-shortcut]')).toHaveCount(1)
  const help = card.locator('[data-shortcut="help"]')
  await expect(help.locator('kbd')).toHaveText('Ctrl+/')
  await help.getByRole('button', { name: '바꾸기' }).click()
  await expect(help.locator('kbd')).toHaveText('새 단축키를 누르세요')
  // taken by search
  await page.keyboard.press('Control+K')
  await expect(page.locator('.toast', { hasText: '이미 "검색 / 명령"에 쓰여요' })).toBeVisible()
  await page.keyboard.press('Control+Shift+H')
  await expect(help.locator('kbd')).toHaveText('Ctrl+Shift+H')
  await card.getByLabel('단축키 검색').fill('')
  await page.locator('body').click()
  await page.keyboard.press('Control+Shift+H')
  await expect(page.getByRole('dialog', { name: '단축키' })).toBeVisible()
  await expect(page.getByRole('dialog', { name: '단축키' })).toContainText('Ctrl+Shift+H')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Control+/')
  await expect(page.getByRole('dialog', { name: '단축키' })).toHaveCount(0)
  await help.getByRole('button', { name: /기본값으로/ }).click()
  await expect(help.locator('kbd')).toHaveText('Ctrl+/')
  check()
})

test('about: version and build, the change log, open-source licenses, a link to report a problem (ST-11, M11-04)', async ({
  page,
}) => {
  const check = failOnConsoleErrors(page)
  await openApp(page)
  await page.goto('/#/settings')
  const card = page.locator('[data-about]')
  await expect(card).toContainText('0.11.0')
  await expect(card.locator('[data-build]')).toContainText('빌드')
  await card.getByRole('button', { name: '변경 내역' }).click()
  await expect(page.locator('[data-changelog]')).toContainText('버전 기록 보관 기간')
  await page.keyboard.press('Escape')
  await card.getByRole('button', { name: '오픈소스 라이선스' }).click()
  const licenses = page.locator('[data-licenses]')
  await expect(licenses).toContainText('yjs')
  await expect(licenses).toContainText('MIT')
  await page.keyboard.press('Escape')
  await expect(card.getByRole('link', { name: '문제 신고하기' })).toHaveAttribute('href', /issues\/new/)
  check()
})

test('custom theme: save the colors as a file, load one (bad values skipped), turn it off (ST-06, M11-08)', async ({
  page,
}) => {
  const check = failOnConsoleErrors(page)
  await openApp(page)
  await page.goto('/#/settings')
  const box = page.locator('[data-theme-file]')
  const download = page.waitForEvent('download')
  await box.getByRole('button', { name: '지금 색을 파일로 저장' }).click()
  const file = await (await download).path()
  const saved = JSON.parse(readFileSync(file, 'utf8')) as { colors: Record<string, string> }
  expect(saved.colors['--bg']).toBeTruthy()
  const bg = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor)
  const before = await bg()
  await box.locator('input[type=file]').setInputFiles({
    name: 'mine.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({ name: 'Mint', colors: { '--bg': '#e8fff4', '--accent': 'url(x)', '--evil': 'red' } }),
    ),
  })
  await expect(page.locator('.toast', { hasText: '색 1개' })).toBeVisible()
  expect(await bg()).toBe('rgb(232, 255, 244)')
  await page.reload()
  expect(await bg()).toBe('rgb(232, 255, 244)')
  await page.locator('[data-theme-file]').getByRole('button', { name: '사용자 지정 테마 끄기' }).click()
  expect(await bg()).toBe(before)
  check()
})
