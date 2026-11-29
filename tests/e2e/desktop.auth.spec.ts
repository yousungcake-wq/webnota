import { expect, test } from '@playwright/test'
import { failOnConsoleErrors, openApp } from './helpers'
import { connectFake, FakeGithub } from './fakeGithub'

test('signed in, the account card stays minimal: who, last sync, sync now, sign out (feedback 3-6)', async ({
  page,
}) => {
  const check = failOnConsoleErrors(page)
  const gh = new FakeGithub()
  await gh.install(page)
  await openApp(page)
  await connectFake(page)
  const card = page.locator('.card', { has: page.getByRole('heading', { name: '계정' }) })
  await expect(card).toContainText('tester')
  await expect(card).toContainText('마지막 동기화')
  await expect(card.getByRole('button', { name: '지금 동기화' })).toBeVisible()
  await expect(card.getByRole('button', { name: '로그아웃' })).toBeVisible()
  // no storage words
  await expect(card).not.toContainText('저장소')
  await expect(card).not.toContainText('webnota-data')
  await expect(card).not.toContainText('토큰')
  check()
})
