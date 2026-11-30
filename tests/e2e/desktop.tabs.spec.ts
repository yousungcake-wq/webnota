import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { failOnConsoleErrors, newPageFromSidebar, openApp, reload, waitForNewPage } from './helpers'

test('page tabs: Ctrl+click and middle click open tabs, switching, closing, kept after reload (WS-08, M11-09)', async ({
  page,
}) => {
  const check = failOnConsoleErrors(page)
  await openApp(page)
  await newPageFromSidebar(page)
  await waitForNewPage(page)
  await page.fill('.page-title', 'Alpha')
  await newPageFromSidebar(page)
  await waitForNewPage(page)
  await page.fill('.page-title', 'Beta')
  const tabs = page.locator('.page-tabs')
  await expect(tabs).toHaveCount(0) // one page open: no strip

  // a normal click replaces the page in the tab; Ctrl+click opens a new one
  await page
    .locator('.sidebar .tree-row', { hasText: 'Alpha' })
    .locator('.tree-link')
    .click({ modifiers: ['Control'] })
  await expect(page.locator('.page-title')).toHaveValue('Alpha')
  await expect(tabs.locator('.page-tab')).toHaveCount(2)
  await expect(tabs.locator('.page-tab.is-active')).toContainText('Alpha')
  // middle click
  await page
    .locator('.sidebar .tree-row', { hasText: '시작하기' })
    .first()
    .locator('.tree-link')
    .click({ button: 'middle' })
  await expect(tabs.locator('.page-tab')).toHaveCount(3)
  await expect(page.locator('.page-title')).toHaveValue(/시작하기/)

  // switch by clicking a tab
  await tabs.locator('.page-tab', { hasText: 'Beta' }).locator('.page-tab-link').click()
  await expect(page.locator('.page-title')).toHaveValue('Beta')
  await expect(tabs.locator('.page-tab.is-active')).toContainText('Beta')

  // accessible (M11-06 rules)
  const r = await new AxeBuilder({ page }).include('.page-tabs').analyze()
  expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([])

  await reload(page)
  await expect(page.locator('.page-tabs .page-tab')).toHaveCount(3)

  // close the shown one: its neighbour shows
  await page.locator('.page-tabs .page-tab', { hasText: 'Beta' }).locator('[data-close-tab]').click()
  await expect(page.locator('.page-tabs .page-tab')).toHaveCount(2)
  await expect(page.locator('.page-title')).toHaveValue('Alpha')
  check()
})
