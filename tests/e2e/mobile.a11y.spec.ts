import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

/** Accessibility audit on the phone (M11-06): axe on the home tabs, a page, its sheet, settings. */
async function audit(page: Page, where: string, found: string[]) {
  await page.waitForTimeout(400)
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  for (const v of r.violations)
    if (v.impact === 'serious' || v.impact === 'critical')
      found.push(
        `${where} ${v.id}: ${v.nodes
          .map((n) => n.target.join(' '))
          .slice(0, 3)
          .join(' | ')}`,
      )
}

test('axe finds nothing serious on the phone', async ({ page }) => {
  test.setTimeout(90_000)
  await page.goto('/')
  await expect(page.locator('.wn-editor')).toBeVisible()
  const found: string[] = []
  await audit(page, 'page', found)
  await page.getByRole('button', { name: '더보기' }).first().click()
  await audit(page, 'page sheet', found)
  await page.keyboard.press('Escape')
  await page.getByLabel('뒤로').first().click()
  await expect(page.locator('.tab')).toHaveCount(5)
  await audit(page, 'home', found)
  for (const tab of ['검색', '알림', '설정']) {
    await page.locator('.tab', { hasText: tab }).click()
    await audit(page, tab, found)
  }
  expect(found).toEqual([])
})
