import { addMessages, getLang, tFeature } from '@/core/i18n'
import type { ShareKey } from './ko'

let loaded: Promise<void> | null = null
/** The shared space dictionary for the current language (cached). */
export const loadShareMessages = () =>
  (loaded ??= (async () => {
    addMessages(getLang() === 'ko' ? (await import('./ko')).ko : (await import('./en')).en)
  })())

export const sh = (key: ShareKey, params?: Record<string, string | number>) => tFeature(key, params)
