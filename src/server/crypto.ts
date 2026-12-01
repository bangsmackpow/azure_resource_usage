function toBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!)
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(input: string): Uint8Array<ArrayBuffer> {
  const padded =
    input.replace(/-/g, '+').replace(/_/g, '/') +
    '==='.slice((input.length + 3) % 4)
  const binary = atob(padded)
  const buffer = new ArrayBuffer(binary.length)
  const out = new Uint8Array(buffer)
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i)
  }
  return out
}

async function sha256Bytes(value: string): Promise<Uint8Array<ArrayBuffer>> {
  const data = new TextEncoder().encode(value)
  const digest = await crypto.subtle.digest('SHA-256', data)
  return new Uint8Array(digest)
}

export async function constantTimeStringCompare(
  a: string,
  b: string
): Promise<boolean> {
  const [ha, hb] = await Promise.all([sha256Bytes(a), sha256Bytes(b)])
  let diff = 0
  for (let i = 0; i < ha.length; i++) {
    diff |= ha[i]! ^ hb[i]!
  }
  return diff === 0
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  const keyBytes = await sha256Bytes(secret)
  return crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  )
}

export async function signSessionToken(
  payload: { sub: string; exp: number },
  secret: string
): Promise<string> {
  const encodedPayload = toBase64Url(
    new TextEncoder().encode(JSON.stringify(payload))
  )
  const key = await importHmacKey(secret)
  const sigBuf = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(encodedPayload)
  )
  const sig = toBase64Url(new Uint8Array(sigBuf))
  return `${encodedPayload}.${sig}`
}

export async function verifySessionToken(
  token: string | undefined | null,
  secret: string,
  nowMs = Date.now()
): Promise<{ sub: string; exp: number } | null> {
  if (!token || !token.includes('.')) return null
  const [encodedPayload, encodedSig] = token.split('.')
  if (!encodedPayload || !encodedSig) return null

  try {
    const key = await importHmacKey(secret)
    const sigBytes = fromBase64Url(encodedSig)
    const valid = await crypto.subtle.verify(
      'HMAC',
      key,
      sigBytes,
      new TextEncoder().encode(encodedPayload)
    )
    if (!valid) return null

    const jsonStr = new TextDecoder().decode(fromBase64Url(encodedPayload))
    const parsed = JSON.parse(jsonStr) as { sub?: string; exp?: number }
    if (!parsed.sub || typeof parsed.exp !== 'number') return null
    if (parsed.exp <= nowMs) return null
    return { sub: parsed.sub, exp: parsed.exp }
  } catch {
    return null
  }
}

async function deriveAesKey(secret: string): Promise<CryptoKey> {
  const keyBytes = await sha256Bytes(`aes:${secret}`)
  return crypto.subtle.importKey('raw', keyBytes, { name: 'AES-GCM' }, false, [
    'encrypt',
    'decrypt',
  ])
}

export async function encryptSecret(
  plaintext: string,
  secret: string
): Promise<string> {
  const key = await deriveAesKey(secret)
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const cipherBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    new TextEncoder().encode(plaintext)
  )
  return `${toBase64Url(iv)}.${toBase64Url(new Uint8Array(cipherBuf))}`
}

export async function decryptSecret(
  ciphertext: string,
  secret: string
): Promise<string> {
  const [ivPart, cipherPart] = ciphertext.split('.')
  if (!ivPart || !cipherPart) {
    throw new Error('Malformed encrypted secret')
  }
  const key = await deriveAesKey(secret)
  const iv = fromBase64Url(ivPart)
  const cipherBytes = fromBase64Url(cipherPart)
  const plainBuf = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv },
    key,
    cipherBytes
  )
  return new TextDecoder().decode(plainBuf)
}
