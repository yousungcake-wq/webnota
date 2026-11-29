import { addMessages, getLang, tFeature } from '@/core/i18n'
import type { StartKey } from './ko'

let loaded: Promise<void> | null = null
export const loadStartMessages = () =>
  (loaded ??= (async () => {
    addMessages(getLang() === 'ko' ? (await import('./ko')).ko : (await import('./en')).en)
  })())

export const tt = (key: StartKey, params?: Record<string, string | number>) => tFeature(key, params)
