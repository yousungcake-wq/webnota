import { createStore } from '@/core/store/createStore'

/** The post being edited on this device (R6, BD-04): its page shows the editor on a local draft. */
export const postEditStore = createStore<string | null>(null)
