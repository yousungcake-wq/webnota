import { expect, test, type Page } from '@playwright/test'

/** Hangul in visible text or labels (M11-05). */
const koreanLeft = (page: Page) =>
  page.evaluate(() => {
    const hangul = /[\uac00-\ud7a3\u3131-\u318e]/
    const out: string[] = []
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const el = n.parentElement
      if (!el || !n.textContent || !hangul.test(n.textContent) || el.closest('[lang="ko"]')) continue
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

test.describe('phone in English (M11-05)', () => {
  test.use({ locale: 'en-US' })

  test('home, tabs, the page sheet menu, settings: no Korean', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('.wn-editor')).toBeVisible()
    const seen: Record<string, string[]> = {}
    const look = async (where: string) => {
      await page.waitForTimeout(400)
      const left = await koreanLeft(page)
      if (left.length) seen[where] = left
    }
    await look('page')
    await page.getByRole('button', { name: 'More' }).first().click()
    await look('page sheet')
    await page.keyboard.press('Escape')
    await page.getByLabel('Back').first().click()
    await expect(page.locator('.tab')).toHaveCount(5)
    for (const tab of ['Home', 'Search', 'Notifications', 'Settings']) {
      await page.locator('.tab', { hasText: tab }).click()
      await look(tab)
    }
    expect(seen).toEqual({})
  })
})
