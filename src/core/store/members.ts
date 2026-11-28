/**
 * GitHub logins of each shared space's members, remembered on this device (M9-16): the
 * `@` menu offers them as person mentions without asking GitHub while typing. Written by
 * the members panel and refreshed by sync about once an hour.
 */
const key = (spaceId: string) => `webnota:space-members:${spaceId}`

export function knownMembers(spaceId: string): { logins: string[]; at: number } {
  try {
    const v = JSON.parse(localStorage.getItem(key(spaceId)) || 'null') as { logins?: unknown; at?: unknown } | null
    return {
      logins: Array.isArray(v?.logins) ? v.logins.filter((x): x is string => typeof x === 'string') : [],
      at: typeof v?.at === 'number' ? v.at : 0,
    }
  } catch {
    return { logins: [], at: 0 }
  }
}

export function rememberMembers(spaceId: string, logins: string[], now = Date.now()) {
  try {
    localStorage.setItem(key(spaceId), JSON.stringify({ logins: [...new Set(logins)].sort(), at: now }))
  } catch {
    /* a convenience */
  }
}
