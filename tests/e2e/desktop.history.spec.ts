import { expect, test } from '@playwright/test'
import { failOnConsoleErrors, newPageFromSidebar, openApp, waitForNewPage } from './helpers'
import { connectFake, FakeGithub } from './fakeGithub'

test('page history: versions with who and when, preview an older one, restore it (M9-15, SH-05)', async ({ page }) => {
  test.setTimeout(90_000)
  const check = failOnConsoleErrors(page)
  const gh = new FakeGithub()
  await gh.install(page)
  await openApp(page)
  await connectFake(page)
  await page.goto('/')
  await newPageFromSidebar(page)
  await waitForNewPage(page)
  await page.fill('.page-title', '일지')
  await page.locator('.wn-editor').click()
  await page.keyboard.type('first draft')
  const id = new URL(page.url()).hash.split('/').pop()!
  const path = `data/docs/${id}.yjs`
  const versions = () => [...gh.commits.values()].length
  await expect.poll(() => gh.files().includes(path), { timeout: 20000 }).toBe(true)
  const n1 = versions()
  await page.keyboard.press('Enter')
  await page.keyboard.type('second thoughts')
  await expect.poll(versions, { timeout: 20000 }).toBeGreaterThan(n1)

  const openHistory = async () => {
    await page.locator('.topbar').getByRole('button', { name: '더보기' }).click()
    await page.getByRole('menuitem', { name: '기록' }).click()
    return page.locator('[data-history]')
  }
  let history = await openHistory()
  const items = history.locator('[data-version]')
  await expect(items).toHaveCount(2)
  await expect(items.first()).toContainText('@tester')
  await expect(items.first()).toContainText('최신')
  await items.last().click()
  const preview = history.locator('[data-history-preview]')
  await expect(preview).toContainText('first draft')
  await expect(preview).not.toContainText('second thoughts')
  await history.getByRole('button', { name: '이 버전으로 복원' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: '이 버전으로 복원' }).click()
  await expect(page.locator('.wn-editor')).toContainText('first draft')
  await expect(page.locator('.wn-editor')).not.toContainText('second thoughts')

  // the restore is a new version; the one before it is still there
  const n2 = versions()
  await expect.poll(versions, { timeout: 20000 }).toBeGreaterThan(n2)
  history = await openHistory()
  await expect(history.locator('[data-version]')).toHaveCount(3)
  check()
})
