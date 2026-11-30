import { ACCENTS, setLooks, TEXT_SCALES, useLooks } from '@/core/store/prefs'
import { Segmented } from '@/ui'
import { st } from './i18n'

type AccentKey = keyof typeof ACCENTS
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
      <p className="looks-preview" data-looks-preview>
        {st('looks.preview')} <a href="#/settings">{st('looks.previewLink')}</a>
      </p>
      <p className="muted small">{st('looks.hint')}</p>
    </section>
  )
}
