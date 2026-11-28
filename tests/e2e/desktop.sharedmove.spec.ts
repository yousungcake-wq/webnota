import { expect, test, type Page } from '@playwright/test'
import { dbLive, newPageFromSidebar, openApp, openQaDatabase, reload, waitForNewPage } from './helpers'
import { connectFake, FakeGithub, FakeServer } from './fakeGithub'
import { pasteOrDropImage } from './media'

const pageId = (page: Page) => new URL(page.url()).hash.split('/').pop()!.split('?')[0]!
const openMove = async (page: Page) => {
  await page.locator('.topbar').getByRole('button', { name: '더보기' }).click()
  await page.getByRole('menuitem', { name: '이동', exact: true }).click()
  return page.getByRole('dialog', { name: /이동/ })
}

test('moving a personal page (subpage, image) into a shared space copies it there, then removes it from home (M9-08, SH-00)', async ({
  browser,
}) => {
  test.setTimeout(120_000)
  const server = new FakeServer()
  const ownerCtx = await browser.newContext()
  const owner = await ownerCtx.newPage()
  const gh = new FakeGithub({ server, login: 'tester' })
  await gh.install(owner)
  await openApp(owner)
  await connectFake(owner, 'tester')
  await owner.goto('/')

  // personal page with text, an image and a subpage, synced home
  await newPageFromSidebar(owner)
  await waitForNewPage(owner)
  await owner.fill('.page-title', '기획안')
  await owner.locator('.wn-editor').click()
  await owner.keyboard.type('plan-body')
  await pasteOrDropImage(owner, 'paste')
  await expect(owner.locator('.wn-editor img')).toBeVisible()
  const planId = pageId(owner)
  await newPageFromSidebar(owner)
  await waitForNewPage(owner)
  await owner.fill('.page-title', '세부')
  const subId = pageId(owner)
  let dialog = await openMove(owner)
  await dialog.getByRole('option', { name: '기획안' }).click()
  const home = server.repo('tester/webnota-data')!
  await expect
    .poll(() => home.files().filter((f) => f.includes(planId) || f.startsWith('files/')).length, {
      timeout: 20000,
    })
    .toBe(2)

  // a shared space
  await owner.locator('.sidebar .space-head').first().hover()
  await owner.locator('.sidebar .space-head').first().getByRole('button', { name: '스페이스 설정' }).click()
  await owner.getByRole('menuitem', { name: '새 스페이스' }).click()
  const create = owner.getByRole('dialog', { name: '새 스페이스' })
  await create.getByLabel('이름').fill('Crew')
  await create.getByRole('switch', { name: '공유 스페이스' }).click()
  await create.getByRole('button', { name: '만들기' }).click()
  await expect(owner.locator('.sidebar .space-section', { hasText: 'Crew' })).toBeVisible()

  // move 기획안 (with 세부) there: confirmed copy
  await owner.locator('.sidebar .tree-row', { hasText: '기획안' }).locator('.tree-link').click()
  dialog = await openMove(owner)
  await dialog.getByRole('option', { name: 'Crew' }).click()
  const confirm = owner.getByRole('alertdialog', { name: '다른 스페이스로 옮기기' })
  await expect(confirm).toContainText('멤버 모두가 보고 편집할 수 있습니다')
  await confirm.getByRole('button', { name: '옮기기' }).click()
  await expect(owner.getByText('‘기획안’을(를) ‘Crew’로 옮겼습니다')).toBeVisible()
  const crew = owner.locator('.sidebar .space-section', { hasText: 'Crew' })
  await expect(crew.locator('.tree-row', { hasText: '기획안' })).toBeVisible()
  await expect(owner.locator('.sidebar .tree-row', { hasText: '기획안' })).toHaveCount(1)

  const repo = server.repo('tester/webnota-space-crew')!
  await expect
    .poll(() => repo.files().filter((f) => f.startsWith('data/docs/') || f.startsWith('files/')).length, {
      timeout: 30000,
    })
    .toBe(3)
  expect(repo.files()).toContain(`data/docs/${planId}.yjs`)
  expect(repo.files()).toContain(`data/docs/${subId}.yjs`)
  // the old copy leaves home once the copy is pushed
  await expect
    .poll(() => home.files().filter((f) => f.includes(planId) || f.includes(subId)).length, { timeout: 30000 })
    .toBe(0)

  // the page still opens, now from the space (text and image)
  await owner.reload()
  await crew.locator('.tree-row', { hasText: '기획안' }).locator('.tree-link').click()
  await expect(owner.locator('.wn-editor')).toContainText('plan-body')
  await expect
    .poll(() => owner.locator('.wn-editor img').evaluate((i: HTMLImageElement) => i.naturalWidth), { timeout: 15000 })
    .toBeGreaterThan(0)

  // a member sees it all
  repo.invitations.set(server.nextInvitation++, { login: 'friend', permission: 'push' })
  const friendCtx = await browser.newContext()
  const friend = await friendCtx.newPage()
  await new FakeGithub({ server, login: 'friend' }).install(friend)
  await openApp(friend)
  await connectFake(friend, 'friend')
  await friend.goto('/')
  await friend.locator('.sidebar .space-head').first().hover()
  await friend.locator('.sidebar .space-head').first().getByRole('button', { name: '스페이스 설정' }).click()
  await friend.getByRole('menuitem', { name: '공유받은 스페이스 추가' }).click()
  await friend.getByRole('dialog', { name: '공유받은 스페이스' }).getByRole('button', { name: '수락하고 추가' }).click()
  const fcrew = friend.locator('.sidebar .space-section', { hasText: 'Crew' })
  await fcrew.locator('.tree-row', { hasText: '기획안' }).locator('.tree-link').click({ timeout: 20000 })
  await expect(friend.locator('.wn-editor')).toContainText('plan-body', { timeout: 15000 })
  await expect
    .poll(() => friend.locator('.wn-editor img').evaluate((i: HTMLImageElement) => i.naturalWidth), { timeout: 15000 })
    .toBeGreaterThan(0)
  await ownerCtx.close()
  await friendCtx.close()
})

