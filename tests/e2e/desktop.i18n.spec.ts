import { expect, test, type Page } from '@playwright/test'
import { enableDatabase, failOnConsoleErrors } from './helpers'

test.describe('i18n', () => {
  test.use({ locale: 'en-US' })

  test('English browser gets English UI and welcome page; switching to Korean persists', async ({ page }) => {
    const noErrors = failOnConsoleErrors(page)
    await page.goto('/')
    await expect(page.locator('.wn-editor')).toBeVisible()
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await expect(page.locator('.page-title')).toHaveValue('Getting started with tarte.eat')
    await expect(page.locator('.wn-editor')).toContainText('Basics')
    await expect(page.locator('.sidebar')).toContainText('Settings')

    await page.goto('/#/settings')
    await page.getByRole('radio', { name: '한국어' }).click()
    await expect(page.locator('html')).toHaveAttribute('lang', 'ko')
    await expect(page.locator('.view-header h1')).toHaveText('설정')
    await expect(page.getByRole('radio', { name: '한국어' })).toHaveAttribute('aria-checked', 'true')

    // Back to following the browser.
    await page.getByRole('radio', { name: '자동' }).click()
    await expect(page.locator('.view-header h1')).toHaveText('Settings')
    noErrors()
  })

  test('the database speaks English too (lazy db dictionary, M4)', async ({ page }) => {
    const noErrors = failOnConsoleErrors(page)
    await enableDatabase(page)
    await page.goto('/')
    await expect(page.locator('.wn-editor')).toBeVisible()
    await page.click('.sidebar [data-new-page] >> nth=0')
    await page.getByRole('menuitem', { name: 'Grid' }).click()
    await expect(page.getByRole('button', { name: 'Field menu: Name' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'New row' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Filter', exact: true })).toBeVisible()
    noErrors()
  })
})

/** Visible text and labels (aria-label, title, placeholder) holding Hangul, with where they are. */
async function koreanLeft(page: Page) {
  return page.evaluate(() => {
    const hangul = /[가-힣ㄱ-ㆎ]/
    const out: string[] = []
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const el = n.parentElement
      if (!el || !n.textContent || !hangul.test(n.textContent)) continue
      if (el.closest('[hreflang="ko"], [lang="ko"]')) continue // the language picker's own name
      const r = el.getBoundingClientRect()
      if (r.width && r.height)
        out.push(`${el.tagName.toLowerCase()}.${el.className}: ${n.textContent.trim().slice(0, 40)}`)
    }
    for (const el of document.querySelectorAll('[aria-label], [title], [placeholder]'))
      for (const a of ['aria-label', 'title', 'placeholder']) {
        const v = el.getAttribute(a)
        if (v && hangul.test(v) && !el.closest('[lang="ko"]'))
          out.push(`${el.tagName.toLowerCase()}[${a}]: ${v.slice(0, 40)}`)
      }
    return [...new Set(out)]
  })
}

test.describe('English everywhere (M11-05)', () => {
  test.use({ locale: 'en-US' })

  test('no Korean left on the main screens, menus and dialogs', async ({ page }) => {
    test.setTimeout(90_000)
    await enableDatabase(page)
    await page.goto('/')
    await expect(page.locator('.wn-editor')).toBeVisible()
    const seen: Record<string, string[]> = {}
    const look = async (where: string) => {
      await page.waitForTimeout(300)
      const left = await koreanLeft(page)
      if (left.length) seen[where] = left
    }
    await look('page')
    // slash menu and the page menu
    await page.locator('.wn-editor').click()
    await page.keyboard.press('End')
    await page.keyboard.press('Enter')
    await page.keyboard.type('/')
    await expect(page.locator('.slash-menu, [role="listbox"]').first()).toBeVisible()
    await look('slash menu')
    await page.keyboard.press('Escape')
    await page.locator('.topbar').getByRole('button', { name: 'More' }).click()
    await look('page menu')
    await page.keyboard.press('Escape')
    await page.locator('.topbar').getByRole('button', { name: 'Share' }).click()
    await look('share panel')
    await page.keyboard.press('Escape')
    for (const [hash, name] of [
      ['#/settings', 'settings'],
      ['#/notifications', 'notifications'],
      ['#/trash', 'trash'],
      ['#/favorites', 'favorites'],
    ] as const) {
      await page.goto(`/${hash}`)
      await look(name)
    }
    await page.keyboard.press('Control+K')
    await look('search palette')
    await page.keyboard.press('Escape')
    await page.keyboard.press('Control+/')
    await look('shortcut help')
    await page.keyboard.press('Escape')
    // a database: grid, then its board and calendar views
    await page.goto('/')
    await page.click('.sidebar [data-new-page] >> nth=0')
    await page.getByRole('menuitem', { name: 'Grid' }).click()
    await expect(page.getByRole('button', { name: 'New row' })).toBeVisible()
    await look('database grid')
    await page.getByRole('button', { name: 'Field menu: Name' }).click()
    await look('field menu')
    await page.keyboard.press('Escape')
    // the space menu and a new space
    await page.locator('.sidebar .space-head').first().hover()
    await page.locator('.sidebar .space-head').first().getByRole('button', { name: 'Space settings' }).click()
    await look('space menu')
    await page.getByRole('menuitem', { name: 'New space' }).click()
    await expect(page.getByRole('dialog', { name: 'New space' })).toBeVisible()
    await look('new space dialog')
    await page.getByRole('dialog', { name: 'New space' }).getByRole('button', { name: 'Cancel' }).click()
    // a date chip and its picker, page style
    await page.locator('.sidebar .tree-row', { hasText: 'Getting started' }).first().locator('.tree-link').click()
    await page.locator('.wn-editor').click()
    await page.keyboard.press('End')
    await page.keyboard.press('Enter')
    await page.keyboard.type('due @tomorrow')
    await page.keyboard.press('Enter')
    await page.locator('.wn-editor .mention[data-kind="date"]').last().click()
    await look('date chip')
    await page.keyboard.press('Escape')
    await page.locator('.topbar').getByRole('button', { name: 'More' }).click()
    await page.getByRole('menuitem', { name: 'Page style' }).click()
    await look('page style')
    await page.keyboard.press('Escape')
    expect(seen).toEqual({})
  })

  test('the start screen speaks English', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('webnota:test-start', '1'))
    await page.goto('/#/start')
    await page.waitForTimeout(800)
    expect(await koreanLeft(page)).toEqual([])
  })
})
