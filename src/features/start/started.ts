/**
 * Whether this browser has started using the app (M9.2-04): the start screen ("start with an
 * account" / "use offline") shows until then. Global, not per workspace slot.
 */
export const STARTED_KEY = 'webnota:started'

export function hasStarted(): boolean {
  try {
    if (localStorage.getItem(STARTED_KEY)) return true
    // automated tests open the app directly unless one asks for the start screen
    return navigator.webdriver === true && !localStorage.getItem('webnota:test-start')
  } catch {
    return true
  }
}

export function markStarted(how: 'account' | 'offline' | 'existing') {
  try {
    localStorage.setItem(STARTED_KEY, how)
  } catch {
    /* shown again next time */
  }
}
