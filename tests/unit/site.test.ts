import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// landing page (M9.2-05): built by `npm run site` from site/template.html + site/text.json
const page = (f: string) => readFileSync(new URL(`../../site/public/${f}`, import.meta.url), 'utf8')

describe('landing page tarte.eat', () => {
  for (const f of ['index.html', 'en.html']) {
    it(`${f}: start → the app's start screen, offline → straight in, no leftover placeholders`, () => {
      const html = page(f)
      expect(html).toContain('href="https://n.tarte.eat/#/start"')
      expect(html).toContain('href="https://n.tarte.eat/#/start/offline"')
      expect(html).not.toMatch(/\{\{\w+\}\}/)
      expect(html).not.toMatch(/GitHub|WebNota/)
    })
  }
  it('Korean by default, English next to it', () => {
    expect(page('index.html')).toContain('<html lang="ko">')
    expect(page('en.html')).toContain('<html lang="en">')
  })
  it('search engines: robots.txt allows all and points to the sitemap; each page names itself canonical', () => {
    expect(page('robots.txt')).toMatch(/Allow: \/[\s\S]*Sitemap: https:\/\/tarte\.eat\/sitemap\.xml/)
    const map = page('sitemap.xml')
    expect(map).toContain('<loc>https://tarte.eat/</loc>')
    expect(map).toContain('<loc>https://tarte.eat/en.html</loc>')
    expect(page('index.html')).toContain('<link rel="canonical" href="https://tarte.eat/" />')
    expect(page('en.html')).toContain('<link rel="canonical" href="https://tarte.eat/en.html" />')
  })
  it('the app itself stays out of search results', () => {
    expect(readFileSync(new URL('../../index.html', import.meta.url), 'utf8')).toContain(
      '<meta name="robots" content="noindex" />',
    )
  })
})
