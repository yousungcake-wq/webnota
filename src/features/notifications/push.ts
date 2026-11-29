import { workerUrl } from '@/core/auth/auth'
import { remindersStore } from '@/core/store/reminders'

/**
 * Push subscription (M10-03, NT-04): on with the switch in Settings → Notifications. The
 * worker gets this device's subscription and the *times* of its upcoming reminders, kept
 * current whenever reminders change — never what they say.
 */
const ON = 'webnota:push'

export const pushSupported = () =>
  typeof navigator !== 'undefined' &&
  'serviceWorker' in navigator &&
  typeof window !== 'undefined' &&
  'PushManager' in window &&
  !!workerUrl()

export const pushOn = () => {
  try {
    return localStorage.getItem(ON) === '1'
  } catch {
    return false
  }
}

const fromB64url = (s: string) => {
  const raw = atob(s.replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}

async function post(path: string, body: unknown) {
  const res = await fetch(`${workerUrl()}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) throw new Error(`push ${path}: ${res.status}`)
  return res.json()
}

/** The next reminder times (what the worker needs to know). */
export const upcomingTimes = (now = Date.now()) =>
  remindersStore
    .get()
    .map((r) => r.at)
    .filter((t) => t > now)
    .slice(0, 100)

async function subscription() {
  const reg = await navigator.serviceWorker.ready
  return reg.pushManager.getSubscription()
}

/** Turns pushes on: permission, subscription, times. False if refused. */
export async function enablePush(): Promise<boolean> {
  const p = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission()
  if (p !== 'granted') return false
  const reg = await navigator.serviceWorker.ready
  const { publicKey } = (await (await fetch(`${workerUrl()}/push/key`)).json()) as { publicKey: string }
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: fromB64url(publicKey) }))
  await post('/push/subscribe', { subscription: sub.toJSON(), times: upcomingTimes() })
  localStorage.setItem(ON, '1')
  watchTimes()
  return true
}

export async function disablePush() {
  localStorage.removeItem(ON)
  const sub = await subscription().catch(() => null)
  if (!sub) return
  await post('/push/unsubscribe', { endpoint: sub.endpoint }).catch(() => {})
  await sub.unsubscribe().catch(() => {})
}

let timer: ReturnType<typeof setTimeout> | null = null
let last = ''
/** Keeps the worker's times current while pushes are on (debounced). */
export function watchTimes() {
  if (!pushOn() || !pushSupported()) return
  const send = () => {
    clearTimeout(timer!)
    timer = setTimeout(async () => {
      const times = upcomingTimes()
      const key = JSON.stringify(times)
      if (key === last) return
      const sub = await subscription().catch(() => null)
      if (!sub) return
      await post('/push/subscribe', { subscription: sub.toJSON(), times })
        .then(() => (last = key))
        .catch(() => {})
    }, 3000)
  }
  remindersStore.subscribe(send)
  send()
}