test('moving a database page (schema, row shards) into a shared space (M9-08)', async ({ page }) => {
  test.setTimeout(90_000)
  const gh = new FakeGithub()
  await gh.install(page)
  await openQaDatabase(page)
  await connectFake(page)
  await page.goto('/')
  await page.locator('.sidebar .space-head').first().hover()
  await page.locator('.sidebar .space-head').first().getByRole('button', { name: '스페이스 설정' }).click()
  await page.getByRole('menuitem', { name: '새 스페이스' }).click()
  const create = page.getByRole('dialog', { name: '새 스페이스' })
  await create.getByLabel('이름').fill('Crew')
  await create.getByRole('switch', { name: '공유 스페이스' }).click()
  await create.getByRole('button', { name: '만들기' }).click()
  await page.locator('.sidebar .tree-row', { hasText: 'QA database' }).locator('.tree-link').click()
  await dbLive(page)
  const dialog = await openMove(page)
  await dialog.getByRole('option', { name: 'Crew' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: '옮기기' }).click()
  const crew = page.locator('.sidebar .space-section', { hasText: 'Crew' })
  await expect(crew.locator('.tree-row', { hasText: 'QA database' })).toBeVisible()
  const repo = gh.server.repo('tester/webnota-space-crew')!
  await expect
    .poll(() => repo.files().filter((f) => f.startsWith('data/dbs/')).length, { timeout: 30000 })
    .toBeGreaterThanOrEqual(2)
  expect(repo.files().some((f) => /data\/dbs\/[^/]+\/schema\.yjs$/.test(f))).toBe(true)
  await expect.poll(() => gh.files().filter((f) => f.startsWith('data/dbs/')).length, { timeout: 30000 }).toBe(0)
  await reload(page)
  await crew.locator('.tree-row', { hasText: 'QA database' }).locator('.tree-link').click()
  await dbLive(page)
  await expect(page.locator('.dbg-row')).not.toHaveCount(0)
})
