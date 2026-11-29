import { expect, test } from '@playwright/test'
import { openApp } from './helpers'

test('typing in a sheet: back puts the keyboard away first, the next back closes it (feedback 3-1)', async ({
  page,
}) => {
  await openApp(page)
  await page.getByRole('button', { name: '더보기' }).first().tap()
  await page.getByRole('menuitem', { name: '이름 바꾸기' }).tap()
  const input = page.locator('.sheet input, [role="dialog"] input').first()
  await expect(input).toBeVisible()
  await input.focus()
  await expect(input).toBeFocused()
  await page.goBack()
  await expect(input).toBeVisible()
  await expect(input).not.toBeFocused()
  await page.goBack()
  await expect(input).toHaveCount(0)
})

test('typing in a sheet: a tap outside puts the keyboard away, a second tap closes it', async ({ page }) => {
  await openApp(page)
  await page.getByRole('button', { name: '더보기' }).first().tap()
  await page.getByRole('menuitem', { name: '이름 바꾸기' }).tap()
  const input = page.locator('.sheet input, [role="dialog"] input').first()
  await input.focus()
  await page.mouse.click(10, 10) // the backdrop above the sheet
  await expect(input).toBeVisible()
  await expect(input).not.toBeFocused()
  await page.mouse.click(10, 10)
  await expect(input).toHaveCount(0)
})
