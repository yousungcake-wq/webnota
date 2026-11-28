import { createStore } from '@/core/store/createStore'

/**
 * Shared spaces this account may only read (M9-05: a guest — `pull` permission; M9-01: a
 * repository it can no longer reach). Per device; the editor and databases turn their
 * editing off for views in these spaces, and sync does not push there.
 */
const KEY = 'webnota:space-readonly'
const read = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '[]') as string[]
  } catch {
    return []
  }
}
export const readOnlySpacesStore = createStore<string[]>(read())

export function setSpaceReadOnly(spaceId: string, on: boolean) {
  const cur = readOnlySpacesStore.get()
  const next = on ? [...new Set([...cur, spaceId])] : cur.filter((x) => x !== spaceId)
  readOnlySpacesStore.set(next)
  try {
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    /* per device */
  }
}

export const isSpaceReadOnly = (spaceId: string | null) => !!spaceId && readOnlySpacesStore.get().includes(spaceId)
