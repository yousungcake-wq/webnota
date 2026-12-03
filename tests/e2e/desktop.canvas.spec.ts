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

  // the note tool, then a click on the empty board (below the body note): a note there
  await board.locator('[data-tool="note"]').click()
  await page.mouse.click(box.x + 300, box.y + box.height - 90)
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

test('shapes with text, text boxes, pen and highlighter, eraser (CV-05~07, R5-10)', async ({ page }) => {
  const check = failOnConsoleErrors(page)
  const board = await newCanvas(page)
  const box = (await board.boundingBox())!
  const yLow = box.y + box.height - 150
  await page.mouse.click(box.x + box.width - 40, box.y + box.height - 40)

  // S, an ellipse, dragged to 200 × 100 (at 100%)
  await page.keyboard.press('s')
  await board.locator('[data-shape-kind="ellipse"]').click()
  await page.mouse.move(box.x + 100, yLow)
  await page.mouse.down()
  await page.mouse.move(box.x + 200, yLow + 50, { steps: 3 })
  await page.mouse.move(box.x + 300, yLow + 100, { steps: 3 })
  await page.mouse.up()
  const shape = board.locator('.cv-card.is-shape')
  await expect(shape).toHaveCount(1)
  expect(Math.round((await shape.boundingBox())!.width)).toBe(200)
  await expect(shape.locator('path')).toHaveAttribute('d', /a/)
  // double-click: write in it
  await shape.dblclick()
  await page.keyboard.type('Idea')
  await page.keyboard.press('Escape')
  await expect(shape.locator('.cv-shape-text')).toHaveText('Idea')
  // its color
  await board.locator('[data-paint="green"]').click()
  await expect(shape.locator('path')).toHaveAttribute('fill', 'var(--c-green-bg)')

  // a double-click on the empty board writes a text box; an empty one goes away
  await page.mouse.dblclick(box.x + 450, yLow)
  await page.keyboard.type('Hello')
  await page.keyboard.press('Escape')
  await expect(board.locator('.cv-card.is-text')).toHaveText('Hello')
  await page.keyboard.press('t')
  await page.mouse.click(box.x + 650, yLow)
  await expect(board.locator('.cv-card.is-text')).toHaveCount(2)
  await page.keyboard.press('Escape')
  await expect(board.locator('.cv-card.is-text')).toHaveCount(1)

  // P: two strokes (the pen stays), one with the highlighter
  await page.keyboard.press('p')
  for (const [x, hl] of [
    [100, false],
    [300, true],
  ] as const) {
    if (hl) await board.locator('[data-highlighter]').click()
    await page.mouse.move(box.x + x, box.y + 120)
    await page.mouse.down()
    await page.mouse.move(box.x + x + 60, box.y + 160, { steps: 5 })
    await page.mouse.move(box.x + x + 120, box.y + 120, { steps: 5 })
    await page.mouse.up()
  }
  const strokes = board.locator('.cv-card.is-brush')
  await expect(strokes).toHaveCount(2)
  await expect(strokes.nth(1).locator('path')).toHaveAttribute('stroke-opacity', '0.4')

  // E: rub over the first stroke
  await page.keyboard.press('e')
  const s0 = (await strokes.first().boundingBox())!
  await page.mouse.move(s0.x - 10, s0.y + s0.height / 2)
  await page.mouse.down()
  await page.mouse.move(s0.x + s0.width / 2, s0.y + s0.height - 4, { steps: 8 })
  await page.mouse.up()
  await expect(strokes).toHaveCount(1)

  await reload(page)
  await expect(board.locator('.cv-shape-text')).toHaveText('Idea')
  await expect(board.locator('.cv-card.is-text')).toHaveText('Hello')
  check()
})

