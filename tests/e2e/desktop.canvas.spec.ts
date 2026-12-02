import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { failOnConsoleErrors, newPageFromSidebar, openApp, reload, waitForNewPage } from './helpers'
import { makeImage } from './media'

async function newCanvas(page: Page) {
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

test('card editor: double-click to write blocks, Esc to leave; undo brings a deleted card back whole (CV-04, CV-05, R5-02)', async ({
  page,
}) => {
  const check = failOnConsoleErrors(page)
  const board = await newCanvas(page)
  const box = (await board.boundingBox())!
  await page.mouse.dblclick(box.x + 300, box.y + 200)
  const card = board.locator('.cv-card').first()
  await card.dblclick()
  const editor = board.locator('.cv-editing .wn-editor')
  await expect(editor).toBeFocused()
  await page.keyboard.type('Plan the trip')
  await page.keyboard.press('Enter')
  await page.keyboard.type('[] book tickets')
  await expect(editor.locator('li[data-type="taskItem"], li[data-checked]')).toHaveCount(1)
  await page.keyboard.press('Escape')
  await expect(board.locator('.cv-editing')).toHaveCount(0)
  // drawn from the blocks, not the editor
  await expect(card).toContainText('Plan the trip')
  await expect(card.locator('li[data-checked]')).toHaveCount(1)

  // Enter edits the selected card again; a click on the board ends it
  await page.keyboard.press('Enter')
  await expect(board.locator('.cv-editing .wn-editor')).toBeFocused()
  await page.keyboard.press('End')
  await page.keyboard.type(' today')
  await page.mouse.click(box.x + 800, box.y + 500)
  await expect(board.locator('.cv-editing')).toHaveCount(0)
  await expect(card).toContainText('book tickets today')

  // delete, then undo: the card and its blocks are back
  await card.click()
  await page.keyboard.press('Delete')
  await expect(board.locator('.cv-card')).toHaveCount(0)
  await page.keyboard.press('Control+z')
  await expect(board.locator('.cv-card')).toHaveCount(1)
  await expect(board.locator('.cv-card')).toContainText('Plan the trip')
  await page.keyboard.press('Control+Shift+z')
  await expect(board.locator('.cv-card')).toHaveCount(0)
  await page.keyboard.press('Control+z')

  await reload(page)
  await expect(page.locator('[data-canvas] .cv-card')).toContainText('book tickets today')
  check()
})

test('canvas: sticky notes and colors, arrows with labels, image and page cards (CV-06, CV-07, R5-03)', async ({
  page,
}) => {
  const check = failOnConsoleErrors(page)
  await openApp(page)
  // a page to put on the canvas
  await newPageFromSidebar(page)
  await waitForNewPage(page)
  await page.fill('.page-title', '회의록')
  await page.click('.sidebar [data-new-page] >> nth=0')
  await page.getByRole('menuitem', { name: '캔버스' }).click()
  const board = page.locator('[data-canvas]')
  await expect(board).toBeVisible()
  const box = (await board.boundingBox())!

  // a sticky note, recolored
  await board.locator('[data-add-note]').click()
  const note = board.locator('.cv-card.is-note')
  await expect(note).toHaveCount(1)
  await board.locator('[data-note-color="pink"]').click()
  await expect(note).toHaveAttribute('data-color', 'pink')

  // a text card below-left, then an arrow from the note to it
  await page.mouse.dblclick(box.x + 200, box.y + box.height - 160)
  const text = board.locator('.cv-card.is-text')
  await expect(text).toHaveCount(1)
  const nb = (await note.boundingBox())!
  await page.mouse.click(nb.x + 20, nb.y + 20)
  const dot = board.locator('.cv-connect')
  const db = (await dot.boundingBox())!
  const tb = (await text.boundingBox())!
  await page.mouse.move(db.x + db.width / 2, db.y + db.height / 2)
  await page.mouse.down()
  await page.mouse.move(tb.x + 40, tb.y + 20, { steps: 8 })
  await expect(board.locator('.cv-edge.is-drawing')).toHaveCount(1)
  await page.mouse.up()
  const edge = board.locator('.cv-edge:not(.is-drawing)')
  await expect(edge).toHaveCount(1)

  // name it (double-click the arrow), select it, delete, undo
  const hb = (await board.locator('.cv-edge-hit').boundingBox())!
  await page.mouse.dblclick(hb.x + hb.width / 2, hb.y + hb.height / 2)
  await page.keyboard.type('다음 단계')
  await page.keyboard.press('Enter')
  const label = board.locator('.cv-edge-label')
  await expect(label).toHaveText('다음 단계')
  await label.click()
  await expect(label).toHaveClass(/is-selected/)
  await page.keyboard.press('Delete')
  await expect(edge).toHaveCount(0)
  await page.keyboard.press('Control+z')
  await expect(edge).toHaveCount(1)
  await expect(label).toHaveText('다음 단계')

  // an image card from the toolbar
  const chooser = page.waitForEvent('filechooser')
  await board.locator('[data-add-image]').click()
  await (await chooser).setFiles({ name: 'photo.png', mimeType: 'image/png', buffer: await makeImage(page, 600, 400) })
  await expect(board.locator('.cv-card.is-image img.cv-image')).toHaveAttribute('src', /.+/)

  // a page card: shows the page, double-click opens it
  await board.locator('[data-add-page]').click()
  await page.getByRole('option', { name: '회의록' }).click()
  const pageCard = board.locator('.cv-card.is-page')
  await expect(pageCard).toContainText('회의록')

  // everything is still there after a reload
  await reload(page)
  await expect(board.locator('.cv-card')).toHaveCount(4)
  await expect(board.locator('.cv-card.is-note')).toHaveAttribute('data-color', 'pink')
  await expect(board.locator('.cv-edge-label')).toHaveText('다음 단계')
  await expect(board.locator('.cv-card.is-image img.cv-image')).toHaveAttribute('src', /.+/)

  await board.locator('.cv-card.is-page').dblclick()
  await expect(page.locator('.page-title')).toHaveValue('회의록')
  check()
})

test('canvas from a template; found by search; exported as Markdown and HTML (CV-09, R5-05)', async ({ page }) => {
  const check = failOnConsoleErrors(page)
  await openApp(page)
  await page.click('.sidebar [data-new-page] >> nth=0')
  await page.getByRole('menuitem', { name: '템플릿' }).click()
  await page.getByRole('menuitem', { name: '🧠  브레인스토밍' }).click()
  const board = page.locator('[data-canvas]')
  await expect(board.locator('.cv-world .cv-card')).toHaveCount(5)
  await expect(board.locator('.cv-edge:not(.is-drawing)')).toHaveCount(4)
  await expect(board.locator('.cv-edge-label')).toHaveText('골라서')

  const exportAs = async (kind: string) => {
    await page.locator('.topbar').getByRole('button', { name: '더보기' }).click()
    await page.getByRole('menuitem', { name: '내보내기' }).click()
    const dl = page.waitForEvent('download')
    await page.getByRole('menuitem', { name: kind, exact: true }).click()
    return readFileSync((await (await dl).path())!, 'utf8')
  }
  const md = await exportAs('Markdown')
  expect(md.indexOf('주제')).toBeLessThan(md.indexOf('아이디어 1'))
  expect(md).toContain('---')
  const html = await exportAs('HTML 파일')
  expect(html).toContain('class="cv-board"')
  expect((html.match(/class="cv-card/g) ?? []).length).toBe(5)
  expect(html).toContain('골라서')

  await page.waitForTimeout(2500) // live re-index is debounced 2 s
  await page.goto('/#/search')
  await page.getByPlaceholder('페이지 제목 검색').fill('아이디어')
  await expect(page.locator('.list-item', { hasText: '브레인스토밍' })).toBeVisible()
  check()
})

test('500 cards and 300 arrows: panning keeps up, "fit" draws them all (spec/13 §4, R5-06)', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('webnota:debug', 'seed-canvas'))
  await openApp(page)
  await page.locator('.sidebar .tree-row', { hasText: 'QA canvas 500' }).click()
  const board = page.locator('[data-canvas]')
  await expect(board.locator('.cv-world .cv-card').first()).toBeVisible()
  // average frame while panning with the wheel, one step per frame
  const pan = () =>
    board.evaluate(async (el) => {
      const frame = () => new Promise<number>((r) => requestAnimationFrame(r))
      const t0 = await frame()
      for (let i = 0; i < 60; i++) {
        el.dispatchEvent(new WheelEvent('wheel', { deltaX: 12, deltaY: 8, bubbles: true, cancelable: true }))
        await frame()
      }
      return ((await frame()) - t0) / 61
    })
  const near = await pan()
  const drawn = await board.locator('.cv-world .cv-card').count()
  const t0 = Date.now()
  await board.getByRole('button', { name: '전체 보기' }).click()
  await expect(board.locator('.cv-world .cv-card')).toHaveCount(500)
  const fitMs = Date.now() - t0
  const far = await pan()
  console.log(
    `canvas 500: pan ${near.toFixed(1)}ms/frame (${drawn} drawn), fit ${fitMs}ms, pan all ${far.toFixed(1)}ms/frame`,
  )
  expect(drawn).toBeLessThan(200) // only what is near the screen
  expect(near).toBeLessThan(50)
  expect(far).toBeLessThan(100)
})
