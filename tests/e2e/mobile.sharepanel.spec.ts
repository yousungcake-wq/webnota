import { expect, test } from '@playwright/test'
import { openApp } from './helpers'

test('share opens as a sheet on phones (SH-01, M9-09)', async ({ page }) => {
  await openApp(page)
  await page.locator('.topbar').getByRole('button', { name: '공유' }).tap()
  const sheet = page.locator('.sheet', { has: page.locator('[data-share-panel]') })
  await expect(sheet).toBeVisible()
  await expect(sheet).toContainText('나만 볼 수 있는 페이지')
  const box = await sheet.getByRole('button', { name: '설정 열기' }).boundingBox()
  expect(box!.height).toBeGreaterThanOrEqual(44)
})
