import { expect, test, type Browser, type Page } from '@playwright/test'
import { openApp } from './helpers'
import { connectFake, FakeGithub, FakeServer, installFakeWorker } from './fakeGithub'

async function person(browser: Browser, server: FakeServer, login: string, connect = true) {
  const ctx = await browser.newContext()
  const page = await ctx.newPage()
  const gh = new FakeGithub({ server, login })
  await gh.install(page)
  await installFakeWorker(page, gh)
  await openApp(page)
  if (connect) await connectFake(page, login)
  return { ctx, page }
}

async function openMembers(page: Page, space: string) {
  const section = page.locator('.sidebar .space-section', { hasText: space })
  await section.locator('.space-head').hover()
  await section.locator('.space-head').getByRole('button', { name: '스페이스 설정' }).click()
  await page.getByRole('menuitem', { name: '스페이스 설정' }).click()
  return page.locator('[data-space-members]')
}

const linksOf = (server: FakeServer, repo: string) => {
  const r = server.repo(repo)!
  const sha = r.trees.get(r.commits.get(r.head)!.tree)!.get('.webnota/invites.json')
  return sha
    ? (JSON.parse(r.blobs.get(sha)!.toString()) as { links: { id: string; secret: string; mode: string }[] }).links
    : []
}

test('invite links: join right away, ask to join (owner allows), connect first (M9-12, SH-02b)', async ({
  browser,
}) => {
  test.setTimeout(150_000)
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

  // a "join right away" link
  let members = await openMembers(o, 'Crew')
  const links = members.locator('[data-invite-links]')
  await expect(links).toContainText('초대 링크')
  await links.getByLabel('참여 방식').last().selectOption('auto')
  await links.getByRole('button', { name: '초대 링크 만들기' }).click()
  await expect(links.locator('[data-invite-link]')).toHaveCount(1)
  const [link] = linksOf(server, 'tester/webnota-space-crew')
  expect(link!.mode).toBe('auto')
  const url = `/#/join/tester/webnota-space-crew/${link!.id}.${link!.secret}`

  // friend opens it: in at once, owner's app not needed
  const friend = await person(browser, server, 'friend')
  await friend.page.goto(url)
  const join = friend.page.getByRole('dialog', { name: '공유 스페이스 초대' })
  await expect(join).toContainText('tester/webnota-space-crew')
  await join.getByRole('button', { name: '참여하기' }).click()
  await expect(friend.page.locator('.sidebar .space-section', { hasText: 'Crew' })).toBeVisible({ timeout: 20000 })
  expect(server.repo('tester/webnota-space-crew')!.collaborators.has('friend')).toBe(true)

  // the owner turns the link into "ask to join"
  await links.locator('[data-invite-link]').getByLabel('참여 방식').selectOption('approve')
  await expect.poll(() => linksOf(server, 'tester/webnota-space-crew')[0]!.mode).toBe('approve')
  await o.keyboard.press('Escape')

  // carol is not connected yet: connect, come back, ask
  const carol = await person(browser, server, 'carol', false)
  const c = carol.page
  await c.goto(url)
  const cjoin = c.getByRole('dialog', { name: '공유 스페이스 초대' })
  await expect(cjoin).toContainText('계정을 연결하면')
  await cjoin.getByRole('button', { name: '계정 연결' }).click()
  await c.getByLabel('토큰').fill('github_pat_test')
  await c.getByRole('button', { name: '연결', exact: true }).click()
  await expect(cjoin).toBeVisible({ timeout: 15000 }) // back on the link
  await cjoin.getByRole('button', { name: '참여하기' }).click()
  await expect(cjoin).toContainText('참여 요청을 보냈습니다')
  expect(server.repo('tester/webnota-space-crew')!.collaborators.has('carol')).toBe(false)

  // the owner hears about it (checked at start and every 10 minutes): a badge by the space
  await o.reload()
  const badge = o.locator('.sidebar .space-section', { hasText: 'Crew' }).locator('[data-join-badge]')
  await expect(badge).toHaveText('1', { timeout: 15000 })
  await expect(o.getByText('‘Crew’ 스페이스에 참여 요청 1건')).toBeVisible()

  // and allows it
  members = await openMembers(o, 'Crew')
  const reqs = members.locator('[data-join-requests]')
  await expect(reqs).toContainText('@carol')
  await reqs.getByRole('button', { name: '허용' }).click()
  await expect(members.locator('[data-join-requests]')).toHaveCount(0)
  await expect(members).toContainText('@carol') // now invited
  await expect(badge).toHaveCount(0)

  // carol's app notices and adds the space by itself (checked at start and every 30 s)
  await c.keyboard.press('Escape')
  await c.reload()
  await expect(c.locator('.sidebar .space-section', { hasText: 'Crew' })).toBeVisible({ timeout: 20000 })

  // a deleted link no longer works
  await links.locator('[data-invite-link]').getByRole('button', { name: '링크 삭제' }).click()
  await o.getByRole('alertdialog').getByRole('button', { name: '링크 삭제' }).click()
  await expect.poll(() => linksOf(server, 'tester/webnota-space-crew').length).toBe(0)
  const dave = await person(browser, server, 'dave')
  await dave.page.goto(url)
  await dave.page.getByRole('dialog', { name: '공유 스페이스 초대' }).getByRole('button', { name: '참여하기' }).click()
  await expect(dave.page.getByRole('alert')).toContainText('없거나 삭제된 초대 링크')
  for (const p of [owner, friend, carol, dave]) await p.ctx.close()
})

test('if the app may not accept the invitation, the last step says how; the space is added once accepted (feedback 3-1)', async ({
  browser,
}) => {
  test.setTimeout(120_000)
  const server = new FakeServer()
  server.acceptForbidden = true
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
  const members = await openMembers(o, 'Crew')
  const links = members.locator('[data-invite-links]')
  await links.getByLabel('참여 방식').last().selectOption('auto')
  await links.getByRole('button', { name: '초대 링크 만들기' }).click()
  await expect(links.locator('[data-invite-link]')).toHaveCount(1)
  const [link] = linksOf(server, 'tester/webnota-space-crew')

  const friend = await person(browser, server, 'friend')
  await friend.page.goto(`/#/join/tester/webnota-space-crew/${link!.id}.${link!.secret}`)
  const join = friend.page.getByRole('dialog', { name: '공유 스페이스 초대' })
  await join.getByRole('button', { name: '참여하기' }).click()
  await expect(join).toContainText('마지막 단계')
  await expect(join.getByRole('button', { name: '초대 수락하러 가기' })).toBeVisible()
  server.acceptByHand('friend', 'tester/webnota-space-crew')
  await expect(friend.page.locator('.sidebar .space-section', { hasText: 'Crew' })).toBeVisible({ timeout: 20000 })
  await expect(join).toHaveCount(0)
  await owner.ctx.close()
  await friend.ctx.close()
})
