// Builds the landing page (M9.2-05): one template, Korean (index.html) and English (en.html).
// Run: node site/build.mjs  — writes site/public/index.html and site/public/en.html.
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const APP = 'https://n.tarte.eat'
const SITE = 'https://tarte.eat'
const T = JSON.parse(readFileSync(join(here, 'text.json'), 'utf8'))
const tpl = readFileSync(join(here, 'template.html'), 'utf8')

for (const [lang, file] of [
  ['ko', 'index.html'],
  ['en', 'en.html'],
]) {
  const t = {
    ...T[lang],
    app: APP,
    lang,
    other: lang === 'ko' ? 'en.html' : './',
    otherLabel: lang === 'ko' ? 'English' : '한국어',
    otherLang: lang === 'ko' ? 'en' : 'ko',
    url: `${SITE}/${lang === 'ko' ? '' : 'en.html'}`,
    ogLocale: lang === 'ko' ? 'ko_KR' : 'en_US',
  }
  const html = tpl.replace(/\{\{(\w+)\}\}/g, (_, k) => {
    if (!(k in t)) throw new Error(`missing text: ${lang}.${k}`)
    return t[k]
  })
  writeFileSync(join(here, 'public', file), html)
}
// search engines (robots.txt, sitemap.xml): both languages, linked to each other
writeFileSync(join(here, 'public', 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`)
const today = new Date().toISOString().slice(0, 10)
const alt = `<xhtml:link rel="alternate" hreflang="ko" href="${SITE}/"/><xhtml:link rel="alternate" hreflang="en" href="${SITE}/en.html"/><xhtml:link rel="alternate" hreflang="x-default" href="${SITE}/"/>`
writeFileSync(
  join(here, 'public', 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
  <url><loc>${SITE}/</loc><lastmod>${today}</lastmod>${alt}</url>
  <url><loc>${SITE}/en.html</loc><lastmod>${today}</lastmod>${alt}</url>
</urlset>
`,
)
console.log('site built')
