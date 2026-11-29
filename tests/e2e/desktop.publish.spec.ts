import { expect, test } from '@playwright/test'
import { newPageFromSidebar, openApp, waitForNewPage } from './helpers'
import { connectFake, FakeGithub } from './fakeGithub'
import { pasteOrDropImage } from './media'

test('publish a page with a sub-page and an image, update, list in Settings, unpublish (M9-14, SH-03)', async ({
  page,
}) => {
  test.setTimeout(90_000)
  const gh = new FakeGithub()
  await gh.install(page)
  await openApp(page)
  await connectFake(page)
  await page.goto('/')
  await newPageFromSidebar(page)
  await waitForNewPage(page)
  await page.fill('.page-title', 'Travel Notes')
  await page.locator('.wn-editor').click()
  await page.keyboard.type('hello web')
  await pasteOrDropImage(page, 'paste')
  await expect(page.locator('.wn-editor img')).toBeVisible()
  // a sub-page (through the slash menu's sub-page block, linked from the page)
  await page.keyboard.press('Enter')
  await page.keyboard.type('/하위')
  await page.keyboard.press('Enter')
  await waitForNewPage(page)
  await page.fill('.page-title', 'Day One')
  await page.goBack()
  await expect(page.locator('.page-title')).toHaveValue('Travel Notes')

  await page.locator('[data-share-button]').click()
  const panel = page.locator('[data-share-panel]')
  await panel.getByRole('radio', { name: '게시' }).click()
  await expect(panel).toContainText('누구나 주소로 볼 수')
  await expect(panel.getByLabel('주소 이름')).toHaveValue('travel-notes')
  await panel.getByLabel('하위 페이지도 게시').check()
  await panel.getByRole('button', { name: '웹에 게시' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: '웹에 게시' }).click()
  await expect(panel.locator('[data-published-url]')).toHaveText(
    'https://tester.github.io/webnota-sites/p/travel-notes/',
    { timeout: 20000 },
  )

  const site = gh.server.repo('tester/webnota-sites')!
  expect(site.isPrivate).toBe(false)
  expect(site.pages).toBe(true)
  const html = site.read('p/travel-notes/index.html')!
  expect(html).toContain('Travel Notes')
  expect(html).toContain('hello web')
  expect(html).toMatch(/src="\.\.\/\.\.\/files\/[0-9a-f]+\.png"/)
  expect(site.files().filter((f) => f.startsWith('files/'))).toHaveLength(1)
  const sub = site.files().find((f) => /^p\/travel-notes\/[^/]+-day-one\/index\.html$/.test(f))!
  expect(sub).toBeTruthy()
  expect(site.read(sub)).toContain('Day One')
  expect(html).toContain(`href="../../${sub.replace('index.html', '')}"`)
  expect(JSON.parse(site.read('sites.json')!).pages[0]).toMatchObject({ slug: 'travel-notes', withChildren: true })
  expect(site.read('index.html')).toContain('href="p/travel-notes/"')

  // update after an edit
  await page.keyboard.press('Escape')
  await page.locator('.wn-editor p').first().click()
  await page.keyboard.press('End')
  await page.keyboard.type(' again')
  await page.locator('[data-share-button]').click()
  await panel.getByRole('radio', { name: '게시' }).click()
  await panel.getByRole('button', { name: '업데이트' }).click()
  await expect.poll(() => site.read('p/travel-notes/index.html')).toContain('hello web again')
  await page.keyboard.press('Escape')

  // Settings → Sites lists it; unpublish from there
  await page.goto('/#/settings')
  const sites = page.locator('[data-sites]')
  await sites.locator('summary').click()
  await expect(sites.getByRole('link', { name: 'Travel Notes' })).toHaveAttribute(
    'href',
    'https://tester.github.io/webnota-sites/p/travel-notes/',
  )
  await sites.getByRole('button', { name: '게시 취소' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: '게시 취소' }).click()
  await expect(sites).toContainText('게시한 페이지가 없습니다')
  expect(site.files().filter((f) => f.startsWith('p/') || f.startsWith('files/'))).toEqual([])
})

test('published pages update themselves after edits, unless turned off (feedback 3-4)', async ({ page }) => {
  test.setTimeout(90_000)
  const gh = new FakeGithub()
  await gh.install(page)
  await page.addInitScript(() => localStorage.setItem('webnota:test-autopublish-ms', '1500'))
  await openApp(page)
  await connectFake(page)
  await page.goto('/')
  await newPageFromSidebar(page)
  await waitForNewPage(page)
  await page.fill('.page-title', 'Live Page')
  await page.locator('.wn-editor').click()
  await page.keyboard.type('first words')
  await page.locator('[data-share-button]').click()
  const panel = page.locator('[data-share-panel]')
  await panel.getByRole('radio', { name: '게시' }).click()
  await expect(panel.getByLabel(/고치면 자동으로 업데이트/)).toBeChecked()
  await panel.getByRole('button', { name: '웹에 게시' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: '웹에 게시' }).click()
  await expect(panel.locator('[data-published-url]')).toBeVisible({ timeout: 20000 })
  await page.keyboard.press('Escape')
  const site = () => gh.server.repo('tester/webnota-sites')!.read('p/live-page/index.html') ?? ''

  // an edit: no "update" button press
  await page.locator('.wn-editor p').first().click()
  await page.keyboard.press('End')
  await page.keyboard.type(' and more')
  await expect.poll(site, { timeout: 20000 }).toContain('first words and more')

  // turned off: edits stay on the device
  await page.locator('[data-share-button]').click()
  await panel.getByRole('radio', { name: '게시' }).click()
  await panel.getByLabel(/고치면 자동으로 업데이트/).uncheck()
  await expect
    .poll(() => JSON.parse(gh.server.repo('tester/webnota-sites')!.read('sites.json')!).pages[0].autoUpdate)
    .toBe(false)
  await page.keyboard.press('Escape')
  await page.locator('.wn-editor p').first().click()
  await page.keyboard.press('End')
  await page.keyboard.type(' secret')
  await page.waitForTimeout(5000)
  expect(site()).not.toContain('secret')
})
