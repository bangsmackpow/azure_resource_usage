import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { SUPPORTED_CURRENCIES } from '@/lib/types'
import { requireAuth } from '@/server/auth'
import {
  getAzureAccessToken,
  resolveAzureCredentials,
} from '@/server/azure/auth'
import {
  fetchResourceMonitorMetric,
  isMonitorEnrichable,
} from '@/server/azure/monitor'
import { fetchAzureInventory } from '@/server/azure/resourceGraph'
import {
  getSampleAzureEstate,
  parseUploadedInventory,
} from '@/server/azure/uploadParser'
import { getDb } from '@/server/db/client'
import {
  applyResourceOverride,
  countPendingSnapshotResources,
  createSnapshot,
  deleteSnapshot,
  getAccessibleSnapshot,
  getSnapshotResourcesByIds,
  getTeamBranding,
  getUserSettings,
  insertSnapshotResources,
  listAccessibleSnapshots,
  listPendingSnapshotResources,
  listSnapshotResources,
  listUserTeams,
  recomputeSnapshotTotals,
  renameSnapshot,
  resetSnapshotResourcesPending,
  setSnapshotSharing,
  updateResourceMonitorMetric,
  updateResourcePricingBatch,
  type ResourcePricingUpdate,
} from '@/server/db/queries'
import { priceResource } from '@/server/pricing/mapper'
import { createD1RetailFetcher } from '@/server/pricing/retailApi'

export const listSnapshotsFn = createServerFn({ method: 'GET' }).handler(
  async () => {
    const { user } = await requireAuth()
    const db = getDb()
    const [snapshots, settings, teams] = await Promise.all([
      listAccessibleSnapshots(db, user.id),
      getUserSettings(db, user.id),
      listUserTeams(db, user.id),
    ])
    return { snapshots, settings, teams }
  }
)

export const getSnapshotDetailFn = createServerFn({ method: 'GET' })
  .validator(
    z.object({
      snapshotId: z.string().min(1),
    })
  )
  .handler(async ({ data }) => {
    const { user } = await requireAuth()
    const db = getDb()

    const snapshot = await getAccessibleSnapshot(db, data.snapshotId, user.id)
    if (!snapshot) {
      throw new Error('Snapshot not found or access denied')
    }

    const [resources, settings, teamBranding] = await Promise.all([
      listSnapshotResources(db, data.snapshotId),
      getUserSettings(db, user.id),
      snapshot.teamId ? getTeamBranding(db, snapshot.teamId) : Promise.resolve(null),
    ])

    return { snapshot, resources, settings, teamBranding }
  })

export const shareSnapshotFn = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      snapshotId: z.string().min(1),
      teamId: z.string().min(1).nullable(),
    })
  )
  .handler(async ({ data }) => {
    const { user } = await requireAuth()
    const db = getDb()
    const snapshot = await setSnapshotSharing(
      db,
      data.snapshotId,
      user.id,
      data.teamId
    )
    return { snapshot }
  })

export const renameSnapshotFn = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      snapshotId: z.string().min(1),
      name: z.string().min(1).max(160),
      notes: z.string().max(1000).nullable().optional(),
    })
  )
  .handler(async ({ data }) => {
    const { user } = await requireAuth()
    const db = getDb()
    const snapshot = await renameSnapshot(
      db,
      data.snapshotId,
      user.id,
      data.name.trim(),
      data.notes
    )
    return { snapshot }
  })

export const deleteSnapshotFn = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      snapshotId: z.string().min(1),
    })
  )
  .handler(async ({ data }) => {
    const { user } = await requireAuth()
    const db = getDb()
    await deleteSnapshot(db, data.snapshotId, user.id)
    return { ok: true }
  })

export const createSnapshotFromSampleFn = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      name: z.string().min(1).max(160).optional(),
      teamId: z.string().min(1).nullable().optional(),
      currencyCode: z.enum(SUPPORTED_CURRENCIES).optional(),
      hoursPerMonth: z.number().min(1).max(744).optional(),
    })
  )
  .handler(async ({ data }) => {
    const { user } = await requireAuth()
    const db = getDb()
    const settings = await getUserSettings(db, user.id)

    const resources = getSampleAzureEstate()
    const subCount = new Set(resources.map((r) => r.subscriptionId)).size
    const snapshotId = crypto.randomUUID()

    const snapshot = await createSnapshot(db, {
      id: snapshotId,
      ownerUserId: user.id,
      teamId: data.teamId ?? null,
      cloudProvider: 'azure',
      name:
        data.name?.trim() ||
        `Sample Enterprise Estate (${new Date().toISOString().slice(0, 10)})`,
      source: 'sample',
      currencyCode: data.currencyCode ?? settings.currencyCode,
      hoursPerMonth: data.hoursPerMonth ?? settings.hoursPerMonth,
      subscriptionCount: subCount,
      resourceCount: resources.length,
      notes:
        'Built-in 31-resource sample Azure deployment priced live against the Azure Retail Prices API.',
    })

    await insertSnapshotResources(db, snapshotId, resources)
    return { snapshot, monitorEligibleIds: [] as string[] }
  })

