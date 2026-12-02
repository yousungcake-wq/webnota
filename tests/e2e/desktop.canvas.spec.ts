import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { failOnConsoleErrors, openApp, reload } from './helpers'
import { makeImage } from './media'

async function newCanvas(page: Page) {
  await openApp(page)
  await page.click('.sidebar [data-new-page] >> nth=0')
  await page.getByRole('menuitem', { name: '캔버스' }).click()
  const board = page.locator('[data-canvas]')
  await expect(board).toBeVisible()
  return board
}

test('canvas mode: the body is a note, new notes beside it, edit, move, undo; shown in page mode; Alt+S (CV-01~03, R5-08)', async ({
  page,
}) => {
  const check = failOnConsoleErrors(page)
  const board = await newCanvas(page)
  const body = board.locator('.cv-card.is-body')
  await expect(body).toHaveCount(1)
  const box = (await board.boundingBox())!

  // double-click on the empty board (below the body note) makes a note there
  await page.mouse.dblclick(box.x + 300, box.y + box.height - 60)
  const notes = board.locator('.cv-world .cv-card:not(.is-body)')
  await expect(notes).toHaveCount(1)
  const note = notes.first()
  await note.dblclick()
  const editor = board.locator('.cv-editing .wn-editor')
  await expect(editor).toBeFocused()
  await page.keyboard.type('Side note')
  await page.keyboard.press('Escape')
  await expect(board.locator('.cv-editing')).toHaveCount(0)
  await expect(note).toContainText('Side note')

  // write in the body note too
  await body.dblclick()
  await expect(editor).toBeFocused()
  await page.keyboard.type('Body text')
  await page.keyboard.press('Escape')

  // drag the note up by 40px
  const b1 = (await note.boundingBox())!
  await page.mouse.move(b1.x + 20, b1.y + 10)
  await page.mouse.down()
  await page.mouse.move(b1.x + 20, b1.y - 10, { steps: 4 })
  await page.mouse.move(b1.x + 20, b1.y - 30, { steps: 4 })
  await page.mouse.up()
  await expect.poll(async () => Math.round((await note.boundingBox())!.y - b1.y)).toBe(-40)

  // delete and undo: the note and its blocks are back; the body note can't be deleted
  await note.click()
  await page.keyboard.press('Delete')
  await expect(notes).toHaveCount(0)
  await page.keyboard.press('Control+z')
  await expect(notes).toContainText('Side note')
  await body.click()
  await page.keyboard.press('Delete')
  await expect(body).toHaveCount(1)

  // "show in page": the note follows the body in page mode
  await notes.first().click()
  await board.locator('[data-in-page]').click()
  await expect(board.locator('[data-in-page]')).toHaveAttribute('aria-pressed', 'true')
  await page.locator('[data-mode="page"]').click()
  await expect(page.locator('[data-canvas]')).toHaveCount(0)
  await expect(page.locator('.page-body .wn-editor').first()).toContainText('Body text')
  await expect(page.locator('[data-page-note]')).toContainText('Side note')

  // Alt+S back to the canvas; the mode is remembered
  await page.keyboard.press('Alt+s')
  await expect(board).toBeVisible()
  await reload(page)
  await expect(page.locator('[data-canvas] .cv-card.is-body')).toContainText('Body text')
  check()
})

test('toolbar: tools and keys (V/H/N), note tool places a note, hand pans, select drags a range; image and page cards (CV-04, CV-13, R5-09)', async ({
  page,
}) => {
  const check = failOnConsoleErrors(page)
  const board = await newCanvas(page)
  const box = (await board.boundingBox())!
  const notes = board.locator('.cv-world .cv-card:not(.is-body)')

  // N, then a click: a note there; the tool goes back to select
  await page.mouse.click(box.x + box.width - 40, box.y + box.height - 40) // keys go to the board
  await page.keyboard.press('n')
  await expect(board.locator('[data-tool="note"]')).toHaveAttribute('aria-pressed', 'true')
  await page.mouse.click(box.x + 200, box.y + box.height - 160)
  await expect(notes).toHaveCount(1)
  await expect(board.locator('[data-tool="select"]')).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Escape')
  await board.locator('[data-tool="note"]').click()
  await page.mouse.click(box.x + 600, box.y + box.height - 160)
  await expect(notes).toHaveCount(2)

  // select: a drag on the empty board picks both notes
  await page.mouse.move(box.x + 20, box.y + box.height - 200)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width - 20, box.y + box.height - 70, { steps: 6 })
  await page.mouse.up()
  await expect(board.locator('.cv-card.is-selected')).toHaveCount(2)

  // H: dragging pans the board
  await page.keyboard.press('h')
  const n0 = (await notes.first().boundingBox())!
  await page.mouse.move(box.x + 400, box.y + 100)
  await page.mouse.down()
  await page.mouse.move(box.x + 450, box.y + 140, { steps: 4 })
  await page.mouse.up()
  await expect.poll(async () => Math.round((await notes.first().boundingBox())!.x - n0.x)).toBe(50)
  await page.keyboard.press('v')

  // image and page cards from the toolbar
  const chooser = page.waitForEvent('filechooser')
  await board.locator('[data-add-image]').click()
  await (await chooser).setFiles({ name: 'photo.png', mimeType: 'image/png', buffer: await makeImage(page, 600, 400) })
  await expect(board.locator('.cv-card.is-image img.cv-image')).toHaveAttribute('src', /.+/)
  await board.locator('[data-add-page]').click()
  await page.getByRole('option').first().click()
  await expect(board.locator('.cv-card.is-page')).toHaveCount(1)
  check()
})

test('canvas from a template; found by search; exported as Markdown and HTML (CV-09, R5-05)', async ({ page }) => {
  const check = failOnConsoleErrors(page)
  await openApp(page)
  await page.click('.sidebar [data-new-page] >> nth=0')
  await page.getByRole('menuitem', { name: '템플릿' }).click()
  await page.getByRole('menuitem', { name: '🧠  브레인스토밍' }).click()
  const board = page.locator('[data-canvas]')
  await expect(board.locator('.cv-world .cv-card:not(.is-body)')).toHaveCount(5)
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
  expect((html.match(/class="cv-card/g) ?? []).length).toBe(6) // and the empty body note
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
  await expect(board.locator('.cv-world .cv-card')).toHaveCount(501) // and the body note
  const fitMs = Date.now() - t0
  const far = await pan()
  console.log(
    `canvas 500: pan ${near.toFixed(1)}ms/frame (${drawn} drawn), fit ${fitMs}ms, pan all ${far.toFixed(1)}ms/frame`,
  )
  expect(drawn).toBeLessThan(200) // only what is near the screen
  expect(near).toBeLessThan(50)
  expect(far).toBeLessThan(100)
})
