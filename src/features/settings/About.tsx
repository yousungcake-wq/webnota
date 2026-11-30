import { Bug, Code, FileText, ScrollText, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { getLang, t } from '@/core/i18n'
import { Button, Dialog, LinkButton } from '@/ui'
import { st } from './i18n'
import type { Release } from './changelog'

const REPO = 'https://github.com/yousungcake-wq/webnota'
const ISSUES = `${REPO}/issues/new`

/** Settings → About (ST-11, M11-04): version, change log, open-source licenses, report a problem. */
export function About() {
  const [open, setOpen] = useState<'changes' | 'licenses' | null>(null)
  return (
    <section className="card" data-about>
      <h2>{st('settings.about')}</h2>
      <p className="muted small">{st('settings.aboutText', { version: __APP_VERSION__ })}</p>
      <p className="muted small">{st('about.copyright')}</p>
      <p className="muted small" data-build>
        {st('about.build', { build: __APP_BUILD__ })}
      </p>
      <div className="about-actions">
        <Button size="sm" icon={ScrollText} onClick={() => setOpen('changes')}>
          {st('about.changes')}
        </Button>
        <Button size="sm" icon={FileText} onClick={() => setOpen('licenses')}>
          {st('about.licenses')}
        </Button>
        {/* AGPL-3.0 §13: users of the web app can get its source */}
        <LinkButton size="sm" icon={Code} href={REPO} target="_blank" rel="noopener">
          {st('about.source')}
        </LinkButton>
        <LinkButton size="sm" icon={Bug} href={ISSUES} target="_blank" rel="noopener">
          {st('about.report')}
        </LinkButton>
        <LinkButton variant="ghost" icon={Trash2} href="#/trash">
          {t('common.trash')}
        </LinkButton>
      </div>
      {open === 'changes' && <Changes onClose={() => setOpen(null)} />}
      {open === 'licenses' && <Licenses onClose={() => setOpen(null)} />}
    </section>
  )
}

function Changes({ onClose }: { onClose: () => void }) {
  const [list, setList] = useState<Release[] | null>(null)
  useEffect(() => void import('./changelog').then((m) => setList(m.CHANGELOG)), [])
  const ko = getLang() === 'ko'
  return (
    <Dialog
      title={st('about.changes')}
      onClose={onClose}
      actions={<Button onClick={onClose}>{t('common.close')}</Button>}
    >
      <div className="about-changes" data-changelog>
        {list?.map((r) => (
          <section key={r.version}>
            <h3>
              {r.version}
              {r.date && <span className="muted small"> · {r.date}</span>}
            </h3>
            <ul>
              {(ko ? r.ko : r.en).map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Dialog>
  )
}

interface Pkg {
  name: string
  version?: string
  license?: string
}
function Licenses({ onClose }: { onClose: () => void }) {
  const [list, setList] = useState<Pkg[] | null | 'error'>(null)
  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}licenses.json`)
      .then((r) => (r.ok ? (r.json() as Promise<Pkg[]>) : Promise.reject(new Error(String(r.status)))))
      .then(setList, () => setList('error'))
  }, [])
  return (
    <Dialog
      title={st('about.licenses')}
      onClose={onClose}
      actions={<Button onClick={onClose}>{t('common.close')}</Button>}
    >
      <p className="muted small">{st('about.licensesIntro')}</p>
      {list === 'error' ? (
        <p className="small">{st('about.licensesOffline')}</p>
      ) : (
        <ul className="about-licenses" data-licenses>
          {list?.map((p) => (
            <li key={p.name}>
              <span>
                {p.name} <span className="muted">{p.version}</span>
              </span>
              <span className="muted">{p.license}</span>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  )
}
