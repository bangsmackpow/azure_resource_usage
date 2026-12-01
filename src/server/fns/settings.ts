import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { SUPPORTED_CURRENCIES } from '@/lib/types'
import { encryptSecret, getSessionSecret, requireAuth } from '@/server/auth'
import {
  getAzureAccessToken,
  listAzureSubscriptions,
  resolveAzureCredentials,
} from '@/server/azure/auth'
import { ensureDbInitialized, getDb } from '@/server/db/client'
import {
  clearPriceCache,
  getPriceCacheStats,
  getSettings,
  upsertSettings,
} from '@/server/db/queries'

export const getSettingsFn = createServerFn({ method: 'GET' }).handler(
  async () => {
    await requireAuth()
    const db = getDb()
    await ensureDbInitialized(db)
    const [settings, cacheStats] = await Promise.all([
      getSettings(db),
      getPriceCacheStats(db),
    ])
    return { settings, cacheStats }
  }
)

export const updateSettingsFn = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      customerName: z.string().min(1).max(160).optional(),
      preparedBy: z.string().min(1).max(160).optional(),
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
    await requireAuth()
    const db = getDb()
    await ensureDbInitialized(db)

    let azureClientSecretEnc: string | undefined
    if (data.azureClientSecret && data.azureClientSecret.trim().length > 0) {
      azureClientSecretEnc = await encryptSecret(
        data.azureClientSecret.trim(),
        getSessionSecret()
      )
    }

    const updated = await upsertSettings(db, {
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
    await requireAuth()
    const db = getDb()
    await ensureDbInitialized(db)

    const saved = await resolveAzureCredentials(db)
    const tenantId = data?.tenantId?.trim() || saved?.tenantId || ''
    const clientId = data?.clientId?.trim() || saved?.clientId || ''
    const clientSecret = data?.clientSecret?.trim() || saved?.clientSecret || ''

    if (!tenantId || !clientId || !clientSecret) {
      return {
        ok: false as const,
        error:
          'Tenant ID, Client ID, and Client Secret are required to test the Azure connection.',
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

export const clearPriceCacheFn = createServerFn({ method: 'POST' }).handler(
  async () => {
    await requireAuth()
    const db = getDb()
    await clearPriceCache(db)
    const cacheStats = await getPriceCacheStats(db)
    return { ok: true, cacheStats }
  }
)
