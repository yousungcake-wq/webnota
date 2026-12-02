import { expect, test, type Page } from '@playwright/test'
import { failOnConsoleErrors, openApp, reload } from './helpers'

async function newCanvas(page: Page) {
  await page.addInitScript(() => localStorage.setItem('webnota:flags', JSON.stringify({ canvas: true })))
  await openApp(page)
  await page.getByRole('button', { name: '뒤로' }).click()
  await page.locator('.home .section-head').getByRole('button', { name: '새 페이지' }).click()
  await page.getByRole('menuitem', { name: '캔버스' }).click()
  const board = page.locator('[data-canvas]')
  await expect(board).toBeVisible()
  return board
}

test('phone canvas: tap to select, tap again to edit in a sheet, long press to make, drag to pan, pinch to zoom (CV-08, R5-04)', async ({
  page,
  context,
}) => {
  const check = failOnConsoleErrors(page)
  const board = await newCanvas(page)
  const vw = page.viewportSize()!.width
  const cdp = await context.newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: { x: number; y: number }[]) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points })

  // the toolbar is icons only and fits; a sticky note from it
  const tools = board.locator('.cv-tools')
  expect((await tools.boundingBox())!.width).toBeLessThan(vw)
  await board.locator('[data-add-note]').tap()
  const note = board.locator('.cv-world .cv-card.is-note')
  await expect(note).toHaveCount(1)
  await expect(note).toHaveClass(/is-selected/)
  // the selection's tools stay on screen
  const bar = (await board.locator('.cv-selbar').boundingBox())!
  expect(bar.x).toBeGreaterThanOrEqual(0)
  expect(bar.x + bar.width).toBeLessThanOrEqual(vw + 1)

  // tap the selected card again: its blocks open in a bottom sheet
  await note.tap()
  const sheet = page.locator('.sheet')
  await expect(sheet).toContainText('카드 편집')
  const editor = sheet.locator('.ProseMirror')
  await editor.click()
  await page.keyboard.type('장보기')
  await page.goBack() // the phone's back puts the keyboard away first…
  await expect(editor).not.toBeFocused()
  await page.goBack() // …then closes the sheet
  await expect(sheet).toHaveCount(0)
  await expect(note).toContainText('장보기')

  // long press on the empty board: the "make" menu, the card goes there
  const box = (await board.boundingBox())!
  const spot = { x: box.x + 80, y: box.y + box.height - 220 }
  await touch('touchStart', [spot])
  await page.waitForTimeout(700)
  await touch('touchEnd', [])
  await expect(sheet).toContainText('만들기')
  await sheet.getByRole('menuitem', { name: '카드 추가' }).tap()
  const text = board.locator('.cv-world .cv-card.is-text')
  await expect(text).toHaveCount(1)
  const tb = (await text.boundingBox())!
  expect(Math.abs(tb.y + 30 - spot.y)).toBeLessThan(40) // near the finger

  // one finger on the empty board pans
  const before = (await note.boundingBox())!
  const from = { x: box.x + box.width - 40, y: box.y + 140 }
  await touch('touchStart', [from])
  for (let i = 1; i <= 5; i++) await touch('touchMove', [{ x: from.x - i * 20, y: from.y + i * 20 }])
  await touch('touchEnd', [])
  await expect.poll(async () => Math.round((await note.boundingBox())!.x - before.x)).toBe(-100)
  await expect(sheet).toHaveCount(0) // a drag is not a long press

  // two fingers pinch to zoom
  const c = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  await touch('touchStart', [
    { x: c.x - 40, y: c.y },
    { x: c.x + 40, y: c.y },
  ])
  for (let i = 1; i <= 5; i++)
    await touch('touchMove', [
      { x: c.x - 40 - i * 8, y: c.y },
      { x: c.x + 40 + i * 8, y: c.y },
    ])
  await touch('touchEnd', [])
  await expect(board.locator('.cv-zoom-pct')).toHaveText('200%')

  await reload(page)
  await expect(board.locator('.cv-world .cv-card')).toHaveCount(2)
  await expect(board.locator('.cv-zoom-pct')).toHaveText('200%') // this device's view is kept
  check()
})
