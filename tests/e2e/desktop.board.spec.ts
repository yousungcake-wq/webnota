import { expect, test } from '@playwright/test'
import { sharedSpaceWithBoard, writePost } from './boardHelpers'
import { failOnConsoleErrors } from './helpers'

test('a shared space board: turned on at the top; a post is written on a draft and appears only when posted; newest first, out of the sidebar (BD-01~03, R6-02)', async ({
  page,
}) => {
  const check = failOnConsoleErrors(page, [/status of 404/])
  const { section, row, gh } = await sharedSpaceWithBoard(page)
  const docsInRepo = () =>
    gh.server
      .repo('tester/webnota-space-crew')!
      .files()
      .filter((f) => f.startsWith('data/docs/'))
  await expect(row).toBeVisible()
  await row.click()
  const board = page.locator('[data-board]')
  await expect(board).toContainText('아직 글이 없어요')

  // a draft is not on the board: leaving keeps it on this device, "Write" picks it up again
  await board.locator('[data-board-write]').click()
  await page.locator('[data-post-title]').fill('첫 글')
  await page.locator('.bd-compose .ProseMirror').click()
  await page.keyboard.type('첫 글 본문')
  const before = docsInRepo().length
  await page.waitForTimeout(4000) // a sync round: the draft does not go anywhere
  expect(docsInRepo()).toHaveLength(before)
  await page.locator('.sidebar .tree-row', { hasText: '시작하기' }).click()
  await row.click()
  const rows = board.locator('.bd-row')
  await expect(rows).toHaveCount(0)
  await board.locator('[data-board-write]').click()
  await expect(page.locator('[data-post-title]')).toHaveValue('첫 글')
  await expect(page.locator('.bd-compose .ProseMirror')).toContainText('첫 글 본문')
  await page.locator('[data-post-publish]').click()
  await expect(page.locator('[data-post-compose]')).toHaveCount(0)
  await expect(page.locator('.page-title')).toHaveValue('첫 글')
  await expect(page.locator('.page-body .wn-editor').first()).toContainText('첫 글 본문')
  await row.click()
  await writePost(page, '두 번째 글', '두 번째 글 본문')
  await row.click()
  await expect(rows).toHaveCount(2)
  await expect(rows.first()).toContainText('두 번째 글')
  await expect(rows.first()).toContainText('tester')
  // posts are not sidebar pages
  await expect(section.locator('.tree-row')).toHaveCount(1)

  // a draft thrown away
  await board.locator('[data-board-write]').click()
  await page.locator('[data-post-title]').fill('버릴 글')
  await page.locator('[data-post-cancel]').click()
  await page.getByRole('alertdialog').getByRole('button', { name: '버리기' }).click()
  await expect(rows).toHaveCount(2)

  // find by title
  await board.getByRole('searchbox').fill('첫')
  await expect(rows).toHaveCount(1)
  check()
})

test('a post: author and date, back to the list, pin as notice, like; comments with a reply, edit and delete; counts on the list (BD-04~06, R6-03, R6-04)', async ({
  page,
}) => {
  const check = failOnConsoleErrors(page, [/status of 404/])
  const { row } = await sharedSpaceWithBoard(page)
  await row.click()
  const board = page.locator('[data-board]')
  for (const title of ['공지할 글', '보통 글']) {
    await writePost(page, title, '본문')
    if (title === '공지할 글') {
      // edit: on a draft too, saved with "Save"
      await page.locator('[data-post-edit]').click()
      await page.locator('[data-post-title]').fill('공지할 글 (수정)')
      await page.locator('[data-post-publish]').click()
      await expect(page.locator('[data-post-compose]')).toHaveCount(0)
      await expect(page.locator('.page-title')).toHaveValue('공지할 글 (수정)')
      // the post's info line; the repository owner pins it
      const info = page.locator('[data-post-info]')
      await expect(info).toContainText('tester')
      await info.locator('[data-post-pin]').click()
    } else {
      // like, comment, reply, edit, delete
      await page.locator('[data-post-like]').click()
      await expect(page.locator('[data-post-like]')).toHaveAttribute('aria-pressed', 'true')
      const input = page.locator('[data-post-footer] > .bd-composer [data-comment-input]')
      await input.fill('첫 댓글 @friend')
      await input.press('Enter')
      await input.fill('둘째 댓글')
      await input.press('Enter')
      const comments = page.locator('.bd-comment')
      await expect(comments).toHaveCount(2)
      await expect(comments.first().locator('.mention')).toHaveText('@friend')
      await comments.first().locator('[data-comment-reply]').click()
      await page.keyboard.type('답글이에요')
      await page.keyboard.press('Enter')
      await expect(page.locator('.bd-comment.is-reply')).toContainText('답글이에요')
      await comments.nth(2).locator('[data-comment-edit]').click() // the second comment, after the reply
      await page.keyboard.press('End')
      await page.keyboard.type('!')
      await page.keyboard.press('Enter')
      await expect(page.locator('.bd-comment').last()).toContainText('둘째 댓글!')
      await expect(page.locator('.bd-comment').last()).toContainText('수정됨')
      await page.locator('.bd-comment').last().locator('[data-comment-delete]').click()
      await page.getByRole('alertdialog').getByRole('button', { name: '삭제' }).click()
      await expect(page.locator('.bd-comments-title')).toContainText('2')
    }
    await page.locator('[data-post-info]').getByRole('button', { name: '목록' }).click()
  }
  const rows = board.locator('.bd-row')
  await expect(rows).toHaveCount(2)
  await expect(rows.first()).toHaveClass(/is-notice/)
  await expect(rows.first()).toContainText('공지할 글 (수정)')
  await expect(rows.nth(1).locator('.bd-comments')).toContainText('2')
  await expect(rows.nth(1).locator('.bd-c-likes')).toContainText('1')
  check()
})
