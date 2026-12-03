import { expect, test, type Browser } from '@playwright/test'
import { openApp, reload } from './helpers'
import { connectFake, FakeGithub, FakeServer, installFakeWorker } from './fakeGithub'

async function person(browser: Browser, server: FakeServer, login: string) {
  const ctx = await browser.newContext()
  const page = await ctx.newPage()
  const gh = new FakeGithub({ server, login })
  await gh.install(page)
  await installFakeWorker(page, gh)
  await openApp(page)
  await connectFake(page, login)
  return { ctx, page }
}

test('two members on a board: the other reads my post (not edits it), comments; I hear about it; their new post too (BD-04, BD-07, R6-05)', async ({
  browser,
}) => {
  test.setTimeout(180_000)
  const server = new FakeServer()
  const owner = await person(browser, server, 'tester')
  const o = owner.page
  await o.goto('/')
  await o.locator('.sidebar .space-head').first().hover()
  await o.locator('.sidebar .space-head').first().getByRole('button', { name: '스페이스 설정' }).click()
  await o.getByRole('menuitem', { name: '새 스페이스' }).click()
  const create = o.getByRole('dialog', { name: '새 스페이스' })
  await create.getByLabel('이름').fill('Crew')
  await create.getByRole('switch', { name: '공유 스페이스' }).click()
  await create.getByRole('button', { name: '만들기' }).click()
  const crew = o.locator('.sidebar .space-section', { hasText: 'Crew' })
  await crew.locator('.space-head').hover()
  await crew.locator('.space-head').getByRole('button', { name: '스페이스 설정' }).click()
  await o.getByRole('menuitem', { name: '스페이스 설정' }).click()
  await o.getByRole('dialog', { name: '스페이스 설정' }).getByRole('switch', { name: '게시판 사용' }).click()
  await o.keyboard.press('Escape')
  await crew.locator('.tree-row', { hasText: '게시판' }).click()
  await o.locator('[data-board-write]').click()
  await expect(o.locator('.page-title')).toBeFocused()
  await o.fill('.page-title', '모임 안내')
  await o.locator('.wn-editor').click()
  await o.keyboard.type('토요일에 만나요')
  const repo = () => server.repo('tester/webnota-space-crew')!
  const before = repo().commits.size
  await expect.poll(() => repo().commits.size, { timeout: 30000 }).toBeGreaterThan(before)

  // carol, a member, gets the space by herself
  repo().collaborators.set('carol', 'push')
  const carol = await person(browser, server, 'carol')
  const c = carol.page
  await c.goto('/')
  const ccrew = c.locator('.sidebar .space-section', { hasText: 'Crew' })
  await expect(ccrew).toBeVisible({ timeout: 30000 })
  await ccrew.locator('.tree-row', { hasText: '게시판' }).click()
  await c.locator('.bd-row', { hasText: '모임 안내' }).click({ timeout: 30000 })
  // not hers to edit; hers to comment on
  await expect(c.locator('.page-title')).toHaveAttribute('readonly', '')
  await expect(c.locator('[data-post-info]')).toContainText('글쓴이만 고칠 수 있어요')
  const input = c.locator('[data-post-footer] > .bd-composer [data-comment-input]')
  await input.fill('저도 갈게요')
  await input.press('Enter')
  await expect(c.locator('.bd-comment')).toHaveCount(1)
  // and a post of her own
  await ccrew.locator('.tree-row', { hasText: '게시판' }).click()
  await c.locator('[data-board-write]').click()
  await expect(c.locator('.page-title')).toBeFocused()
  await c.fill('.page-title', '질문 있어요')
  await c.locator('.wn-editor').click()
  await c.keyboard.type('준비물은?')
  const n = repo().commits.size
  await expect.poll(() => repo().commits.size, { timeout: 30000 }).toBeGreaterThan(n)

  // the owner hears about both
  await reload(o)
  await o.locator('[data-side-notifications]').click()
  await expect(o.locator('[data-notif-kind="board"]', { hasText: '내 글 "모임 안내"에 댓글' })).toBeVisible({
    timeout: 30000,
  })
  await expect(o.locator('[data-notif-kind="board"]', { hasText: 'carol님이 새 글을 올렸어요' })).toBeVisible({
    timeout: 30000,
  })
  await o.locator('[data-notif-kind="board"]', { hasText: '댓글' }).click()
  await expect(o.locator('.page-title')).toHaveValue('모임 안내')
  await expect(o.locator('.bd-comment')).toContainText('저도 갈게요')
  for (const p of [owner, carol]) await p.ctx.close()
})
