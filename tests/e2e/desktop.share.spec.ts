import { expect, test } from '@playwright/test'
import { failOnConsoleErrors, newPageFromSidebar, openApp, waitForNewPage } from './helpers'
import { connectFake, FakeGithub } from './fakeGithub'

test('share button: a personal page goes into a new shared space, then invite from the same panel (SH-01, M9-09)', async ({
  page,
}) => {
  test.setTimeout(90_000)
  const check = failOnConsoleErrors(page, [/status of 404/])
  const gh = new FakeGithub()
  await gh.install(page)
  await openApp(page)

  // not connected: the panel says how to share
  await newPageFromSidebar(page)
  await waitForNewPage(page)
  await page.fill('.page-title', '여행 계획')
  await page.locator('[data-share-button]').click()
  const panel = page.locator('[data-share-panel]')
  await expect(panel).toContainText('나만 볼 수 있는 페이지')
  await expect(panel).toContainText('GitHub에 연결하면')
  // export tab
  await panel.getByRole('radio', { name: '내보내기' }).click()
  await expect(panel.getByRole('button', { name: /Markdown/ })).toBeVisible()
  await page.keyboard.press('Escape')

  await connectFake(page)
  await page.goto('/')
  await page.locator('.sidebar .tree-row', { hasText: '여행 계획' }).locator('.tree-link').click()
  await page.locator('[data-share-button]').click()
  await expect(panel.getByLabel('새 공유 스페이스')).toHaveValue('여행 계획')
  await panel.getByLabel('새 공유 스페이스').fill('Trip')
  await panel.getByRole('button', { name: '만들고 옮기기' }).click()
  await expect(panel).toContainText('공유 스페이스 ‘Trip’의 멤버가', { timeout: 20000 })
  await expect(
    page.locator('.sidebar .space-section', { hasText: 'Trip' }).locator('.tree-row', { hasText: '여행 계획' }),
  ).toBeVisible()

  // invite right there
  const members = panel.locator('[data-space-members]')
  await members.getByLabel('GitHub 사용자 이름').fill('friend')
  await members.getByRole('button', { name: '초대' }).click()
  await expect(members).toContainText('초대 대기 중')
  expect([...gh.server.repo('tester/webnota-space-trip')!.invitations.values()].map((i) => i.login)).toEqual(['friend'])

  // the page is in the space's repository
  const repo = gh.server.repo('tester/webnota-space-trip')!
  await expect.poll(() => repo.files().filter((f) => f.startsWith('data/docs/')).length, { timeout: 20000 }).toBe(1)
  check()
})
