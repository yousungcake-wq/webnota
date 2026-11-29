import { expect, test } from '@playwright/test'
import { failOnConsoleErrors, newPageFromSidebar, openApp, pickDocument, waitForNewPage } from './helpers'
import { connectFake, FakeGithub, FakeServer } from './fakeGithub'
import { pasteOrDropImage } from './media'

test('two accounts: invite → accept and add → both edit the shared page; personal pages stay private (M9-05, M9-13)', async ({
  browser,
}) => {
  test.setTimeout(120_000)
  const server = new FakeServer()
  const ownerCtx = await browser.newContext()
  const friendCtx = await browser.newContext()
  const owner = await ownerCtx.newPage()
  const friend = await friendCtx.newPage()
  const ownerErrors = failOnConsoleErrors(owner, [/status of 404/])
  const friendErrors = failOnConsoleErrors(friend, [/status of 404/])
  await new FakeGithub({ server, login: 'tester' }).install(owner)
  await new FakeGithub({ server, login: 'friend' }).install(friend)

  // owner: shared space with a page, invite friend
  await openApp(owner)
  await connectFake(owner, 'tester')
  await owner.goto('/')
  await owner.locator('.sidebar .space-head').first().hover()
  await owner.locator('.sidebar .space-head').first().getByRole('button', { name: '스페이스 설정' }).click()
  await owner.getByRole('menuitem', { name: '새 스페이스' }).click()
  const create = owner.getByRole('dialog', { name: '새 스페이스' })
  await create.getByLabel('이름').fill('Crew')
  await create.getByRole('switch', { name: '공유 스페이스' }).click()
  await create.getByRole('button', { name: '만들기' }).click()
  const crew = owner.locator('.sidebar .space-section', { hasText: 'Crew' })
  await crew.locator('[data-new-page]').click()
  await pickDocument(owner)
  await waitForNewPage(owner)
  await owner.fill('.page-title', '회의록')
  await owner.locator('.wn-editor').click()
  await owner.keyboard.type('owner-line')
  const repo = server.repo('tester/webnota-space-crew')!
  // an image on a shared page goes to the space's repository only (M9-08)
  await pasteOrDropImage(owner, 'paste')
  await expect(owner.locator('.wn-editor img')).toBeVisible()
  await expect.poll(() => repo.files().filter((f) => f.startsWith('files/')).length, { timeout: 20000 }).toBe(1)
  expect(
    server
      .repo('tester/webnota-data')!
      .files()
      .filter((f) => f.startsWith('files/')),
  ).toEqual([])
  await expect.poll(() => repo.files().filter((f) => f.startsWith('data/docs/')).length, { timeout: 20000 }).toBe(1)
  await crew.locator('.space-head').hover()
  await crew.locator('.space-head').getByRole('button', { name: '스페이스 설정' }).click()
  await owner.getByRole('menuitem', { name: '스페이스 설정' }).click()
  const members = owner.locator('[data-space-members]')
  await members.getByLabel('상대의 계정 아이디').fill('friend')
  await members.getByRole('button', { name: '초대' }).click()
  await expect(members).toContainText('수락 기다리는 중')
  await owner.keyboard.press('Escape')

  // friend: own private page, then accept and add the shared space
  await openApp(friend)
  await connectFake(friend, 'friend')
  await friend.goto('/')
  await newPageFromSidebar(friend)
  await waitForNewPage(friend)
  await friend.fill('.page-title', '친구 개인 메모')
  // shared with me: the space appears by itself (feedback 3-1b), no menu
  const friendCrew = friend.locator('.sidebar .space-section', { hasText: 'Crew' })
  await expect(friendCrew.locator('.tree-row', { hasText: '회의록' })).toBeVisible({ timeout: 20000 })
  await friendCrew.locator('.tree-row', { hasText: '회의록' }).locator('.tree-link').click()
  await expect(friend.locator('.wn-editor')).toContainText('owner-line', { timeout: 20000 })
  // the friend's device downloads it from the space's repository
  await expect
    .poll(() => friend.locator('.wn-editor img').evaluate((i: HTMLImageElement) => i.naturalWidth), { timeout: 20000 })
    .toBeGreaterThan(0)

  // friend edits; owner gets it on its own within seconds (fast sync, M9-07: push 1.5 s
  // after typing stops, pull every 5 s while a shared page is open) — no sync button
  await friend.locator('.wn-editor p').last().click()
  await friend.keyboard.press('End')
  await friend.keyboard.type(' friend-edit')
  await expect(owner.locator('.wn-editor')).toContainText('friend-edit', { timeout: 15000 })
  // and back
  await owner.locator('.wn-editor p').last().click()
  await owner.keyboard.press('End')
  await owner.keyboard.type(' owner-reply')
  await expect(friend.locator('.wn-editor')).toContainText('owner-reply', { timeout: 15000 })
  // now both are active: the next edit shows within a few seconds (2 s pulls, M9-10)
  const t0 = Date.now()
  await friend.keyboard.type(' quick')
  await expect(owner.locator('.wn-editor')).toContainText('quick', { timeout: 8000 })
  expect(Date.now() - t0).toBeLessThan(8000)
  // who is working here: the friend's initial on the owner's page, a dot by the space (M9-11)
  const people = owner.locator('[data-collab-people]')
  await expect(people.locator('.collab-person')).toHaveText(['F'])
  await expect(people.locator('.collab-person')).toHaveAttribute('title', /@friend · /)
  await expect(
    owner.locator('.sidebar .space-section', { hasText: 'Crew' }).locator('[data-space-active]'),
  ).toBeVisible()

  // personal pages stay private
  await expect(owner.locator('.sidebar')).not.toContainText('친구 개인 메모')
  expect(repo.files().join()).not.toContain('workspace.yjs')
  ownerErrors()
  friendErrors()
  await ownerCtx.close()
  await friendCtx.close()
})

