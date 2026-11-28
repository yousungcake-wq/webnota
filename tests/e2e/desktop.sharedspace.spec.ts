import { expect, test } from '@playwright/test'
import { failOnConsoleErrors, openApp, pickDocument, reload, waitForNewPage } from './helpers'
import { connectFake, FakeGithub } from './fakeGithub'

test('a shared space gets its own repository; its pages sync there and not home (M9-03, SY-08)', async ({ page }) => {
  // checking that a repository name is free is a 404 by design
  const check = failOnConsoleErrors(page, [/status of 404/])
  const gh = new FakeGithub()
  await gh.install(page)
  await openApp(page)
  await connectFake(page)
  await page.goto('/')
  await expect(page.locator('.sidebar .space-section').first()).toBeVisible()

  // new space → "shared space"
  await page.locator('.sidebar .space-head').first().hover()
  await page.locator('.sidebar .space-head').first().getByRole('button', { name: '스페이스 설정' }).click()
  await page.getByRole('menuitem', { name: '새 스페이스' }).click()
  const dialog = page.getByRole('dialog', { name: '새 스페이스' })
  await dialog.getByLabel('이름').fill('Team Notes')
  await dialog.getByRole('switch', { name: '공유 스페이스' }).click()
  await dialog.getByRole('button', { name: '만들기' }).click()
  await expect(dialog).toHaveCount(0)
  const team = page.locator('.sidebar .space-section', { hasText: 'Team Notes' })
  await expect(team.locator('.space-shared')).toBeVisible()
  const repo = () => gh.server.repo('tester/webnota-space-team-notes')
  expect(repo()).toBeTruthy()

  // a page in it
  await team.locator('[data-new-page]').click()
  await pickDocument(page)
  await waitForNewPage(page)
  await page.fill('.page-title', '함께 쓰는 문서')
  await page.locator('.wn-editor').click()
  await page.keyboard.type('shared-body-91x')
  const id = page.url().match(/\/v\/([^/]+)/)![1]!

  await expect.poll(() => repo()!.files(), { timeout: 20000 }).toContain(`data/docs/${id}.yjs`)
  expect(repo()!.files()).toContain('data/space.yjs')
  // the home repository has the link, not the page
  await expect.poll(() => gh.files(), { timeout: 20000 }).toContain('data/workspace.yjs')
  expect(gh.files()).not.toContain(`data/docs/${id}.yjs`)

  // still there after a reload (its own local namespace)
  await reload(page)
  await expect(page.locator('.page-title')).toHaveValue('함께 쓰는 문서')
  await expect(page.locator('.wn-editor')).toContainText('shared-body-91x')
  await expect(page.locator('.sidebar .space-section', { hasText: 'Team Notes' }).locator('.tree-row')).toHaveCount(1)
  check()
})

test('members: the owner sees themself, invites by GitHub name, cancels an invitation (M9-04)', async ({ page }) => {
  const check = failOnConsoleErrors(page, [/status of 404/])
  const gh = new FakeGithub()
  await gh.install(page)
  await openApp(page)
  await connectFake(page)
  await page.goto('/')
  await page.locator('.sidebar .space-head').first().hover()
  await page.locator('.sidebar .space-head').first().getByRole('button', { name: '스페이스 설정' }).click()
  await page.getByRole('menuitem', { name: '새 스페이스' }).click()
  const create = page.getByRole('dialog', { name: '새 스페이스' })
  await create.getByLabel('이름').fill('Crew')
  await create.getByRole('switch', { name: '공유 스페이스' }).click()
  await create.getByRole('button', { name: '만들기' }).click()
  const head = page.locator('.sidebar .space-section', { hasText: 'Crew' }).locator('.space-head')
  await head.hover()
  await head.getByRole('button', { name: '스페이스 설정' }).click()
  await page.getByRole('menuitem', { name: '스페이스 설정' }).click()
  const members = page.locator('[data-space-members]')
  await expect(members).toContainText('@tester')
  await expect(members).toContainText('소유자')
  await members.getByLabel('GitHub 사용자 이름').fill('friend')
  await members.getByRole('button', { name: '초대' }).click()
  await expect(members).toContainText('@friend')
  await expect(members).toContainText('초대 대기 중')
  const repo = gh.server.repo('tester/webnota-space-crew')!
  expect([...repo.invitations.values()].map((i) => i.login)).toEqual(['friend'])
  await members.getByRole('button', { name: '@friend 초대 취소' }).click()
  await expect(members).not.toContainText('@friend')
  expect(repo.invitations.size).toBe(0)
  check()
})