test('connectors: from a side "+", the connector tool, free ends; elbow and curve, end shapes, label; follows moves (CV-08, R5-11)', async ({
  page,
}) => {
  const check = failOnConsoleErrors(page)
  const board = await newCanvas(page)
  const box = (await board.boundingBox())!
  const y = box.y + box.height - 150
  const notes = board.locator('.cv-world .cv-card:not(.is-body)')
  for (const x of [120, 620]) {
    await board.locator('[data-tool="note"]').click()
    await page.mouse.click(box.x + x, y)
  }
  await expect(notes).toHaveCount(2)
  const edges = board.locator('path.cv-edge:not(.is-drawing)')

  // the first note's right "+", dragged onto the second note
  await notes.first().click()
  const plus = (await board.locator('[data-auto="right"]').boundingBox())!
  const second = (await notes.nth(1).boundingBox())!
  await page.mouse.move(plus.x + 12, plus.y + 12)
  await page.mouse.down()
  await page.mouse.move(second.x + 60, second.y + 30, { steps: 6 })
  await page.mouse.up()
  await expect(edges).toHaveCount(1)
  await expect(board.locator('[data-connector-mode="curve"]')).toHaveAttribute('aria-pressed', 'true') // a curve by default
  await expect(edges.first()).toHaveAttribute('d', / C/)

  // elbow, curve, end shapes, a dashed line
  await board.locator('[data-connector-mode="elbow"]').click()
  await expect(edges.first()).toHaveAttribute('d', / H/)
  await board.locator('[data-connector-mode="straight"]').click()
  await expect(edges.first()).toHaveAttribute('d', / L/)
  await board.locator('[data-end-cap]').click()
  await expect(board.locator('[data-end-cap]')).toHaveAttribute('data-end-cap', 'triangle')
  await expect(edges.first()).toHaveAttribute('marker-end', /triangle/)
  await board.locator('[data-dashed]').click()
  await expect(edges.first()).toHaveAttribute('stroke-dasharray', '8 6')

  // a label
  await board.getByRole('button', { name: '이름' }).click()
  await page.keyboard.type('next')
  await page.keyboard.press('Enter')
  await expect(board.locator('.cv-edge-label')).toHaveText('next')

  // the line follows a moved note
  const d0 = await edges.first().getAttribute('d')
  await page.mouse.move(second.x + 20, second.y + 10)
  await page.mouse.down()
  await page.mouse.move(second.x + 20, second.y - 40, { steps: 4 })
  await page.mouse.up()
  await expect(edges.first()).not.toHaveAttribute('d', d0!)

  // C: a connector between two empty spots — both ends free
  await page.keyboard.press('c')
  await page.mouse.move(box.x + 100, box.y + 120)
  await page.mouse.down()
  await page.mouse.move(box.x + 300, box.y + 160, { steps: 5 })
  await page.mouse.up()
  await expect(edges).toHaveCount(2)
  await expect(board.locator('[data-tool="select"]')).toHaveAttribute('aria-pressed', 'true')
  // its end handle dragged onto the first note: now attached
  const end = board.locator('.cv-end-handle[data-end="to"]')
  const eb = (await end.boundingBox())!
  const first = (await notes.first().boundingBox())!
  await page.mouse.move(eb.x + 6, eb.y + 6)
  await page.mouse.down()
  await page.mouse.move(first.x + 40, first.y + 30, { steps: 5 })
  await page.mouse.up()

  await reload(page)
  await expect(board.locator('path.cv-edge')).toHaveCount(2)
  await expect(board.locator('.cv-edge-label')).toHaveText('next')
  check()
})

