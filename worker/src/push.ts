/**
 * Web Push for reminders while the app is closed (M10-03, NT-04).
 *
 * Only *times* reach this worker — never what a reminder says: a device sends its push
 * subscription and its upcoming reminder times; a Durable Object per subscription sets an
 * alarm for the next one and then sends an empty push. The app's service worker, woken by
 * it, reads the device's own reminder list and shows the titles.
 *
 * The VAPID key pair is made once by a singleton Durable Object and kept there — nothing to
 * configure. Both classes are SQLite-backed Durable Objects (Workers free plan).
 */

// The few Durable Object shapes used here (kept local so the unit tests compile without worker types).
interface Stub {
  fetch(url: string, init?: RequestInit): Promise<Response>
}
interface Namespace {
  idFromName(name: string): unknown
  get(id: never): Stub
}
interface State {
  storage: {
    get<T>(key: string): Promise<T | undefined>
    put(key: string | Record<string, unknown>, value?: unknown): Promise<void>
    deleteAll(): Promise<void>
    setAlarm(at: number): Promise<void>
    deleteAlarm(): Promise<void>
  }
}

export interface PushEnv {
  PUSH: Namespace
  VAPID: Namespace
}

interface Subscription {
  endpoint: string
  keys?: { p256dh: string; auth: string }
}

const MAX_TIMES = 100
const HORIZON_MS = 400 * 24 * 3600_000

const b64url = (bytes: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/=+$/, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
const b64urlText = (s: string) => b64url(new TextEncoder().encode(s))

/** Upcoming times a device asked for, cleaned: numbers, in the future, within ~a year, at most 100 (tested). */
export function cleanTimes(times: unknown, now: number): number[] {
  if (!Array.isArray(times)) return []
  return [...new Set(times.filter((t): t is number => typeof t === 'number' && Number.isFinite(t)))]
    .filter((t) => t > now - 60_000 && t < now + HORIZON_MS)
    .sort((a, b) => a - b)
    .slice(0, MAX_TIMES)
}

export function validSubscription(s: unknown): s is Subscription {
  const e = (s as Subscription | null)?.endpoint
  return typeof e === 'string' && /^https:\/\/[^\s]{8,1000}$/.test(e)
}

/** A VAPID JWT for a push service origin, signed with the P-256 private key (ES256). Tested. */
export async function vapidJwt(privateJwk: JsonWebKey, audience: string, now = Date.now()) {
  const key = await crypto.subtle.importKey('jwk', privateJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
  const body = `${b64urlText(JSON.stringify({ typ: 'JWT', alg: 'ES256' }))}.${b64urlText(
    JSON.stringify({ aud: audience, exp: Math.floor(now / 1000) + 12 * 3600, sub: 'https://tarte.eat' }),
  )}`
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(body))
  return `${body}.${b64url(sig)}`
}

/** The singleton holding the VAPID key pair (made on first use). */
export class VapidKeys {
  constructor(private state: State) {}

  async keys(): Promise<{ publicKey: string; privateJwk: JsonWebKey }> {
    let saved = await this.state.storage.get<{ publicKey: string; privateJwk: JsonWebKey }>('keys')
    if (!saved) {
      const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
        'sign',
        'verify',
      ])) as CryptoKeyPair
      const raw = (await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer
      saved = {
        publicKey: b64url(raw),
        privateJwk: (await crypto.subtle.exportKey('jwk', pair.privateKey)) as JsonWebKey,
      }
      await this.state.storage.put('keys', saved)
    }
    return saved
  }

  async fetch(req: Request): Promise<Response> {
    const k = await this.keys()
    // the public key for the app; the private one only to the timers (same worker)
    if (new URL(req.url).pathname === '/public') return Response.json({ publicKey: k.publicKey })
    return Response.json(k)
  }
}

/** One device's reminder times: an alarm for the next, then an empty push. */
export class PushTimer {
  constructor(
    private state: State,
    private env: PushEnv,
  ) {}

  async fetch(req: Request): Promise<Response> {
    if (req.method === 'DELETE') {
      await this.state.storage.deleteAll()
      await this.state.storage.deleteAlarm()
      return new Response(null, { status: 204 })
    }
    const { subscription, times } = (await req.json()) as { subscription: Subscription; times: number[] }
    await this.state.storage.put({ subscription, times })
    await this.plan(times)
    return Response.json({ ok: true, next: times[0] ?? null })
  }

  private async plan(times: number[]) {
    if (times.length) await this.state.storage.setAlarm(Math.max(times[0]!, Date.now() + 1000))
    else await this.state.storage.deleteAlarm()
  }

  async alarm() {
    const subscription = await this.state.storage.get<Subscription>('subscription')
    const times = cleanTimes(await this.state.storage.get<number[]>('times'), Date.now()).filter((t) => t > Date.now())
    if (subscription) {
      const gone = await this.send(subscription)
      if (gone) {
        await this.state.storage.deleteAll()
        return
      }
    }
    await this.state.storage.put('times', times)
    await this.plan(times)
  }

  /** Sends an empty push; true when the subscription no longer exists. */
  private async send(s: Subscription): Promise<boolean> {
    const vapid = this.env.VAPID.get(this.env.VAPID.idFromName('vapid') as never)
    const { publicKey, privateJwk } = (await (await vapid.fetch('https://vapid/keys')).json()) as {
      publicKey: string
      privateJwk: JsonWebKey
    }
    const jwt = await vapidJwt(privateJwk, new URL(s.endpoint).origin)
    const res = await fetch(s.endpoint, {
      method: 'POST',
      headers: {
        TTL: '86400',
        Urgency: 'high',
        Authorization: `vapid t=${jwt}, k=${publicKey}`,
        'Content-Length': '0',
      },
    })
    return res.status === 404 || res.status === 410
  }
}

async function subscriptionId(endpoint: string) {
  return b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint)))
}

/**
 * `GET /push/key` → `{ publicKey }`; `POST /push/subscribe` `{ subscription, times }`;
 * `POST /push/unsubscribe` `{ endpoint }`.
 */
export async function push(env: PushEnv, req: Request, path: string): Promise<{ status: number; body: unknown }> {
  if (path === '/push/key' && req.method === 'GET') {
    const vapid = env.VAPID.get(env.VAPID.idFromName('vapid') as never)
    return { status: 200, body: await (await vapid.fetch('https://vapid/public')).json() }
  }
  if (req.method !== 'POST') return { status: 405, body: { error: 'method_not_allowed' } }
  let b: { subscription?: unknown; times?: unknown; endpoint?: unknown }
  try {
    b = await req.json()
  } catch {
    return { status: 400, body: { error: 'invalid_json' } }
  }
  if (path === '/push/subscribe') {
    if (!validSubscription(b.subscription)) return { status: 400, body: { error: 'invalid_subscription' } }
    const id = env.PUSH.idFromName(await subscriptionId(b.subscription.endpoint)) as never
    const res = await env.PUSH.get(id).fetch('https://push/', {
      method: 'PUT',
      body: JSON.stringify({ subscription: b.subscription, times: cleanTimes(b.times, Date.now()) }),
    })
    return { status: 200, body: await res.json() }
  }
  if (path === '/push/unsubscribe') {
    if (typeof b.endpoint !== 'string') return { status: 400, body: { error: 'invalid_endpoint' } }
    await env.PUSH.get(env.PUSH.idFromName(await subscriptionId(b.endpoint)) as never).fetch('https://push/', {
      method: 'DELETE',
    })
    return { status: 200, body: { ok: true } }
  }
  return { status: 404, body: { error: 'not_found' } }
}
