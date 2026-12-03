import { expect, test, type Page } from '@playwright/test'
import { failOnConsoleErrors, openApp } from './helpers'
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

test('a shared space board: turned on at the top, posts listed newest first and kept out of the sidebar, empty posts dropped (BD-01~03, R6-02)', async ({
  page,
}) => {
  const check = failOnConsoleErrors(page, [/status of 404/])
  const { section, row } = await sharedSpaceWithBoard(page)
  await expect(row).toBeVisible()
  await row.click()
  const board = page.locator('[data-board]')
  await expect(board).toContainText('아직 글이 없어요')

  // write two posts
  for (const title of ['첫 글', '두 번째 글']) {
    await board.locator('[data-board-write]').click()
    await expect(page.locator('.page-title')).toBeFocused()
    await page.fill('.page-title', title)
    await page.locator('.wn-editor').click()
    await page.keyboard.type(`${title} 본문`)
    await row.click()
  }
  const rows = board.locator('.bd-row')
  await expect(rows).toHaveCount(2)
  await expect(rows.first()).toContainText('두 번째 글')
  await expect(rows.first()).toContainText('tester')
  // posts are not sidebar pages
  await expect(section.locator('.tree-row')).toHaveCount(1)

  // a post left empty is not kept
  await board.locator('[data-board-write]').click()
  await expect(page.locator('.page-title')).toBeFocused()
  await row.click()
  await expect(rows).toHaveCount(2)

  // find by title
  await board.getByRole('searchbox').fill('첫')
  await expect(rows).toHaveCount(1)
  check()
})