test('selection: align, distribute, group, lock, Alt+drag copy, snap guides, 8 handles, rotate, copy/paste, lasso (CV-09, CV-10, R5-12)', async ({
  page,
}) => {
  const check = failOnConsoleErrors(page)
  const board = await newCanvas(page)
  const box = (await board.boundingBox())!
  const shapes = board.locator('.cv-card.is-shape')
  const y0 = box.y + box.height - 200
  for (const [x, dy] of [
    [80, 0],
    [260, 30],
    [600, 60],
  ]) {
    await board.locator('[data-tool="shape"]').click()
    await page.mouse.click(box.x + x! + 80, y0 + dy! + 50)
  }
  await expect(shapes).toHaveCount(3)
  const top = async (i: number) => Math.round((await shapes.nth(i).boundingBox())!.y)
  const left = async (i: number) => Math.round((await shapes.nth(i).boundingBox())!.x)

  // lasso around the first shape only
  await page.keyboard.press('l')
  const last = (await shapes.nth(0).boundingBox())!
  await page.mouse.move(last.x - 10, last.y - 10)
  await page.mouse.down()
  for (const [x, y] of [
    [last.x + last.width + 10, last.y - 10],
    [last.x + last.width + 10, last.y + last.height + 10],
    [last.x - 10, last.y + last.height + 10],
    [last.x - 10, last.y - 5],
  ])
    await page.mouse.move(x!, y!, { steps: 3 })
  await page.mouse.up()
  await expect(board.locator('.cv-card.is-selected')).toHaveCount(1)
  await page.keyboard.press('v')

  // a range drag around the three
  await page.mouse.move(box.x + 40, y0 - 30)
  await page.mouse.down()
  await page.mouse.move(box.x + 900, y0 + 190, { steps: 6 })
  await page.mouse.up()
  await expect(board.locator('.cv-card.is-selected')).toHaveCount(3)
  await board.locator('[data-pop="align"]').click()
  await board.locator('[data-align="top"]').click()
  await expect.poll(() => top(2)).toBe(await top(0))
  await board.locator('[data-distribute="x"]').click()
  await expect.poll(async () => (await left(1)) - (await left(0))).toBe((await left(2)) - (await left(1)))

  // group: a click on one picks all; Ctrl+Shift+G ungroups
  await page.keyboard.press('Control+g')
  await page.mouse.click(box.x + box.width - 40, box.y + box.height - 40)
  await shapes.nth(1).click()
  await expect(board.locator('.cv-card.is-selected')).toHaveCount(3)
  await page.keyboard.press('Control+Shift+g')
  await shapes.nth(1).click()
  await expect(board.locator('.cv-card.is-selected')).toHaveCount(1)

  // lock: Delete leaves it; unlock
  await board.locator('[data-lock]').click()
  await page.keyboard.press('Delete')
  await expect(shapes).toHaveCount(3)
  await board.locator('[data-lock]').click()

  // copy / paste
  await page.keyboard.press('Control+c')
  await page.keyboard.press('Control+v')
  await expect(shapes).toHaveCount(4)
  await page.keyboard.press('Delete')
  await expect(shapes).toHaveCount(3)

  // Alt+drag leaves a copy; while dragging near another shape's edge a guide shows
  const b0 = (await shapes.first().boundingBox())!
  await page.keyboard.down('Alt')
  await page.mouse.move(b0.x + 20, b0.y + 20)
  await page.mouse.down()
  await page.mouse.move(b0.x + 20, b0.y - 120, { steps: 6 })
  await page.mouse.up()
  await page.keyboard.up('Alt')
  await expect(shapes).toHaveCount(4)
  const b1 = (await shapes.nth(1).boundingBox())!
  const b2 = (await shapes.nth(2).boundingBox())!
  await page.mouse.move(b2.x + 20, b2.y + 20)
  await page.mouse.down()
  await page.mouse.move(b2.x + 20 - (b2.x - b1.x) + 2, b2.y - 100, { steps: 8 })
  await expect(board.locator('.cv-guide').first()).toBeVisible()
  await page.mouse.up()

  // 8 handles: the south-east corner, with Shift, keeps the proportions
  await shapes.first().click()
  const w0 = (await shapes.first().boundingBox())!
  const se = (await board.locator('[data-selrect] [data-resize="se"]').boundingBox())!
  await page.keyboard.down('Shift')
  await page.mouse.move(se.x + 5, se.y + 5)
  await page.mouse.down()
  await page.mouse.move(se.x + 85, se.y + 10, { steps: 4 })
  await page.mouse.up()
  await page.keyboard.up('Shift')
  const w1 = (await shapes.first().boundingBox())!
  expect(Math.round((w1.width / w1.height) * 10)).toBe(Math.round((w0.width / w0.height) * 10))
  // rotate
  const rot = (await board.locator('[data-selrect] [data-rotate="ne"]').boundingBox())!
  await page.mouse.move(rot.x + 9, rot.y + 9)
  await page.mouse.down()
  await page.mouse.move(rot.x + 200, rot.y + 120, { steps: 4 })
  await page.mouse.up()
  await expect(shapes.first()).toHaveAttribute('style', /rotate\(/)

  check()
})

test('frames: drawn, named, carry what is inside, presented one by one; mind maps with Tab / Enter / Delete (CV-11, CV-12, R5-13)', async ({
  page,
}) => {
  const check = failOnConsoleErrors(page)
  const board = await newCanvas(page)
  const box = (await board.boundingBox())!
  const y0 = box.y + box.height - 260
  await page.mouse.click(box.x + box.width - 40, box.y + box.height - 40)

  // F, a frame dragged over the lower left; a shape inside it
  await page.keyboard.press('f')
  await page.mouse.move(box.x + 40, y0)
  await page.mouse.down()
  await page.mouse.move(box.x + 300, y0 + 120, { steps: 3 })
  await page.mouse.move(box.x + 420, y0 + 220, { steps: 3 })
  await page.mouse.up()
  const frame = board.locator('.cv-card.is-frame')
  await expect(frame).toHaveCount(1)
  await expect(frame.locator('[data-frame-title]')).toHaveText('프레임 1')
  await board.locator('[data-tool="shape"]').click()
  await page.mouse.click(box.x + 200, y0 + 110)
  const shape = board.locator('.cv-card.is-shape')
  await expect(shape).toHaveCount(1)

  // rename it; then moving it by its title carries the shape
  await page.keyboard.press('Escape')
  await frame.locator('[data-frame-title]').dblclick()
  await page.keyboard.type('Intro')
  await page.keyboard.press('Escape')
  await expect(frame.locator('[data-frame-title]')).toHaveText('Intro')
  const s0 = (await shape.boundingBox())!
  const t0 = (await frame.locator('[data-frame-title]').boundingBox())!
  await page.mouse.move(t0.x + 10, t0.y + 5)
  await page.mouse.down()
  await page.mouse.move(t0.x + 40, t0.y + 5, { steps: 3 })
  await page.mouse.move(t0.x + 70, t0.y + 5, { steps: 3 })
  await page.mouse.up()
  await expect.poll(async () => Math.round((await shape.boundingBox())!.x - s0.x)).toBe(60)

  // a second frame by a click; present: frame 1 fills the screen, → goes to frame 2, Esc ends
  await page.keyboard.press('f')
  await page.mouse.click(box.x + 900, box.y + 300)
  await expect(frame).toHaveCount(2)
  await board.locator('[data-present]').click()
  await expect(board).toHaveClass(/is-presenting/)
  await expect(board.locator('.cv-present-n')).toContainText('1 / 2')
  await expect(board.locator('.cv-tools')).toBeHidden()
  await page.keyboard.press('ArrowRight')
  await expect(board.locator('.cv-present-n')).toContainText('2 / 2')
  await page.keyboard.press('Escape')
  await expect(board).not.toHaveClass(/is-presenting/)

  // M: a mind map, its root and three branches; Tab adds a child, Enter a sibling, Delete removes
  await board.getByRole('button', { name: '100%로' }).click()
  await page.keyboard.press('m')
  await page.mouse.click(box.x + 600, box.y + 140)
  const nodes = board.locator('.cv-card.is-shape')
  await expect(nodes).toHaveCount(1 + 4)
  await expect(board.locator('.cv-mind-lines path')).toHaveCount(3)
  await page.keyboard.press('Tab')
  await page.keyboard.type('Child')
  await page.keyboard.press('Enter')
  await page.keyboard.type('Sibling')
  await page.keyboard.press('Escape')
  await expect(nodes).toHaveCount(1 + 6)
  await expect(board.locator('.cv-shape-text', { hasText: 'Sibling' })).toHaveCount(1)
  await page.keyboard.press('Delete')
  await expect(nodes).toHaveCount(1 + 5)
  await board.locator('.cv-shape-text', { hasText: '중심 주제' }).click()
  await board.locator('[data-mind-style]').click()
  await expect(board.locator('[data-mind-style]')).toHaveAttribute('data-mind-style', 'basic')

  await reload(page)
  await expect(board.locator('.cv-card.is-frame')).toHaveCount(2)
  await expect(board.locator('.cv-mind-lines path')).toHaveCount(4)
  check()
})

test('arrows add the next shape or draw a connector; anchors snap; one selection box resizes several; hover outline (CV-08, CV-10, R5-15)', async ({
  page,
}) => {
  const check = failOnConsoleErrors(page)
  const board = await newCanvas(page)
  const box = (await board.boundingBox())!
  const y0 = box.y + box.height - 230
  await board.locator('[data-tool="shape"]').click()
  await page.mouse.click(box.x + 160, y0)
  const shapes = board.locator('.cv-card.is-shape')
  await expect(shapes).toHaveCount(1)
  const s0 = (await shapes.first().boundingBox())!

  // hovering the right arrow previews the next shape; a click adds it, joined, its text open
  await board.locator('[data-auto="right"]').hover()
  await expect(board.locator('.cv-preview').first()).toBeAttached()
  await board.locator('[data-auto="right"]').click()
  await expect(shapes).toHaveCount(2)
  const s1 = (await shapes.nth(1).boundingBox())!
  expect(Math.round(s1.x - (s0.x + s0.width))).toBe(100)
  expect(Math.round(s1.y)).toBe(Math.round(s0.y))
  await page.keyboard.type('Next')
  await page.keyboard.press('Escape')
  await expect(shapes.nth(1).locator('.cv-shape-text')).toHaveText('Next')
  const edges = board.locator('path.cv-edge:not(.is-drawing)')
  await expect(edges).toHaveCount(1)

  // the mouse over an element outlines it
  await page.mouse.move(s0.x + 20, s0.y + 20)
  await expect(shapes.first()).toHaveClass(/is-hover/)

  // drag from the second shape's bottom arrow to the empty board: pick what goes there
  await shapes.nth(1).click()
  const down = (await board.locator('[data-auto="bottom"]').boundingBox())!
  await page.mouse.move(down.x + 12, down.y + 12)
  await page.mouse.down()
  await page.mouse.move(down.x + 12, down.y + 80, { steps: 4 })
  await page.mouse.move(down.x + 12, down.y + 160, { steps: 4 })
  await page.mouse.up()
  await board.locator('[data-auto-kind="ellipse"]').click()
  await expect(shapes).toHaveCount(3)
  await page.keyboard.press('Escape')
  await expect(edges).toHaveCount(2)

  // a connector end dragged near the first shape shows its anchors and snaps to one
  await page.keyboard.press('c')
  const s2 = (await shapes.nth(2).boundingBox())!
  await page.mouse.move(s2.x + s2.width / 2, s2.y + s2.height / 2)
  await page.mouse.down()
  await page.mouse.move(s0.x + s0.width / 2, s0.y + s0.height + 30, { steps: 4 })
  await page.mouse.move(s0.x + s0.width / 2 + 3, s0.y + s0.height + 2, { steps: 2 })
  await expect(board.locator('.cv-anchor')).toHaveCount(5) // four anchors and the one snapped to
  await page.mouse.up()
  await expect(edges).toHaveCount(3)

  // one box around two shapes: its corner scales both
  await page.keyboard.press('Escape')
  await shapes.first().click()
  await shapes.nth(1).click({ modifiers: ['Shift'] })
  const w0 = (await shapes.first().boundingBox())!.width
  const corner = (await board.locator('[data-selrect] [data-resize="se"]').boundingBox())!
  await page.mouse.move(corner.x + 6, corner.y + 6)
  await page.mouse.down()
  await page.mouse.move(corner.x + 106, corner.y + 56, { steps: 4 })
  await page.mouse.up()
  await expect.poll(async () => (await shapes.first().boundingBox())!.width).toBeGreaterThan(w0 + 10)
  check()
})

test('notes show their images when not edited; notes and text boxes resize up and down; text boxes fit their text; curves from arrows; mind map "+"; frames picked by their inside (R5-16)', async ({
  page,
}) => {
  const check = failOnConsoleErrors(page)
  const board = await newCanvas(page)
  const box = (await board.boundingBox())!
  const body = board.locator('.cv-card.is-body')

  // an image in the body note: still shown after leaving the editor
  await body.dblclick()
  await expect(page.locator('.cv-editing .wn-editor')).toBeFocused()
  await page.keyboard.type('/이미지')
  await page.keyboard.press('Enter')
  const chooser = page.waitForEvent('filechooser')
  await page.locator('.cv-editing .image-empty').getByRole('button', { name: '업로드' }).click()
  await (await chooser).setFiles({ name: 'photo.png', mimeType: 'image/png', buffer: await makeImage(page, 200, 100) })
  await expect(page.locator('.cv-editing .image-frame img')).toHaveAttribute('src', /^blob:/)
  await page.keyboard.press('Escape')
  await page.mouse.click(box.x + box.width - 40, box.y + box.height - 40)
  await expect(body.locator('[data-image] img')).toHaveAttribute('src', /^blob:/)

  // the body note dragged taller by its bottom edge
  await body.click()
  const h0 = (await body.boundingBox())!.height
  const bottom = (await board.locator('[data-selrect] [data-resize="s"]').boundingBox())!
  await page.mouse.move(bottom.x + bottom.width / 2, bottom.y + 4)
  await page.mouse.down()
  await page.mouse.move(bottom.x + bottom.width / 2, bottom.y + 84, { steps: 4 })
  await page.mouse.up()
  await expect.poll(async () => Math.round((await body.boundingBox())!.height - h0)).toBeGreaterThan(60)

  // a text box as wide as its text
  await page.mouse.dblclick(box.x + 120, box.y + box.height - 120)
  await page.keyboard.type('Wide enough')
  await page.keyboard.press('Escape')
  const text = board.locator('.cv-card.is-text')
  const w1 = (await text.boundingBox())!.width
  await text.click()
  await page.keyboard.press('Escape')
  await text.dblclick()
  await page.keyboard.press('End')
  await page.keyboard.type(' and then some more')
  await page.keyboard.press('Escape')
  await expect.poll(async () => (await text.boundingBox())!.width).toBeGreaterThan(w1 + 50)

  // a shape's arrow joins the next shape with a curve
  await board.locator('[data-tool="shape"]').click()
  await page.mouse.click(box.x + 600, box.y + box.height - 160)
  await board.locator('[data-auto="right"]').click()
  await page.keyboard.press('Escape')
  await expect(board.locator('path.cv-edge').first()).toHaveAttribute('d', / C/)

  // a mind map grows from its node's "+"
  await page.keyboard.press('m')
  await page.mouse.click(box.x + box.width - 300, box.y + 120)
  const nodes = board.locator('.cv-card.is-shape .cv-shape-text')
  const before = await nodes.count()
  await board.locator('[data-auto="right"]').click()
  await page.keyboard.type('More')
  await page.keyboard.press('Escape')
  await expect(nodes).toHaveCount(before + 1)
  await board.locator('[data-auto="bottom"]').click()
  await page.keyboard.press('Escape')
  await expect(nodes).toHaveCount(before + 2)

  // a frame is picked by a click inside it
  await page.keyboard.press('Escape')
  await page.keyboard.press('f')
  await page.mouse.click(box.x + 360, box.y + box.height - 330)
  await page.keyboard.press('Escape')
  const frame = board.locator('.cv-card.is-frame')
  const fb = (await frame.boundingBox())!
  await page.mouse.click(fb.x + 30, fb.y + fb.height - 30)
  await expect(frame).toHaveClass(/is-selected/)
  check()
})

test('text box corner keeps the letters inside; the wheel zooms; deleting an element takes its connectors (R5-17)', async ({
  page,
}) => {
  const check = failOnConsoleErrors(page)
  const board = await newCanvas(page)
  const box = (await board.boundingBox())!

  // the wheel zooms around the pointer
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.wheel(0, -100)
  await expect(board.locator('.cv-zoom-pct')).toHaveText('110%')
  await board.getByRole('button', { name: '100%로' }).click()

  // a text box's corner: the letters grow and stay inside the box
  await page.mouse.dblclick(box.x + 150, box.y + box.height - 200)
  await page.keyboard.type('Grow me')
  await page.keyboard.press('Escape')
  const text = board.locator('.cv-card.is-text')
  await text.click()
  const corner = (await board.locator('[data-selrect] [data-resize="se"]').boundingBox())!
  await page.mouse.move(corner.x + 6, corner.y + 6)
  await page.mouse.down()
  await page.mouse.move(corner.x + 60, corner.y + 30, { steps: 3 })
  await page.mouse.move(corner.x + 120, corner.y + 60, { steps: 3 })
  const sel = (await board.locator('[data-selrect]').boundingBox())!
  const inner = (await text.locator('.cv-text').boundingBox())!
  expect(inner.y + inner.height).toBeLessThanOrEqual(sel.y + sel.height + 2)
  expect(inner.x + inner.width).toBeLessThanOrEqual(sel.x + sel.width + 2)
  await page.mouse.up()
  await expect
    .poll(async () => Number((await text.locator('.cv-text').getAttribute('style'))?.match(/font-size: (\d+)/)?.[1]))
    .toBeGreaterThan(20)

  // two shapes joined; the second deleted: its connector goes too
  await board.locator('[data-tool="shape"]').click()
  await page.mouse.click(box.x + 500, box.y + box.height - 200)
  await board.locator('[data-auto="right"]').click()
  await page.keyboard.press('Escape')
  await expect(board.locator('path.cv-edge')).toHaveCount(1)
  await board.locator('.cv-card.is-shape').nth(1).click()
  await page.keyboard.press('Delete')
  await expect(board.locator('.cv-card.is-shape')).toHaveCount(1)
  await expect(board.locator('path.cv-edge')).toHaveCount(0)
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
  // PNG of the whole board
  await page.locator('.topbar').getByRole('button', { name: '더보기' }).click()
  await page.getByRole('menuitem', { name: '내보내기' }).click()
  const pngDl = page.waitForEvent('download')
  await page.getByRole('menuitem', { name: 'PNG 이미지 (캔버스)' }).click()
  const png = readFileSync((await (await pngDl).path())!)
  expect(png.subarray(1, 4).toString()).toBe('PNG')
  expect(png.length).toBeGreaterThan(5000)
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

test('1,000 elements (notes, shapes, strokes, connectors): panning keeps up, "fit" draws them all (spec/13 §4, R5-14)', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('webnota:debug', 'seed-canvas'))
  await openApp(page)
  await page.locator('.sidebar .tree-row', { hasText: 'QA canvas 1000' }).click()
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
  await expect(board.locator('.cv-world .cv-card')).toHaveCount(801) // 200 notes, 400 shapes, 200 strokes, the body
  await expect(board.locator('path.cv-edge')).toHaveCount(200)
  const fitMs = Date.now() - t0
  const far = await pan()
  console.log(
    `canvas 1000: pan ${near.toFixed(1)}ms/frame (${drawn} drawn), fit ${fitMs}ms, pan all ${far.toFixed(1)}ms/frame`,
  )
  expect(drawn).toBeLessThan(200) // only what is near the screen
  expect(near).toBeLessThan(50)
  expect(far).toBeLessThan(100)
})
