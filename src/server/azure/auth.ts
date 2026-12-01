import { env } from 'cloudflare:workers'
import { decryptSecret, getSessionSecret } from '@/server/auth'
import { getRawSettings } from '@/server/db/queries'

export interface AzureCredentials {
  tenantId: string
  clientId: string
  clientSecret: string
  subscriptionIds: string[]
}

export interface AzureSubscription {
  subscriptionId: string
  displayName: string
  state: string
}

export async function resolveAzureCredentials(
  db: D1Database
): Promise<AzureCredentials | null> {
  const row = await getRawSettings(db)
  let tenantId = row?.azure_tenant_id || env.AZURE_TENANT_ID || ''
  let clientId = row?.azure_client_id || env.AZURE_CLIENT_ID || ''
  let clientSecret = env.AZURE_CLIENT_SECRET || ''

  if (row?.azure_client_secret_enc) {
    try {
      clientSecret = await decryptSecret(
        row.azure_client_secret_enc,
        getSessionSecret()
      )
    } catch {
      // Fall back to env secret if decryption fails (e.g., rotated SESSION_SECRET)
    }
  }

  let subscriptionIds: string[] = []
  if (row?.azure_subscription_ids) {
    try {
      const parsed = JSON.parse(row.azure_subscription_ids) as unknown
      if (Array.isArray(parsed)) {
        subscriptionIds = parsed.filter(
          (s): s is string => typeof s === 'string' && s.trim().length > 0
        )
      }
    } catch {
      subscriptionIds = []
    }
  }
  if (subscriptionIds.length === 0 && env.AZURE_SUBSCRIPTION_IDS) {
    subscriptionIds = env.AZURE_SUBSCRIPTION_IDS.split(',')
      .map((s) => s.trim())
      .filter(Boolean)
  }

  tenantId = tenantId.trim()
  clientId = clientId.trim()
  clientSecret = clientSecret.trim()

  if (!tenantId || !clientId || !clientSecret) {
    return null
  }

  return { tenantId, clientId, clientSecret, subscriptionIds }
}

export async function getAzureAccessToken(
  creds: Pick<AzureCredentials, 'tenantId' | 'clientId' | 'clientSecret'>
): Promise<string> {
  const tokenUrl = `https://login.microsoftonline.com/${encodeURIComponent(creds.tenantId)}/oauth2/v2.0/token`
  const body = new URLSearchParams({
    grant_type: 'client_credentials',
    client_id: creds.clientId,
    client_secret: creds.clientSecret,
    scope: 'https://management.azure.com/.default',
  })

  const res = await fetch(tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
    signal: AbortSignal.timeout(12000),
  })

  const text = await res.text()
  if (!res.ok) {
    let errMsg = `Azure AD authentication failed (${res.status})`
    try {
      const parsed = JSON.parse(text) as {
        error_description?: string
        error?: string
      }
      if (parsed.error_description) {
        errMsg = parsed.error_description.split('\r\n')[0] || errMsg
      }
    } catch {
      // ignore parse failure
    }
    throw new Error(errMsg)
  }

  const data = JSON.parse(text) as { access_token?: string }
  if (!data.access_token) {
    throw new Error('Azure AD token response missing access_token')
  }
  return data.access_token
}

export async function listAzureSubscriptions(
  token: string
): Promise<AzureSubscription[]> {
  const subs: AzureSubscription[] = []
  let url: string | null =
    'https://management.azure.com/subscriptions?api-version=2022-12-01'

  while (url) {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(12000),
    })
    if (!res.ok) {
      const msg = await res.text()
      throw new Error(
        `Failed to list Azure subscriptions (${res.status}): ${msg.slice(0, 200)}`
      )
    }
    const payload = (await res.json()) as {
      value?: Array<{
        subscriptionId?: string
        displayName?: string
        state?: string
      }>
      nextLink?: string
    }
    for (const s of payload.value ?? []) {
      if (s.subscriptionId) {
        subs.push({
          subscriptionId: s.subscriptionId,
          displayName: s.displayName || s.subscriptionId,
          state: s.state || 'Enabled',
        })
      }
    }
    url = payload.nextLink ?? null
  }

  return subs
}
