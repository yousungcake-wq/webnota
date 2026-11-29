import { describe, expect, it } from 'vitest'
import { checkLink, type InviteLink } from '../../worker/src/invites'

const link = (o: Partial<InviteLink> = {}): InviteLink => ({
  id: 'abcd1234',
  secret: 'S3cretS3cretS3cret',
  mode: 'auto',
  expiresAt: null,
  createdAt: 0,
  ...o,
})

describe('invite links (M9-12)', () => {
  it('accepts the right id and secret', () => {
    expect(checkLink([link()], 'abcd1234', 'S3cretS3cretS3cret', 10)).toMatchObject({ ok: true })
  })
  it('refuses a wrong secret, an unknown or deleted link', () => {
    expect(checkLink([link()], 'abcd1234', 'S3cretS3cretS3creX', 10)).toEqual({ ok: false, error: 'link_not_found' })
    expect(checkLink([link()], 'zzzz9999', 'S3cretS3cretS3cret', 10)).toEqual({ ok: false, error: 'link_not_found' })
    expect(checkLink([], 'abcd1234', 'S3cretS3cretS3cret', 10)).toEqual({ ok: false, error: 'link_not_found' })
  })
  it('refuses an expired link', () => {
    expect(checkLink([link({ expiresAt: 5 })], 'abcd1234', 'S3cretS3cretS3cret', 10)).toEqual({
      ok: false,
      error: 'link_expired',
    })
    expect(checkLink([link({ expiresAt: 50 })], 'abcd1234', 'S3cretS3cretS3cret', 10)).toMatchObject({ ok: true })
  })
})

describe('GitHub App key (M9-12)', () => {
  it('wraps the PKCS#1 key GitHub gives into PKCS#8 that WebCrypto imports', async () => {
    const { generateKeyPairSync } = await import('node:crypto')
    const { pkcs8FromPem } = await import('../../worker/src/invites')
    const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
    const pkcs1 = privateKey.export({ type: 'pkcs1', format: 'pem' }) as string
    const pkcs8 = privateKey.export({ type: 'pkcs8', format: 'der' }) as Buffer
    expect(Buffer.from(pkcs8FromPem(pkcs1)).equals(pkcs8)).toBe(true)
    const key = await crypto.subtle.importKey(
      'pkcs8',
      pkcs8FromPem(pkcs1),
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['sign'],
    )
    expect(key.type).toBe('private')
  })
})
