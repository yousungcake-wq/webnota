import { addMessages, getLang, tFeature } from '@/core/i18n'
import type { NotifKey } from './ko'

let loaded: Promise<void> | null = null
export const loadNotifMessages = () =>
  (loaded ??= (async () => {
    addMessages(getLang() === 'ko' ? (await import('./ko')).ko : (await import('./en')).en)
  })())

export const nt = (key: NotifKey, params?: Record<string, string | number>) => tFeature(key, params)
