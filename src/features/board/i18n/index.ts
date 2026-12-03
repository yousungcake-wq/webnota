import { addMessages, getLang, tFeature } from '@/core/i18n'
import type { BoardKey } from './ko'

let loaded: Promise<void> | null = null
export const loadBoardMessages = () =>
  (loaded ??= (async () => {
    addMessages(getLang() === 'ko' ? (await import('./ko')).ko : (await import('./en')).en)
  })())

export const bt = (key: BoardKey, params?: Record<string, string | number>) => tFeature(key, params)
