import { addMessages, getLang, tFeature } from '@/core/i18n'
import type { PubKey } from './ko'

let loaded: Promise<void> | null = null
/** The publishing dictionary for the current language (cached). */
export const loadPubMessages = () =>
  (loaded ??= (async () => {
    addMessages(getLang() === 'ko' ? (await import('./ko')).ko : (await import('./en')).en)
  })())

export const pt = (key: PubKey, params?: Record<string, string | number>) => tFeature(key, params)