test('an empty shared space can be added right after it is created (M9-06)', async ({ browser }) => {
  test.setTimeout(90_000)
  const server = new FakeServer()
  const ownerCtx = await browser.newContext()
  const friendCtx = await browser.newContext()
  const owner = await ownerCtx.newPage()
  const friend = await friendCtx.newPage()
  await new FakeGithub({ server, login: 'tester' }).install(owner)
  await new FakeGithub({ server, login: 'friend' }).install(friend)
  await openApp(owner)
  await connectFake(owner, 'tester')
  await owner.goto('/')
  await owner.locator('.sidebar .space-head').first().hover()
  await owner.locator('.sidebar .space-head').first().getByRole('button', { name: '스페이스 설정' }).click()
  await owner.getByRole('menuitem', { name: '새 스페이스' }).click()
  const create = owner.getByRole('dialog', { name: '새 스페이스' })
  await create.getByLabel('이름').fill('Empty')
  await create.getByRole('switch', { name: '공유 스페이스' }).click()
  await create.getByRole('button', { name: '만들기' }).click()
  await expect(owner.locator('.sidebar .space-section', { hasText: 'Empty' })).toBeVisible()
  // the space document is in the repository as soon as it exists, before any sync
  const repo = server.repo('tester/webnota-space-empty')!
  expect(repo.files()).toContain('data/space.yjs')
  repo.invitations.set(server.nextInvitation++, { login: 'friend', permission: 'push' })

  await openApp(friend)
  await connectFake(friend, 'friend')
  await friend.goto('/')
  // shared with me: the space appears by itself (feedback 3-1b), no menu
  await expect(friend.locator('.sidebar .space-section', { hasText: 'Empty' })).toBeVisible({ timeout: 20000 })
  await ownerCtx.close()
  await friendCtx.close()
})

test('invited by ID, invitation accepted outside the app: the space still appears by itself (feedback 3-1b)', async ({
  browser,
}) => {
  test.setTimeout(90_000)
  const server = new FakeServer()
  server.invitationsHidden = true
  const ownerCtx = await browser.newContext()
  const owner = await ownerCtx.newPage()
  await new FakeGithub({ server, login: 'tester' }).install(owner)
  await openApp(owner)
  await connectFake(owner, 'tester')
  await owner.goto('/')
  await owner.locator('.sidebar .space-head').first().hover()
  await owner.locator('.sidebar .space-head').first().getByRole('button', { name: '스페이스 설정' }).click()
  await owner.getByRole('menuitem', { name: '새 스페이스' }).click()
  const create = owner.getByRole('dialog', { name: '새 스페이스' })
  await create.getByLabel('이름').fill('Book club')
  await create.getByRole('switch', { name: '공유 스페이스' }).click()
  await create.getByRole('button', { name: '만들기' }).click()
  await expect(owner.locator('.sidebar .space-section', { hasText: 'Book club' })).toBeVisible()
  const repo = 'tester/webnota-space-book-club'
  server.repo(repo)!.invitations.set(server.nextInvitation++, { login: 'friend', permission: 'push' })

  const friendCtx = await browser.newContext()
  const friend = await friendCtx.newPage()
  await new FakeGithub({ server, login: 'friend' }).install(friend)
  await openApp(friend)
  await connectFake(friend, 'friend')
  await friend.goto('/')
  await expect(friend.locator('.sidebar .space-section', { hasText: 'Book club' })).toHaveCount(0)
  server.acceptByHand('friend', repo) // from GitHub's own notice
  await friend.reload()
  await expect(friend.locator('.sidebar .space-section', { hasText: 'Book club' })).toBeVisible({ timeout: 20000 })
  await ownerCtx.close()
  await friendCtx.close()
})
