import { expect, test, type Page } from '@playwright/test'
import { openApp, pickDocument, waitForNewPage } from './helpers'
import { connectFake, FakeGithub, FakeServer } from './fakeGithub'

/**
 * M9-17 performance: GitHub calls of an idle sync round with home + 2 shared spaces, and
 * how long an edit takes to show on the other person's screen while working together.
 * Numbers are printed for docs/spec/10-performance.md; the asserts are loose budgets.
 */
async function newShared(page: Page, name: string) {
  await page.locator('.sidebar .space-head').first().hover()
  await page.locator('.sidebar .space-head').first().getByRole('button', { name: '스페이스 설정' }).click()
  await page.getByRole('menuitem', { name: '새 스페이스' }).click()
  const create = page.getByRole('dialog', { name: '새 스페이스' })
  await create.getByLabel('이름').fill(name)
  await create.getByRole('switch', { name: '공유 스페이스' }).click()
  await create.getByRole('button', { name: '만들기' }).click()
  await expect(page.locator('.sidebar .space-section', { hasText: name })).toBeVisible()
}

test('sync cost with 3 repositories and edit latency between two people (M9-17)', async ({ browser }) => {
  test.setTimeout(150_000)
  const server = new FakeServer()
  const ctx = await browser.newContext()
  const o = await ctx.newPage()
  await new FakeGithub({ server, login: 'tester' }).install(o)
  await openApp(o)
  await connectFake(o, 'tester')
  await o.goto('/')
  await newShared(o, 'Alpha')
  await newShared(o, 'Beta')
  const alpha = o.locator('.sidebar .space-section', { hasText: 'Alpha' })
  await alpha.locator('[data-new-page]').click()
  await pickDocument(o)
  await waitForNewPage(o)
  await o.locator('.wn-editor').click()
  await o.keyboard.type('start')
  const repo = server.repo('tester/webnota-space-alpha')!
  await expect.poll(() => repo.files().some((f) => f.startsWith('data/docs/')), { timeout: 20000 }).toBe(true)
  await o.waitForTimeout(3000) // settle

  // an idle round: count GitHub requests
  let calls = 0
  let last = 0
  o.on('request', (r) => {
    if (!r.url().startsWith('https://api.github.com/')) return
    calls++
    last = Date.now()
  })
  const t0 = Date.now()
  await o.locator('.sidebar .sync-badge').first().click()
  // the round is over when no request came for a second
  await expect.poll(() => calls > 0 && Date.now() - last > 1000, { timeout: 10000 }).toBe(true)
  const idleMs = last - t0
  console.log(`[perf] idle sync round, 3 repositories: ${calls} GitHub requests, ${idleMs} ms`)
  expect(calls).toBeLessThanOrEqual(14)

  // two people on one page: edit → other screen
  repo.invitations.set(server.nextInvitation++, { login: 'friend', permission: 'push' })
  const fctx = await browser.newContext()
  const f = await fctx.newPage()
  await new FakeGithub({ server, login: 'friend' }).install(f)
  await openApp(f)
  await connectFake(f, 'friend')
  await f.goto('/')
  await f.locator('.sidebar .space-head').first().hover()
  await f.locator('.sidebar .space-head').first().getByRole('button', { name: '스페이스 설정' }).click()
  await f.getByRole('menuitem', { name: '공유받은 스페이스 추가' }).click()
  await f.getByRole('dialog', { name: '공유받은 스페이스' }).getByRole('button', { name: '수락하고 추가' }).click()
  const fa = f.locator('.sidebar .space-section', { hasText: 'Alpha' })
  await fa.locator('.tree-link').first().click({ timeout: 20000 })
  await expect(f.locator('.wn-editor')).toContainText('start', { timeout: 20000 })

  const lat: number[] = []
  for (const [from, to, word] of [
    [f, o, 'one'],
    [o, f, 'two'],
    [f, o, 'three'],
  ] as const) {
    await from.locator('.wn-editor p').last().click()
    await from.keyboard.press('End')
    const s = Date.now()
    await from.keyboard.type(` ${word}`)
    await expect(to.locator('.wn-editor')).toContainText(word, { timeout: 15000 })
    lat.push(Date.now() - s)
  }
  console.log(`[perf] edit → other person: ${lat.join(' / ')} ms (first is before "working together")`)
  expect(Math.max(...lat.slice(1))).toBeLessThan(8000)
  await ctx.close()
  await fctx.close()
})