export const createSnapshotFromUploadFn = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      name: z.string().min(1).max(160),
      teamId: z.string().min(1).nullable().optional(),
      filename: z.string().min(1),
      content: z.string().min(1),
      currencyCode: z.enum(SUPPORTED_CURRENCIES).optional(),
      hoursPerMonth: z.number().min(1).max(744).optional(),
    })
  )
  .handler(async ({ data }) => {
    const { user } = await requireAuth()
    const db = getDb()
    const settings = await getUserSettings(db, user.id)

    const parsed = parseUploadedInventory(data.content, data.filename)
    const subCount = new Set(parsed.resources.map((r) => r.subscriptionId)).size
    const snapshotId = crypto.randomUUID()

    const snapshot = await createSnapshot(db, {
      id: snapshotId,
      ownerUserId: user.id,
      teamId: data.teamId ?? null,
      cloudProvider: 'azure',
      name: data.name.trim(),
      source: parsed.format === 'json' ? 'upload_json' : 'upload_csv',
      currencyCode: data.currencyCode ?? settings.currencyCode,
      hoursPerMonth: data.hoursPerMonth ?? settings.hoursPerMonth,
      subscriptionCount: subCount,
      resourceCount: parsed.resources.length,
      notes: `Imported from ${data.filename} (${parsed.resources.length} resources)`,
    })

    await insertSnapshotResources(db, snapshotId, parsed.resources)
    return { snapshot, monitorEligibleIds: [] as string[] }
  })

export const createSnapshotFromAzureLiveFn = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      name: z.string().min(1).max(160),
      teamId: z.string().min(1).nullable().optional(),
      subscriptionIds: z.array(z.string()).optional(),
      currencyCode: z.enum(SUPPORTED_CURRENCIES).optional(),
      hoursPerMonth: z.number().min(1).max(744).optional(),
    })
  )
  .handler(async ({ data }) => {
    const { user } = await requireAuth()
    const db = getDb()
    const [settings, creds] = await Promise.all([
      getUserSettings(db, user.id),
      resolveAzureCredentials(db, user.id),
    ])

    if (!creds) {
      throw new Error(
        'Your private Azure Service Principal credentials are not configured. Go to Settings to add your Tenant ID, Client ID, and Client Secret.'
      )
    }

    const token = await getAzureAccessToken(creds)
    const filterSubs =
      data.subscriptionIds && data.subscriptionIds.length > 0
        ? data.subscriptionIds
        : creds.subscriptionIds

    const inventory = await fetchAzureInventory(token, filterSubs)
    const snapshotId = crypto.randomUUID()

    const snapshot = await createSnapshot(db, {
      id: snapshotId,
      ownerUserId: user.id,
      teamId: data.teamId ?? null,
      cloudProvider: 'azure',
      name: data.name.trim(),
      source: 'azure_live',
      currencyCode: data.currencyCode ?? settings.currencyCode,
      hoursPerMonth: data.hoursPerMonth ?? settings.hoursPerMonth,
      subscriptionCount: inventory.subscriptions.length,
      resourceCount: inventory.resources.length,
      notes: `Live Azure sync across ${inventory.subscriptions.map((s) => s.displayName).join(', ')}`,
    })

    await insertSnapshotResources(db, snapshotId, inventory.resources)

    const storedResources = await listSnapshotResources(db, snapshotId)
    const monitorEligibleIds = storedResources
      .filter((r) => isMonitorEnrichable(r.resourceType))
      .map((r) => r.id)

    return { snapshot, monitorEligibleIds }
  })

export const enrichMonitorBatchFn = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      snapshotId: z.string().min(1),
      resourceIds: z.array(z.string()).max(10),
    })
  )
  .handler(async ({ data }) => {
    const { user } = await requireAuth()
    const db = getDb()
    const snapshot = await getAccessibleSnapshot(db, data.snapshotId, user.id)
    if (!snapshot) {
      throw new Error('Snapshot not found or access denied')
    }

    const creds = await resolveAzureCredentials(db, user.id)
    if (!creds || data.resourceIds.length === 0) {
      return { enriched: 0 }
    }

    const token = await getAzureAccessToken(creds)
    const resources = await getSnapshotResourcesByIds(
      db,
      data.snapshotId,
      data.resourceIds
    )

    let enriched = 0
    await Promise.all(
      resources.map(async (res) => {
        const metric = await fetchResourceMonitorMetric(token, res)
        if (metric) {
          await updateResourceMonitorMetric(db, res.id, metric)
          enriched++
        }
      })
    )

    return { enriched }
  })

