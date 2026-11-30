import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { enableDatabase } from './helpers'

/**
 * Accessibility audit (M11-06): axe (WCAG 2.1 A/AA) on the main screens and open menus and
 * dialogs, in the three themes. Contrast, names, roles — anything serious or critical fails.
 */
async function audit(page: Page, where: string, found: string[]) {
  await page.waitForTimeout(350)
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

for (const theme of ['main', 'light', 'dark'] as const)
  test(`axe finds nothing serious: ${theme} theme`, async ({ page }) => {
    test.setTimeout(120_000)
    await page.addInitScript((t) => localStorage.setItem('webnota:theme', t), theme)
    await enableDatabase(page)
    await page.goto('/')
    await expect(page.locator('.wn-editor')).toBeVisible()
    const found: string[] = []
    await audit(page, 'page', found)
    await page.locator('.topbar').getByRole('button', { name: '더보기' }).click()
    await audit(page, 'page menu', found)
    await page.keyboard.press('Escape')
    await page.locator('.topbar').getByRole('button', { name: '공유' }).click()
    await audit(page, 'share', found)
    await page.keyboard.press('Escape')
    await page.locator('.wn-editor').click()
    await page.keyboard.press('End')
    await page.keyboard.press('Enter')
    await page.keyboard.type('/')
    await audit(page, 'slash menu', found)
    await page.keyboard.press('Escape')
    await page.keyboard.press('Control+K')
    await audit(page, 'search', found)
    await page.keyboard.press('Escape')
    for (const hash of ['#/settings', '#/notifications', '#/trash', '#/favorites']) {
      await page.goto(`/${hash}`)
      await audit(page, hash, found)
    }
    await page.goto('/')
    await page.click('.sidebar [data-new-page] >> nth=0')
    await page.getByRole('menuitem', { name: '표' }).click()
    await expect(page.getByRole('button', { name: '새 행' })).toBeVisible()
    await audit(page, 'database grid', found)
    expect(found).toEqual([])
  })

test('keyboard only: reach a page in the sidebar with Tab, open it with Enter; focus is always visible', async ({
  page,
}) => {
  await page.goto('/')
  await expect(page.locator('.wn-editor')).toBeVisible()
  await page.locator('body').click({ position: { x: 5, y: 5 } })
  let reached = false
  for (let i = 0; i < 40 && !reached; i++) {
    await page.keyboard.press('Tab')
    const f = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null
      if (!el || el === document.body) return null
      const s = getComputedStyle(el)
      const visible = (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) || s.boxShadow !== 'none'
      return { tree: el.classList.contains('tree-link'), text: el.textContent ?? '', visible }
    })
    if (f) expect(f.visible, `focus ring on "${f.text.slice(0, 30)}"`).toBe(true)
    reached = !!f?.tree
  }
  expect(reached).toBe(true)
  await page.keyboard.press('Enter')
  await expect(page.locator('.page-title')).toBeVisible()
})
