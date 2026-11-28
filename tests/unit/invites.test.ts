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
