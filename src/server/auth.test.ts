import { describe, expect, it } from 'vitest'
import {
  constantTimeStringCompare,
  decryptSecret,
  encryptSecret,
  signSessionToken,
  verifySessionToken,
} from '@/server/crypto'

describe('auth crypto helpers', () => {
  it('signs and verifies valid session tokens and rejects expired or tampered tokens', async () => {
    const secret = 'super-secret-key-for-testing-32-chars'
    const token = await signSessionToken(
      { sub: 'admin', exp: 2_000_000_000_000 },
      secret
    )

    const valid = await verifySessionToken(token, secret, 1_700_000_000_000)
    expect(valid).toEqual({ sub: 'admin', exp: 2_000_000_000_000 })

    const expired = await verifySessionToken(token, secret, 2_100_000_000_000)
    expect(expired).toBeNull()

    const wrongSecret = await verifySessionToken(
      token,
      'different-secret',
      1_700_000_000_000
    )
    expect(wrongSecret).toBeNull()

    const tampered = `${token.slice(0, -2)}xx`
    expect(
      await verifySessionToken(tampered, secret, 1_700_000_000_000)
    ).toBeNull()
  })

  it('encrypts and decrypts secrets via AES-GCM round-trip', async () => {
    const master = 'session-secret-123456'
    const plaintext = 'azure-spn-client-secret-value!@#'
    const cipher = await encryptSecret(plaintext, master)

    expect(cipher).not.toContain(plaintext)
    expect(cipher.split('.').length).toBe(2)

    const decrypted = await decryptSecret(cipher, master)
    expect(decrypted).toBe(plaintext)
  })

  it('compares strings in constant time', async () => {
    expect(await constantTimeStringCompare('pass123', 'pass123')).toBe(true)
    expect(await constantTimeStringCompare('pass123', 'pass124')).toBe(false)
  })
})
