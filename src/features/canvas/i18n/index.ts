import { addMessages, getLang, tFeature } from '@/core/i18n'
import type { CanvasKey } from './ko'

let loaded: Promise<void> | null = null
export const loadCanvasMessages = () =>
  (loaded ??= (async () => {
    addMessages(getLang() === 'ko' ? (await import('./ko')).ko : (await import('./en')).en)
  })())

export const ct = (key: CanvasKey, params?: Record<string, string | number>) => tFeature(key, params)
