import { expect, test, type Page } from '@playwright/test'
import { failOnConsoleErrors, openApp, reload } from './helpers'

async function newCanvas(page: Page) {
  await openApp(page)
  await page.getByRole('button', { name: '뒤로' }).click()
  await page.locator('.home .section-head').getByRole('button', { name: '새 페이지' }).click()
  await page.getByRole('menuitem', { name: '캔버스' }).click()
  const board = page.locator('[data-canvas]')
  await expect(board).toBeVisible()
  return board
}

test('phone canvas: tools scroll, tap to make, tap again to edit in a sheet, long press, one-finger pan, pinch (CV-14, R5-14)', async ({
  page,
  context,
}) => {
  const check = failOnConsoleErrors(page)
  const board = await newCanvas(page)
  const vw = page.viewportSize()!.width
  const cdp = await context.newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: { x: number; y: number }[]) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points })
  const box = (await board.boundingBox())!

  // the toolbar stays within the screen (it scrolls sideways); the note tool, then a tap
  const tools = (await board.locator('.cv-tools').boundingBox())!
  expect(tools.x).toBeGreaterThanOrEqual(0)
  expect(tools.x + tools.width).toBeLessThanOrEqual(vw + 1)
  await board.locator('[data-tool="note"]').tap()
  await page.touchscreen.tap(box.x + 120, box.y + box.height - 260)
  const note = board.locator('.cv-world .cv-card.is-note:not(.is-body)')
  await expect(note).toHaveCount(1)
  await expect(note).toHaveClass(/is-selected/)
  const bar = (await board.locator('.cv-selbar').boundingBox())!
  expect(bar.x).toBeGreaterThanOrEqual(0)
  expect(bar.x + bar.width).toBeLessThanOrEqual(vw + 1)

  // tap the selected note again: its blocks open in a bottom sheet
  await note.tap()
  const sheet = page.locator('.sheet')
  await expect(sheet).toContainText('노트 편집')
  await sheet.locator('.ProseMirror').click()
  await page.keyboard.type('장보기')
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur()) // the keyboard away
  await page.goBack() // the phone's back closes the sheet
  await expect(sheet).toHaveCount(0)
  await expect(note).toContainText('장보기')

  // a shape by the toolbar's shape tool and a tap
  await board.locator('[data-tool="shape"]').tap()
  await page.touchscreen.tap(box.x + box.width - 100, box.y + box.height - 260)
  await expect(board.locator('.cv-card.is-shape')).toHaveCount(1)

  // long press on the empty board: the "make" menu
  const spot = { x: box.x + box.width / 2, y: box.y + box.height - 135 }
  await touch('touchStart', [spot])
  await page.waitForTimeout(700)
  await touch('touchEnd', [])
  await expect(sheet).toContainText('만들기')
  await sheet.getByRole('menuitem', { name: '노트' }).tap()
  await expect(note).toHaveCount(2)

  // one finger on the empty board pans
  const before = (await note.first().boundingBox())!
  // a spot of empty board
  const from = await board.evaluate((el) => {
    const r = el.getBoundingClientRect()
    for (let y = r.bottom - 120; y > r.top + 40; y -= 10)
      for (let x = r.left + 20; x < r.right - 20; x += 10) if (document.elementFromPoint(x, y) === el) return { x, y }
    return { x: r.left + 20, y: r.top + 40 }
  })
  await touch('touchStart', [from])
  for (let i = 1; i <= 5; i++) await touch('touchMove', [{ x: from.x - i * 20, y: from.y - i * 10 }])
  await touch('touchEnd', [])
  await expect.poll(async () => Math.round((await note.first().boundingBox())!.x - before.x)).toBe(-100)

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
  await expect(board.locator('.cv-world .cv-card:not(.is-body)')).toHaveCount(3)
  check()
})
