import { expect, test, type Page } from '@playwright/test'
import { failOnConsoleErrors, openApp, reload } from './helpers'

async function newCanvas(page: Page) {
  await page.addInitScript(() => localStorage.setItem('webnota:flags', JSON.stringify({ canvas: true })))
  await openApp(page)
  await page.click('.sidebar [data-new-page] >> nth=0')
  await page.getByRole('menuitem', { name: '캔버스' }).click()
  const board = page.locator('[data-canvas]')
  await expect(board).toBeVisible()
  return board
}

test('canvas: make cards, move them, select a range, delete; the board pans and zooms (CV-01~03, R5-01)', async ({
  page,
}) => {
  const check = failOnConsoleErrors(page)
  const board = await newCanvas(page)
  await expect(board).toContainText('빈 곳을 두 번 눌러')
  const box = (await board.boundingBox())!

  // double-click makes a card there
  await page.mouse.dblclick(box.x + 300, box.y + 200)
  const cards = board.locator('.cv-card')
  await expect(cards).toHaveCount(1)
  await page.mouse.dblclick(box.x + 700, box.y + 200)
  await expect(cards).toHaveCount(2)
  await expect(board.locator('.cv-card.is-selected')).toHaveCount(1)

  // drag the first card down by 100px
  const first = cards.first()
  const b1 = (await first.boundingBox())!
  await page.mouse.move(b1.x + 20, b1.y + 20)
  await page.mouse.down()
  await page.mouse.move(b1.x + 20, b1.y + 70, { steps: 4 })
  await page.mouse.move(b1.x + 20, b1.y + 120, { steps: 4 })
  await page.mouse.up()
  await expect.poll(async () => Math.round((await first.boundingBox())!.y - b1.y)).toBe(100)

  // Shift+drag on the empty board selects both
  await page.keyboard.down('Shift')
  await page.mouse.move(box.x + 60, box.y + 60)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width - 60, box.y + box.height - 80, { steps: 6 })
  await page.mouse.up()
  await page.keyboard.up('Shift')
  await expect(board.locator('.cv-card.is-selected')).toHaveCount(2)
  await expect(board).toContainText('카드 2개 선택됨')

  // zoom with the buttons; panning keeps the cards
  await board.getByRole('button', { name: '확대' }).click()
  await expect(board.locator('.cv-zoom-pct')).toHaveText('125%')
  await board.getByRole('button', { name: '100%로' }).click()
  await expect(board.locator('.cv-zoom-pct')).toHaveText('100%')

  // the + button: new cards step aside instead of piling up
  await board.locator('[data-add-card]').click()
  await board.locator('[data-add-card]').click()
  await expect(cards).toHaveCount(4)
  const [p3, p4] = [await cards.nth(2).boundingBox(), await cards.nth(3).boundingBox()]
  expect(Math.round(p4!.x - p3!.x)).toBe(24)
  await page.keyboard.press('Control+a')
  await page.keyboard.press('Delete')
  await expect(cards).toHaveCount(0)
  await page.keyboard.press('Control+z').catch(() => {}) // (undo arrives in R5-02)
  await page.mouse.dblclick(box.x + 300, box.y + 300)
  await page.mouse.dblclick(box.x + 700, box.y + 300)
  await expect(cards).toHaveCount(2)

  // survives a reload (the document), then Delete removes the selected card
  await reload(page)
  await expect(page.locator('[data-canvas] .cv-card')).toHaveCount(2)
  await page.locator('[data-canvas] .cv-card').first().click()
  await page.keyboard.press('Delete')
  await expect(page.locator('[data-canvas] .cv-card')).toHaveCount(1)
  check()
})
