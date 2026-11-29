import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  // automated runs skip the start screen unless asked (features/start/started.ts)
  await page.addInitScript(() => localStorage.setItem('webnota:test-start', '1'))
})

test('first run: start screen → use offline → straight in from then on (M9.2-04)', async ({ page }) => {
  await page.goto('/')
  const start = page.locator('[data-start]')
  await expect(start).toContainText('tarte.eat')
  await expect(start.getByRole('button', { name: /계정으로 시작하기/ })).toBeVisible()
  await start.getByRole('button', { name: /오프라인으로 이용/ }).click()
  await expect(page.locator('.wn-editor')).toBeVisible()
  await page.reload()
  await expect(page.locator('.wn-editor')).toBeVisible()
  await expect(page.locator('[data-start]')).toHaveCount(0)
})

test('start with an account (no sign-in service configured here): settings to connect', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: /계정으로 시작하기/ }).click()
  await expect(page).toHaveURL(/#\/settings$/)
  await expect(page.getByRole('heading', { name: '계정', exact: true })).toBeVisible()
})

test('the landing page links: #/start/offline goes straight in', async ({ page }) => {
  await page.goto('/#/start/offline')
  await expect(page.locator('.wn-editor')).toBeVisible()
  await expect(page.locator('[data-start]')).toHaveCount(0)
})

test('the start screen on a phone: both choices are big enough to tap', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  const page = await ctx.newPage()
  await page.addInitScript(() => localStorage.setItem('webnota:test-start', '1'))
  await page.goto('/')
  for (const name of [/계정으로 시작하기/, /오프라인으로 이용/]) {
    const box = (await page.getByRole('button', { name }).boundingBox())!
    expect(box.height).toBeGreaterThanOrEqual(44)
    expect(box.width).toBeLessThanOrEqual(390 - 32 + 1)
  }
  await ctx.close()
})

test('no "GitHub" or "WebNota" on the screens people see (M9.2-01)', async ({ page }) => {
  await page.goto('/')
  const visible = () => page.evaluate(() => document.body.innerText)
  expect(await visible()).not.toMatch(/GitHub|WebNota/)
  await page.getByRole('button', { name: /오프라인으로 이용/ }).click()
  await expect(page.locator('.wn-editor')).toBeVisible()
  expect(await visible()).not.toMatch(/GitHub|WebNota/)
  await page.goto('/#/settings')
  await expect(page.getByRole('heading', { name: '계정', exact: true })).toBeVisible()
  // the advanced token steps (open here only because no sign-in service is configured in tests)
  const outsideTokenSteps = await page.evaluate(() => {
    const copy = document.body.cloneNode(true) as HTMLElement
    copy.querySelectorAll('details.pat').forEach((d) => d.remove())
    return copy.innerText ?? copy.textContent
  })
  expect(outsideTokenSteps).not.toMatch(/GitHub|WebNota/)
  await page.goto('/')
  await page.locator('[data-share-button]').click()
  await expect(page.locator('[data-share-panel]')).toBeVisible()
  expect(await visible()).not.toMatch(/GitHub|WebNota/)
})

test('the old address tells people the app moved, and how to bring notes along (M9.2-06)', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('webnota:test-legacy', '1')
    localStorage.setItem('webnota:started', 'existing')
  })
  await page.goto('/')
  const moved = page.locator('[data-moved]')
  await expect(moved).toContainText('n.tarte.eat')
  await expect(moved).toContainText('모두 내보내기')
  await expect(moved.getByRole('link', { name: /새 주소로 가기/ })).toHaveAttribute('href', 'https://n.tarte.eat/')
  // the layout is not pushed down
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(800)
  await moved.getByRole('button', { name: '닫기' }).click()
  await expect(moved).toHaveCount(0)
})
