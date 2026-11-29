import { describe, expect, it, vi } from 'vitest'

// a new user's GitHub App login: install the app in one trip (M9 feedback)
const local = new Map<string, string>()
const session = new Map<string, string>()
const storage = (m: Map<string, string>) => ({
  getItem: (k: string) => m.get(k) ?? null,
  setItem: (k: string, v: string) => void m.set(k, v),
  removeItem: (k: string) => void m.delete(k),
})
vi.stubGlobal('localStorage', storage(local))
vi.stubGlobal('sessionStorage', storage(session))
const assign = vi.fn()
const loc = { href: 'https://me.github.io/webnota/', search: '', assign }
vi.stubGlobal('location', loc)
vi.stubGlobal('history', {
  replaceState: (_s: unknown, _t: string, url: string) => {
    loc.href = url
    loc.search = new URL(url).search
  },
})
vi.stubEnv('VITE_GITHUB_APP_SLUG', 'WebNota-me')
const { returnedFromInstall, startInstall } = await import('./auth')

describe('installing the GitHub App after login', () => {
  it('goes to the install page with a state, once per tab session', () => {
    expect(startInstall()).toBe(true)
    const url = new URL(assign.mock.calls[0]![0] as string)
    expect(url.origin + url.pathname).toBe('https://github.com/apps/WebNota-me/installations/new')
    expect(url.searchParams.get('state')).toBe(session.get('webnota:oauth-state'))
    expect(startInstall()).toBe(false) // a refused install does not loop
  })
  it('notices the way back (Setup URL) and cleans the address', () => {
    loc.href = 'https://me.github.io/webnota/?installation_id=12&setup_action=install#/settings'
    loc.search = '?installation_id=12&setup_action=install'
    expect(returnedFromInstall()).toBe(true)
    expect(loc.href).toBe('https://me.github.io/webnota/#/settings')
    expect(returnedFromInstall()).toBe(false)
  })
})
