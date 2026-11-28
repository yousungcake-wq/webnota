/** Last known member count of a shared space (M9-04), kept per device for the sidebar. */
export const COUNT_KEY = (spaceId: string) => `webnota:members:${spaceId}`

export const memberCount = (spaceId: string): number | null => {
  try {
    const n = Number(localStorage.getItem(COUNT_KEY(spaceId)))
    return n > 0 ? n : null
  } catch {
    return null
  }
}
