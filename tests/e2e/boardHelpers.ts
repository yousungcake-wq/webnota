import { expect, type Page } from '@playwright/test'
import { openApp } from './helpers'
import { connectFake, FakeGithub } from './fakeGithub'

/** A shared space with its board turned on; returns the board's sidebar row. */
export async function sharedSpaceWithBoard(page: Page, name = 'Crew') {
  const gh = new FakeGithub()
  await gh.install(page)
  await openApp(page)
  await connectFake(page)
  await page.goto('/')
  await page.locator('.sidebar .space-head').first().hover()
  await page.locator('.sidebar .space-head').first().getByRole('button', { name: '스페이스 설정' }).click()
  await page.getByRole('menuitem', { name: '새 스페이스' }).click()
  const create = page.getByRole('dialog', { name: '새 스페이스' })
  await create.getByLabel('이름').fill(name)
  await create.getByRole('switch', { name: '공유 스페이스' }).click()
  await create.getByRole('button', { name: '만들기' }).click()
  const section = page.locator('.sidebar .space-section', { hasText: name })
  const head = section.locator('.space-head')
  await head.hover()
  await head.getByRole('button', { name: '스페이스 설정' }).click()
  await page.getByRole('menuitem', { name: '스페이스 설정' }).click()
  const dialog = page.getByRole('dialog', { name: '스페이스 설정' })
  await dialog.getByRole('switch', { name: '게시판 사용' }).click()
  await dialog.getByRole('button', { name: '취소' }).click()
  return { gh, section, row: section.locator('.tree-row', { hasText: '게시판' }) }
}

/** "Write" on the open board → title and body in the composer → "Post"; lands on the post. */
export async function writePost(page: Page, title: string, body: string) {
  await page.locator('[data-board-write]').click()
  const t = page.locator('[data-post-title]')
  await expect(t).toBeEnabled()
  await t.fill(title)
  await page.locator('.bd-compose .ProseMirror').click()
  await page.keyboard.type(body)
  await page.locator('[data-post-publish]').click()
  await expect(page.locator('[data-post-compose]')).toHaveCount(0)
  await expect(page.locator('[data-post-info]')).toBeVisible()
  await expect(page.locator('.page-title')).toHaveValue(title)
}
