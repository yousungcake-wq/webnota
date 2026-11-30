/**
 * The app's date and time defaults (ST-05, M11-02): date chips, database dates without their
 * own format, calendars and pickers without their own week start, notification times. Set by
 * `core/store/prefs` (applyLooks); read where dates are shown. A field's or view's own
 * setting still wins.
 */
export type DateFormatPref = 'friendly' | 'iso' | 'us' | 'eu'
export interface DateDefaults {
  dateFormat: DateFormatPref
  timeFormat: '12' | '24'
  weekStart: 0 | 1
}
let current: DateDefaults = { dateFormat: 'friendly', timeFormat: '24', weekStart: 0 }
export const dateDefaults = (): DateDefaults => current
export function setDateDefaults(d: DateDefaults) {
  current = d
}

const pad2 = (n: number) => String(n).padStart(2, '0')
/** `2026-11-27`, `11/27/2026` or `27/11/2026`; null for the friendly (locale) style. */
export function numericDate(d: Date, fmt: DateFormatPref): string | null {
  const y = d.getFullYear()
  const m = pad2(d.getMonth() + 1)
  const day = pad2(d.getDate())
  if (fmt === 'iso') return `${y}-${m}-${day}`
  if (fmt === 'us') return `${m}/${day}/${y}`
  if (fmt === 'eu') return `${day}/${m}/${y}`
  return null
}
