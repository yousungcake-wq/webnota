import { describe, expect, it } from 'vitest'
import { cleanTimes, validSubscription, vapidJwt } from '../../worker/src/push'

describe('reminder pushes (M10-03)', () => {
  it('keeps only upcoming times within about a year, sorted, at most 100', () => {
    const now = 1_000_000_000_000
    expect(cleanTimes([now + 5, 'x', now - 10 * 60_000, now + 1, now + 1, now + 500 * 24 * 3600_000], now)).toEqual([
      now + 1,
      now + 5,
    ])
    expect(
      cleanTimes(
        Array.from({ length: 150 }, (_, i) => now + i + 1),
        now,
      ),
    ).toHaveLength(100)
    expect(cleanTimes('nope', now)).toEqual([])
  })
  it('accepts https push endpoints only', () => {
    expect(validSubscription({ endpoint: 'https://fcm.googleapis.com/fcm/send/abc' })).toBe(true)
    expect(validSubscription({ endpoint: 'http://example.com/x' })).toBe(false)
    expect(validSubscription(null)).toBe(false)
  })
  it('signs a VAPID JWT (ES256) that the public key verifies, for the push service origin', async () => {
    const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
      'sign',
      'verify',
    ])) as CryptoKeyPair
    const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey)
    const jwt = await vapidJwt(jwk, 'https://fcm.googleapis.com', 1_000_000_000_000)
    const [h, p, s] = jwt.split('.') as [string, string, string]
    const dec = (x: string) => Buffer.from(x.replace(/-/g, '+').replace(/_/g, '/'), 'base64')
    expect(JSON.parse(dec(p).toString())).toMatchObject({ aud: 'https://fcm.googleapis.com', sub: 'https://tarte.eat' })
    const ok = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      pair.publicKey,
      dec(s),
      new TextEncoder().encode(`${h}.${p}`),
    )
    expect(ok).toBe(true)
  })
})