export const priceSnapshotBatchFn = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      snapshotId: z.string().min(1),
      limit: z.number().int().min(1).max(20).optional(),
      forceRefresh: z.boolean().optional(),
    })
  )
  .handler(async ({ data }) => {
    const { user } = await requireAuth()
    const db = getDb()
    const snapshot = await getAccessibleSnapshot(db, data.snapshotId, user.id)
    if (!snapshot) {
      throw new Error('Snapshot not found or access denied')
    }

    const batchLimit = data.limit ?? 12
    const pending = await listPendingSnapshotResources(
      db,
      data.snapshotId,
      batchLimit
    )

    if (pending.length === 0) {
      const updated = await recomputeSnapshotTotals(
        db,
        data.snapshotId,
        user.id
      )
      return {
        processed: 0,
        remaining: 0,
        total: snapshot.resourceCount,
        snapshot: updated ?? snapshot,
      }
    }

    const fetcher = createD1RetailFetcher(
      db,
      snapshot.currencyCode,
      data.forceRefresh ?? false
    )

    const updates: ResourcePricingUpdate[] = []
    for (const resource of pending) {
      const result = await priceResource(
        resource,
        snapshot.hoursPerMonth,
        fetcher
      )
      updates.push({
        id: resource.id,
        pricingStatus: result.pricingStatus,
        pricingBasis: result.pricingBasis,
        meterName: result.meterName,
        productName: result.productName,
        unitOfMeasure: result.unitOfMeasure,
        quantity: result.quantity,
        unitPricePayg: result.unitPricePayg,
        monthlyPayg: result.monthlyPayg,
        monthlyRi1y: result.monthlyRi1y,
        monthlyRi3y: result.monthlyRi3y,
        ri1yEligible: result.ri1yEligible,
        ri3yEligible: result.ri3yEligible,
        ri1yType: result.ri1yType,
        ri3yType: result.ri3yType,
        rawRetailItems: result.matchedItems,
      })
    }

    await updateResourcePricingBatch(db, updates)
    const [remaining, updatedSnapshot] = await Promise.all([
      countPendingSnapshotResources(db, data.snapshotId),
      recomputeSnapshotTotals(db, data.snapshotId, user.id),
    ])

    return {
      processed: updates.length,
      remaining,
      total: snapshot.resourceCount,
      snapshot: updatedSnapshot ?? snapshot,
    }
  })

export const resetSnapshotPricingFn = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      snapshotId: z.string().min(1),
      preserveOverrides: z.boolean().optional(),
      currencyCode: z.enum(SUPPORTED_CURRENCIES).optional(),
      hoursPerMonth: z.number().min(1).max(744).optional(),
    })
  )
  .handler(async ({ data }) => {
    const { user } = await requireAuth()
    const db = getDb()
    await resetSnapshotResourcesPending(db, data.snapshotId, user.id, {
      preserveOverrides: data.preserveOverrides ?? true,
      currencyCode: data.currencyCode,
      hoursPerMonth: data.hoursPerMonth,
    })
    const remaining = await countPendingSnapshotResources(db, data.snapshotId)
    return { ok: true, remaining }
  })

export const overrideResourceFn = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      resourceId: z.string().min(1),
      overrideMonthlyPayg: z.number().min(0).nullable().optional(),
      overrideQuantity: z.number().min(0).nullable().optional(),
      overrideNotes: z.string().max(500).nullable().optional(),
      clearOverride: z.boolean().optional(),
    })
  )
  .handler(async ({ data }) => {
    const { user } = await requireAuth()
    const db = getDb()
    const actorName = user.name || user.email
    const updated = await applyResourceOverride(
      db,
      data.resourceId,
      user.id,
      actorName,
      {
        overrideMonthlyPayg: data.overrideMonthlyPayg,
        overrideQuantity: data.overrideQuantity,
        overrideNotes: data.overrideNotes,
        clearOverride: data.clearOverride,
      }
    )
    if (!updated) {
      throw new Error('Resource not found')
    }

    // If override was cleared, immediately re-price that single resource
    if (data.clearOverride) {
      const snapshot = await getAccessibleSnapshot(
        db,
        updated.snapshotId,
        user.id
      )
      if (snapshot) {
        const fetcher = createD1RetailFetcher(db, snapshot.currencyCode, false)
        const result = await priceResource(
          updated,
          snapshot.hoursPerMonth,
          fetcher
        )
        await updateResourcePricingBatch(db, [
          {
            id: updated.id,
            pricingStatus: result.pricingStatus,
            pricingBasis: result.pricingBasis,
            meterName: result.meterName,
            productName: result.productName,
            unitOfMeasure: result.unitOfMeasure,
            quantity: result.quantity,
            unitPricePayg: result.unitPricePayg,
            monthlyPayg: result.monthlyPayg,
            monthlyRi1y: result.monthlyRi1y,
            monthlyRi3y: result.monthlyRi3y,
            ri1yEligible: result.ri1yEligible,
            ri3yEligible: result.ri3yEligible,
            ri1yType: result.ri1yType,
            ri3yType: result.ri3yType,
            rawRetailItems: result.matchedItems,
          },
        ])
        await recomputeSnapshotTotals(db, updated.snapshotId, user.id)
      }
    }

    const snapshot = await getAccessibleSnapshot(
      db,
      updated.snapshotId,
      user.id
    )
    return { resource: updated, snapshot }
  })
