import { expect, test, type Browser, type Page } from '@playwright/test'
import { openApp, pickDocument, reload, waitForNewPage } from './helpers'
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

async function openMembers(page: Page, space: string) {
  const section = page.locator('.sidebar .space-section', { hasText: space })
  await section.locator('.space-head').hover()
  await section.locator('.space-head').getByRole('button', { name: '스페이스 설정' }).click()
  await page.getByRole('menuitem', { name: '스페이스 설정' }).click()
  return page.locator('[data-space-members]')
}

const linkOf = (server: FakeServer, repo: string) => {
  const r = server.repo(repo)!
  const sha = r.trees.get(r.commits.get(r.head)!.tree)!.get('.webnota/invites.json')!
  return (JSON.parse(r.blobs.get(sha)!.toString()) as { links: { id: string; secret: string }[] }).links[0]!
}

test('inbox: a join request (owner opens it and allows), the space joined, a mention of me (M10-04)', async ({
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
  await expect(o.locator('.sidebar .space-section', { hasText: 'Crew' })).toBeVisible()
  const members = await openMembers(o, 'Crew')
  const links = members.locator('[data-invite-links]')
  await links.getByLabel('참여 방식').last().selectOption('approve')
  await links.getByRole('button', { name: '초대 링크 만들기' }).click()
  await expect(links.locator('[data-invite-link]')).toHaveCount(1)
  await o.keyboard.press('Escape')
  const link = linkOf(server, 'tester/webnota-space-crew')
  const url = `/#/join/tester/webnota-space-crew/${link.id}.${link.secret}`

  // carol asks to join
  const carol = await person(browser, server, 'carol')
  const c = carol.page
  await c.goto(url)
  const cjoin = c.getByRole('dialog', { name: '공유 스페이스 초대' })
  await cjoin.getByRole('button', { name: '참여하기' }).click()
  await expect(cjoin).toContainText('참여 요청을 보냈습니다')
  await c.keyboard.press('Escape')

  // the owner finds it in the inbox and opens the space's settings from it
  await o.reload()
  const side = o.locator('[data-side-notifications]')
  await expect(side.locator('[data-notif-badge]')).toHaveText('1', { timeout: 15000 })
  await side.click()
  const req = o.locator('[data-notif-kind="request"]')
  await expect(req).toContainText('carol님이 "Crew" 스페이스에 들어오고 싶어해요')
  await req.click()
  const reqs = o.locator('[data-join-requests]')
  await expect(reqs).toContainText('@carol')
  await reqs.getByRole('button', { name: '허용' }).click()
  await expect(reqs).toHaveCount(0)
  await o.keyboard.press('Escape')
  await expect(side.locator('[data-notif-badge]')).toHaveCount(0)

  // carol's app adds the space by itself, and says so in the inbox
  await c.reload()
  await expect(c.locator('.sidebar .space-section', { hasText: 'Crew' })).toBeVisible({ timeout: 20000 })
  await c.locator('[data-side-notifications]').click()
  await expect(c.locator('[data-notif-kind="joined"]')).toContainText('"Crew" 스페이스에 들어왔어요', {
    timeout: 20000,
  })
  server.repo('tester/webnota-space-crew')!.collaborators.set('carol', 'push')

  // the owner mentions carol in a page of the space (the members panel remembers who is in)
  await o.goto('/')
  await expect((await openMembers(o, 'Crew')).getByText('@carol')).toBeVisible()
  await o.keyboard.press('Escape')
  const crew = o.locator('.sidebar .space-section', { hasText: 'Crew' })
  await crew.locator('[data-new-page]').click()
  await pickDocument(o)
  await waitForNewPage(o)
  await o.fill('.page-title', 'Plan')
  await o.locator('.wn-editor').click()
  const before = server.repo('tester/webnota-space-crew')!.commits.size
  await o.keyboard.type('review this @car')
  await expect(o.locator('.mention-menu').getByRole('option').first()).toContainText('@carol')
  await o.keyboard.press('Enter')
  await expect(o.locator('.wn-editor .mention[data-kind="person"]')).toHaveText('@carol')
  await expect
    .poll(() => server.repo('tester/webnota-space-crew')!.commits.size, { timeout: 30000 })
    .toBeGreaterThan(before)

  // carol hears about it: a toast and a message in the inbox that opens the block
  await reload(c)
  await expect(c.locator('.toast', { hasText: 'Plan에서 나를 멘션했어요' })).toBeVisible({ timeout: 30000 })
  await c.locator('[data-side-notifications]').click()
  const mention = c.locator('[data-notif-kind="mention"]')
  await expect(mention).toContainText('review this')
  await mention.click()
  await expect(c.locator('.page-title')).toHaveValue('Plan')
  for (const p of [owner, carol]) await p.ctx.close()
})
