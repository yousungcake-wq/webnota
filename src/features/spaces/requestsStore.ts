import { createStore } from '@/core/store/createStore'

/** Join requests waiting per shared space this account owns (M9-12) — shown as a badge. */
export const joinRequestsStore = createStore<Record<string, number>>({})
