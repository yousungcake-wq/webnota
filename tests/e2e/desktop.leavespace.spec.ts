import { expect, test, type Page } from '@playwright/test'
import { newPageFromSidebar, openApp, pickDocument, waitForNewPage } from './helpers'
import { connectFake, FakeGithub, FakeServer } from './fakeGithub'

const spaceDbs = (page: Page) =>
  page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name ?? '').filter((n) => n.includes(':sp:')))

async function spaceMenu(page: Page, name: string, item: string) {
  const section = page.locator('.sidebar .space-section', { hasText: name })
  await section.locator('.space-head').hover()
  await section.locator('.space-head').getByRole('button', { name: '스페이스 설정' }).click()
  await page.getByRole('menuitem', { name: item }).click()
}

test('a member leaves a shared space; the owner deletes (archives) it — links and local copies go (M9-13)', async ({
  browser,
}) => {
  test.setTimeout(120_000)
  const server = new FakeServer()
  const ownerCtx = await browser.newContext()
  const o = await ownerCtx.newPage()
  await new FakeGithub({ server, login: 'tester' }).install(o)
  await openApp(o)
  await connectFake(o, 'tester')
  await o.goto('/')
  await spaceMenu(o, '일반', '새 스페이스')
  const create = o.getByRole('dialog', { name: '새 스페이스' })
  await create.getByLabel('이름').fill('Crew')
  await create.getByRole('switch', { name: '공유 스페이스' }).click()
  await create.getByRole('button', { name: '만들기' }).click()
  const crew = o.locator('.sidebar .space-section', { hasText: 'Crew' })
  await crew.locator('[data-new-page]').click()
  await pickDocument(o)
  await waitForNewPage(o)
  await o.fill('.page-title', '공용 메모')
  await o.locator('.wn-editor').click()
  await o.keyboard.type('shared text')
  const repo = server.repo('tester/webnota-space-crew')!
  await expect.poll(() => repo.files().filter((f) => f.startsWith('data/docs/')).length, { timeout: 20000 }).toBe(1)
  repo.invitations.set(server.nextInvitation++, { login: 'friend', permission: 'push' })

  // friend joins, then leaves
  const friendCtx = await browser.newContext()
  const f = await friendCtx.newPage()
  await new FakeGithub({ server, login: 'friend' }).install(f)
  await openApp(f)
  await connectFake(f, 'friend')
  await f.goto('/')
  await newPageFromSidebar(f) // something of their own stays
  await waitForNewPage(f)
  await spaceMenu(f, '일반', '공유받은 스페이스 추가')
  await f.getByRole('dialog', { name: '공유받은 스페이스' }).getByRole('button', { name: '수락하고 추가' }).click()
  const fcrew = f.locator('.sidebar .space-section', { hasText: 'Crew' })
  await expect(fcrew.locator('.tree-row', { hasText: '공용 메모' })).toBeVisible({ timeout: 20000 })
  expect((await spaceDbs(f)).length).toBeGreaterThan(0)
  await spaceMenu(f, 'Crew', '스페이스 나가기')
  const leave = f.getByRole('dialog', { name: '스페이스 나가기' })
  await expect(leave).toContainText('이 기기에 있는 사본이 지워지고')
  await leave.getByRole('button', { name: '나가기' }).click()
  await expect(fcrew).toHaveCount(0)
  await expect.poll(() => spaceDbs(f)).toEqual([])
  expect(repo.collaborators.has('friend')).toBe(false)
  await f.reload()
  await expect(f.locator('.sidebar .space-section', { hasText: 'Crew' })).toHaveCount(0)

  // owner deletes it: archive by default
  await spaceMenu(o, 'Crew', '스페이스 삭제')
  const del = o.getByRole('dialog', { name: '공유 스페이스 삭제' })
  await expect(del.getByRole('radio', { name: /저장소 보관/ })).toBeChecked()
  await del.getByRole('button', { name: '삭제' }).click()
  await expect(crew).toHaveCount(0)
  expect(repo.archived).toBe(true)
  await expect.poll(() => spaceDbs(o)).toEqual([])
  await ownerCtx.close()
  await friendCtx.close()
})
