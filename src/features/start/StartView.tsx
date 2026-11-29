import { Cloud, HardDrive } from 'lucide-react'
import { use } from 'react'
import { oauthAvailable, startLogin } from '@/core/auth/auth'
import { navigate } from '@/core/store/router'
import { loadStartMessages, tt } from './i18n'
import { markStarted } from './started'
import './start.css'

const LANDING = 'https://tarte.eat'

/**
 * The first screen of the app (M9.2-04): start with an account (sign-up is part of the
 * sign-in) or offline. Also reached from the landing page's "Get started" (`#/start`).
 */
export default function StartView({ onDone }: { onDone: () => void }) {
  use(loadStartMessages())
  const withAccount = () => {
    markStarted('account')
    if (oauthAvailable) return startLogin()
    onDone()
    navigate({ name: 'settings' }, { replace: true })
  }
  const offline = () => {
    markStarted('offline')
    onDone()
    navigate({ name: 'home' }, { replace: true })
  }
  return (
    <main className="start" data-start>
      <div className="start-card">
        <img
          className="start-logo"
          src={`${import.meta.env.BASE_URL}brand/logo-128.png`}
          alt=""
          width={96}
          height={96}
        />
        <h1 className="start-name">tarte.eat</h1>
        <p className="start-tagline">{tt('start.tagline')}</p>
        <button type="button" className="start-choice is-primary" onClick={withAccount}>
          <Cloud size={22} aria-hidden />
          <span>
            <strong>{tt('start.account')}</strong>
            <small>{tt('start.accountHint')}</small>
          </span>
        </button>
        <button type="button" className="start-choice" onClick={offline}>
          <HardDrive size={22} aria-hidden />
          <span>
            <strong>{tt('start.offline')}</strong>
            <small>{tt('start.offlineHint')}</small>
          </span>
        </button>
        <a className="start-about" href={LANDING}>
          {tt('start.about')}
        </a>
      </div>
    </main>
  )
}
