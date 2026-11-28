import { addMessages, getLang, tFeature } from '@/core/i18n'
import type { HistoryKey } from './ko'

let loaded: Promise<void> | null = null
export const loadHistoryMessages = () =>
  (loaded ??= (async () => {
    addMessages(getLang() === 'ko' ? (await import('./ko')).ko : (await import('./en')).en)
  })())

export const ht = (key: HistoryKey, params?: Record<string, string | number>) => tFeature(key, params)
