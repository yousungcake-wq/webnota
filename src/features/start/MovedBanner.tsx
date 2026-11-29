import { ArrowRight, X } from 'lucide-react'
import { use, useState } from 'react'
import { loadStartMessages, tt } from './i18n'
import './start.css'

const NEW_APP = 'https://n.tarte.eat/'

/**
 * Shown on the old address (`<user>.github.io/webnota`, M9.2-06): the app moved to
 * n.tarte.eat. Notes live per address in the browser, so it says how to bring them along.
 * Closing hides it for this tab only.
 */
export default function MovedBanner() {
  use(loadStartMessages())
  const [open, setOpen] = useState(() => !sessionStorage.getItem('webnota:moved-closed'))
  if (!open) return null
  return (
    <div className="moved-banner" role="region" aria-label={tt('moved.title')} data-moved>
      <div className="moved-text">
        <strong>{tt('moved.title')}</strong>
        <span>{tt('moved.body')}</span>
      </div>
      <a className="btn primary sm" href={NEW_APP}>
        {tt('moved.go')} <ArrowRight size={14} aria-hidden />
      </a>
      <button
        type="button"
        className="icon-btn sm"
        aria-label={tt('moved.close')}
        onClick={() => {
          sessionStorage.setItem('webnota:moved-closed', '1')
          setOpen(false)
        }}
      >
        <X size={16} aria-hidden />
      </button>
    </div>
  )
}
