import { getLang } from '@/core/i18n'
import { numericDate } from '@/core/model/dateDefaults'
import { useState } from 'react'
import {
  ACCENTS,
  customTheme,
  setCustomTheme,
  setLooks,
  TEXT_SCALES,
  THEME_TOKENS,
  useLooks,
  type Looks,
} from '@/core/store/prefs'
import { Button, Segmented, toast } from '@/ui'
import { st } from './i18n'

type AccentKey = keyof typeof ACCENTS
const SAMPLE = new Date(2026, 10, 27)
const example = (f: Looks['date']) =>
  numericDate(SAMPLE, f) ??
  new Intl.DateTimeFormat(getLang() === 'ko' ? 'ko-KR' : 'en-US', { month: 'long', day: 'numeric' }).format(SAMPLE)
/** Accent colour, text size and body font (ST-05, M11-01): every page unless a page picks its own. */
export function Looks() {
  const looks = useLooks()
  const accents: ('theme' | AccentKey)[] = ['theme', ...(Object.keys(ACCENTS) as AccentKey[])]
  return (
    <section className="card" data-looks>
      <h2>{st('looks.title')}</h2>
      <div className="settings-field">
        <span className="settings-label" id="looks-accent">
          {st('looks.accent')}
        </span>
        <div className="accent-swatches" role="radiogroup" aria-labelledby="looks-accent">
          {accents.map((a) => (
            <button
              key={a}
              type="button"
              role="radio"
              aria-checked={looks.accent === a}
              aria-label={st(`looks.accent.${a}`)}
              title={st(`looks.accent.${a}`)}
              className="accent-swatch"
              data-accent={a}
              style={a === 'theme' ? undefined : { background: ACCENTS[a] }}
              onClick={() => setLooks({ accent: a })}
            />
          ))}
        </div>
      </div>
      <div className="settings-field">
        <span className="settings-label">{st('looks.size')}</span>
        <Segmented
          label={st('looks.size')}
          value={String(looks.scale)}
          onChange={(v) => setLooks({ scale: Number(v) })}
          options={TEXT_SCALES.map((s) => ({ value: String(s), label: `${Math.round(s * 100)}%` }))}
        />
      </div>
      <div className="settings-field">
        <span className="settings-label">{st('looks.font')}</span>
        <Segmented
          label={st('looks.font')}
          value={looks.font}
          onChange={(v) => setLooks({ font: v })}
          options={[
            { value: 'default', label: st('looks.font.default') },
            { value: 'serif', label: st('looks.font.serif') },
            { value: 'mono', label: st('looks.font.mono') },
          ]}
        />
      </div>
      <label className="settings-field">
        <span className="settings-label">{st('looks.date')}</span>
        <select
          aria-label={st('looks.date')}
          value={looks.date}
          onChange={(e) => setLooks({ date: e.target.value as Looks['date'] })}
        >
          {(['friendly', 'iso', 'us', 'eu'] as const).map((f) => (
            <option key={f} value={f}>
              {st(`looks.date.${f}`, { example: example(f) })}
            </option>
          ))}
        </select>
      </label>
      <div className="settings-field">
        <span className="settings-label">{st('looks.time')}</span>
        <Segmented
          label={st('looks.time')}
          value={looks.time}
          onChange={(v) => setLooks({ time: v })}
          options={[
            { value: '24', label: st('looks.time.24') },
            { value: '12', label: st('looks.time.12') },
          ]}
        />
      </div>
      <div className="settings-field">
        <span className="settings-label">{st('looks.week')}</span>
        <Segmented
          label={st('looks.week')}
          value={String(looks.weekStart) as '0' | '1'}
          onChange={(v) => setLooks({ weekStart: v === '1' ? 1 : 0 })}
          options={[
            { value: '0', label: st('looks.week.sun') },
            { value: '1', label: st('looks.week.mon') },
          ]}
        />
      </div>
      <ThemeFile />
      <p className="looks-preview" data-looks-preview>
        {st('looks.preview')} <a href="#/settings">{st('looks.previewLink')}</a>
      </p>
      <p className="muted small">{st('looks.hint')}</p>
    </section>
  )
}

/** Custom theme (ST-06, M11-08): save the colours now on screen as a file, or load one. */
export function ThemeFile() {
  const [active, setActive] = useState(() => !!customTheme())
  const save = () => {
    const css = getComputedStyle(document.documentElement)
    const colors = Object.fromEntries(THEME_TOKENS.map((k) => [k, css.getPropertyValue(k).trim()]))
    const blob = new Blob([JSON.stringify({ name: 'tarte.eat theme', colors }, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'tarte-theme.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  const load = async (file: File | undefined) => {
    if (!file) return
    try {
      const data = JSON.parse(await file.text()) as { name?: unknown; colors?: Record<string, unknown> }
      const colors: Record<string, string> = {}
      for (const k of THEME_TOKENS) {
        const v = data.colors?.[k]
        if (typeof v === 'string' && CSS.supports('color', v)) colors[k] = v
      }
      if (!Object.keys(colors).length) throw new Error('no colours')
      setCustomTheme(colors, typeof data.name === 'string' ? data.name.slice(0, 60) : '')
      setActive(true)
      toast(st('looks.themeLoaded', { n: Object.keys(colors).length }))
    } catch {
      toast(st('looks.themeBad'), { tone: 'error' })
    }
  }
  return (
    <div className="settings-field" data-theme-file>
      <span className="settings-label">{st('looks.themeFile')}</span>
      <div className="about-actions">
        <Button size="sm" onClick={save}>
          {st('looks.themeSave')}
        </Button>
        <label className="btn sm">
          {st('looks.themeLoad')}
          <input
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              void load(e.target.files?.[0])
              e.target.value = ''
            }}
          />
        </label>
        {active && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setCustomTheme(null)
              setActive(false)
            }}
          >
            {st('looks.themeClear')}
          </Button>
        )}
      </div>
      <p className="muted small">{active ? st('looks.themeActive') : st('looks.themeHint')}</p>
    </div>
  )
}
