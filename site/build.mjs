// Builds the landing page (M9.2-05): one template, Korean (index.html) and English (en.html).
// Run: node site/build.mjs  — writes site/public/index.html and site/public/en.html.
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const APP = 'https://n.tarte.eat'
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
  }
  const html = tpl.replace(/\{\{(\w+)\}\}/g, (_, k) => {
    if (!(k in t)) throw new Error(`missing text: ${lang}.${k}`)
    return t[k]
  })
  writeFileSync(join(here, 'public', file), html)
}
console.log('site built')
