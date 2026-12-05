import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { SUPPORTED_CURRENCIES } from '@/lib/types'
import { getEncryptionKey, requireAuth } from '@/server/auth'
import {
  getAzureAccessToken,
  listAzureSubscriptions,
  resolveAzureCredentials,
} from '@/server/azure/auth'
import { encryptSecret } from '@/server/crypto'
import { getDb } from '@/server/db/client'
import { getUserSettings, upsertUserSettings } from '@/server/db/queries'

export const getSettingsFn = createServerFn({ method: 'GET' }).handler(
  async () => {
    const { user } = await requireAuth()
    const db = getDb()
    const settings = await getUserSettings(db, user.id)
    return { settings }
  }
)

export const updateSettingsFn = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      customerName: z.string().max(160).optional(),
      preparedBy: z.string().max(160).optional(),
      currencyCode: z.enum(SUPPORTED_CURRENCIES).optional(),
      hoursPerMonth: z.number().min(1).max(744).optional(),
      logoDataUrl: z.string().max(350000).nullable().optional(),
      azureTenantId: z.string().max(120).nullable().optional(),
      azureClientId: z.string().max(120).nullable().optional(),
      azureClientSecret: z.string().max(500).optional(),
      clearClientSecret: z.boolean().optional(),
      azureSubscriptionIds: z.array(z.string()).optional(),
    })
  )
  .handler(async ({ data }) => {
    const { user } = await requireAuth()
    const db = getDb()

    let azureClientSecretEnc: string | undefined
    if (data.azureClientSecret && data.azureClientSecret.trim().length > 0) {
      azureClientSecretEnc = await encryptSecret(
        data.azureClientSecret.trim(),
        getEncryptionKey()
      )
    }

    const updated = await upsertUserSettings(db, user.id, {
      customerName: data.customerName?.trim(),
      preparedBy: data.preparedBy?.trim(),
      currencyCode: data.currencyCode,
      hoursPerMonth: data.hoursPerMonth,
      logoDataUrl: data.logoDataUrl,
      azureTenantId: data.azureTenantId?.trim() || null,
      azureClientId: data.azureClientId?.trim() || null,
      azureClientSecretEnc,
      clearClientSecret: data.clearClientSecret,
      azureSubscriptionIds: data.azureSubscriptionIds,
    })

    return { settings: updated }
  })

export const testAzureConnectionFn = createServerFn({ method: 'POST' })
  .validator(
    z
      .object({
        tenantId: z.string().optional(),
        clientId: z.string().optional(),
        clientSecret: z.string().optional(),
      })
      .optional()
  )
  .handler(async ({ data }) => {
    const { user } = await requireAuth()
    const db = getDb()

    const saved = await resolveAzureCredentials(db, user.id)
    const tenantId = data?.tenantId?.trim() || saved?.tenantId || ''
    const clientId = data?.clientId?.trim() || saved?.clientId || ''
    const clientSecret = data?.clientSecret?.trim() || saved?.clientSecret || ''

    if (!tenantId || !clientId || !clientSecret) {
      return {
        ok: false as const,
        error:
          'Tenant ID, Client ID, and Client Secret are required to test your Azure connection.',
        subscriptions: [],
      }
    }

    try {
      const token = await getAzureAccessToken({
        tenantId,
        clientId,
        clientSecret,
      })
      const subscriptions = await listAzureSubscriptions(token)
      return {
        ok: true as const,
        subscriptions,
      }
    } catch (err) {
      return {
        ok: false as const,
        error: err instanceof Error ? err.message : 'Azure connection failed',
        subscriptions: [],
      }
    }
  })
