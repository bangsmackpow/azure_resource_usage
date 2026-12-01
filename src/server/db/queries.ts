import type {
  AppSettings,
  CommitmentType,
  CompactResourceProperties,
  NormalizedAzureResource,
  PricingStatus,
  RetailPriceItem,
  ServiceCategory,
  SnapshotResource,
  SnapshotSource,
  SnapshotSummary,
} from '@/lib/types'

interface SettingsRow {
  id: string
  customer_name: string
  prepared_by: string
  currency_code: string
  hours_per_month: number
  logo_data_url: string | null
  azure_tenant_id: string | null
  azure_client_id: string | null
  azure_client_secret_enc: string | null
  azure_subscription_ids: string
  updated_at: string
}

interface SnapshotRow {
  id: string
  name: string
  source: string
  currency_code: string
  hours_per_month: number
  subscription_count: number
  resource_count: number
  priced_count: number
  estimated_count: number
  unmapped_count: number
  free_count: number
  total_monthly_payg: number
  total_monthly_ri1y: number
  total_monthly_ri3y: number
  notes: string | null
  created_at: string
}

interface SnapshotResourceRow {
  id: string
  snapshot_id: string
  arm_id: string
  subscription_id: string
  subscription_name: string | null
  resource_group: string
  name: string
  resource_type: string
  service_category: string
  location: string
  sku_name: string | null
  sku_tier: string | null
  kind: string | null
  power_state: string | null
  tags_json: string
  properties_json: string
  pricing_status: string
  pricing_basis: string | null
  meter_name: string | null
  product_name: string | null
  unit_of_measure: string | null
  quantity: number
  unit_price_payg: number
  monthly_payg: number
  monthly_ri1y: number
  monthly_ri3y: number
  ri1y_eligible: number
  ri3y_eligible: number
  ri1y_type: string | null
  ri3y_type: string | null
  monitor_metric_name: string | null
  monitor_metric_value: number | null
  monitor_metric_unit: string | null
  is_overridden: number
  override_monthly_payg: number | null
  override_quantity: number | null
  override_notes: string | null
  raw_retail_items_json: string | null
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback
  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

function mapSnapshotRow(row: SnapshotRow): SnapshotSummary {
  return {
    id: row.id,
    name: row.name,
    source: row.source as SnapshotSource,
    currencyCode: row.currency_code,
    hoursPerMonth: row.hours_per_month,
    subscriptionCount: row.subscription_count,
    resourceCount: row.resource_count,
    pricedCount: row.priced_count,
    estimatedCount: row.estimated_count,
    unmappedCount: row.unmapped_count,
    freeCount: row.free_count,
    totalMonthlyPayg: row.total_monthly_payg,
    totalMonthlyRi1y: row.total_monthly_ri1y,
    totalMonthlyRi3y: row.total_monthly_ri3y,
    notes: row.notes,
    createdAt: row.created_at,
  }
}

function mapResourceRow(row: SnapshotResourceRow): SnapshotResource {
  return {
    id: row.id,
    snapshotId: row.snapshot_id,
    armId: row.arm_id,
    subscriptionId: row.subscription_id,
    subscriptionName: row.subscription_name,
    resourceGroup: row.resource_group,
    name: row.name,
    resourceType: row.resource_type,
    serviceCategory: row.service_category as ServiceCategory,
    location: row.location,
    skuName: row.sku_name,
    skuTier: row.sku_tier,
    kind: row.kind,
    powerState: row.power_state,
    tags: safeJsonParse<Record<string, string>>(row.tags_json, {}),
    properties: safeJsonParse<CompactResourceProperties>(
      row.properties_json,
      {}
    ),
    pricingStatus: row.pricing_status as PricingStatus,
    pricingBasis: row.pricing_basis,
    meterName: row.meter_name,
    productName: row.product_name,
    unitOfMeasure: row.unit_of_measure,
    quantity: row.quantity,
    unitPricePayg: row.unit_price_payg,
    monthlyPayg: row.monthly_payg,
    monthlyRi1y: row.monthly_ri1y,
    monthlyRi3y: row.monthly_ri3y,
    ri1yEligible: row.ri1y_eligible === 1,
    ri3yEligible: row.ri3y_eligible === 1,
    ri1yType: (row.ri1y_type as CommitmentType) ?? null,
    ri3yType: (row.ri3y_type as CommitmentType) ?? null,
    monitorMetricName: row.monitor_metric_name,
    monitorMetricValue: row.monitor_metric_value,
    monitorMetricUnit: row.monitor_metric_unit,
    isOverridden: row.is_overridden === 1,
    overrideMonthlyPayg: row.override_monthly_payg,
    overrideQuantity: row.override_quantity,
    overrideNotes: row.override_notes,
    rawRetailItems: safeJsonParse<RetailPriceItem[]>(
      row.raw_retail_items_json,
      []
    ),
  }
}

export async function getRawSettings(
  db: D1Database
): Promise<SettingsRow | null> {
  const row = await db
    .prepare('SELECT * FROM settings WHERE id = ?')
    .bind('default')
    .first<SettingsRow>()
  return row ?? null
}

export async function getSettings(db: D1Database): Promise<AppSettings> {
  const row = await getRawSettings(db)
  if (!row) {
    return {
      id: 'default',
      customerName: 'Customer Organization',
      preparedBy: 'Cloud Advisory Practice',
      currencyCode: 'USD',
      hoursPerMonth: 730,
      logoDataUrl: null,
      azureTenantId: null,
      azureClientId: null,
      hasClientSecret: false,
      azureSubscriptionIds: [],
      updatedAt: new Date().toISOString(),
    }
  }
  return {
    id: row.id,
    customerName: row.customer_name,
    preparedBy: row.prepared_by,
    currencyCode: row.currency_code,
    hoursPerMonth: row.hours_per_month,
    logoDataUrl: row.logo_data_url,
    azureTenantId: row.azure_tenant_id,
    azureClientId: row.azure_client_id,
    hasClientSecret: Boolean(row.azure_client_secret_enc),
    azureSubscriptionIds: safeJsonParse<string[]>(
      row.azure_subscription_ids,
      []
    ),
    updatedAt: row.updated_at,
  }
}

export async function upsertSettings(
  db: D1Database,
  patch: {
    customerName?: string
    preparedBy?: string
    currencyCode?: string
    hoursPerMonth?: number
    logoDataUrl?: string | null
    azureTenantId?: string | null
    azureClientId?: string | null
    azureClientSecretEnc?: string | null
    clearClientSecret?: boolean
    azureSubscriptionIds?: string[]
  }
): Promise<AppSettings> {
  const existing = await getRawSettings(db)
  const now = new Date().toISOString()

  const customerName =
    patch.customerName ?? existing?.customer_name ?? 'Customer Organization'
  const preparedBy =
    patch.preparedBy ?? existing?.prepared_by ?? 'Cloud Advisory Practice'
  const currencyCode = patch.currencyCode ?? existing?.currency_code ?? 'USD'
  const hoursPerMonth = patch.hoursPerMonth ?? existing?.hours_per_month ?? 730
  const logoDataUrl =
    patch.logoDataUrl !== undefined
      ? patch.logoDataUrl
      : (existing?.logo_data_url ?? null)
  const azureTenantId =
    patch.azureTenantId !== undefined
      ? patch.azureTenantId
      : (existing?.azure_tenant_id ?? null)
  const azureClientId =
    patch.azureClientId !== undefined
      ? patch.azureClientId
      : (existing?.azure_client_id ?? null)

  let azureClientSecretEnc = existing?.azure_client_secret_enc ?? null
  if (patch.clearClientSecret) {
    azureClientSecretEnc = null
  } else if (patch.azureClientSecretEnc !== undefined) {
    azureClientSecretEnc = patch.azureClientSecretEnc
  }

  const azureSubscriptionIds =
    patch.azureSubscriptionIds !== undefined
      ? JSON.stringify(patch.azureSubscriptionIds)
      : (existing?.azure_subscription_ids ?? '[]')

  await db
    .prepare(
      `INSERT INTO settings (
        id, customer_name, prepared_by, currency_code, hours_per_month,
        logo_data_url, azure_tenant_id, azure_client_id, azure_client_secret_enc,
        azure_subscription_ids, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        customer_name = excluded.customer_name,
        prepared_by = excluded.prepared_by,
        currency_code = excluded.currency_code,
        hours_per_month = excluded.hours_per_month,
        logo_data_url = excluded.logo_data_url,
        azure_tenant_id = excluded.azure_tenant_id,
        azure_client_id = excluded.azure_client_id,
        azure_client_secret_enc = excluded.azure_client_secret_enc,
        azure_subscription_ids = excluded.azure_subscription_ids,
        updated_at = excluded.updated_at`
    )
    .bind(
      'default',
      customerName,
      preparedBy,
      currencyCode,
      hoursPerMonth,
      logoDataUrl,
      azureTenantId,
      azureClientId,
      azureClientSecretEnc,
      azureSubscriptionIds,
      now
    )
    .run()

  return getSettings(db)
}

export async function listSnapshots(db: D1Database): Promise<SnapshotSummary[]> {
  const res = await db
    .prepare('SELECT * FROM snapshots ORDER BY created_at DESC')
    .all<SnapshotRow>()
  return (res.results ?? []).map(mapSnapshotRow)
}

export async function getSnapshot(
  db: D1Database,
  id: string
): Promise<SnapshotSummary | null> {
  const row = await db
    .prepare('SELECT * FROM snapshots WHERE id = ?')
    .bind(id)
    .first<SnapshotRow>()
  return row ? mapSnapshotRow(row) : null
}

export async function createSnapshot(
  db: D1Database,
  input: {
    id: string
    name: string
    source: SnapshotSource
    currencyCode: string
    hoursPerMonth: number
    subscriptionCount: number
    resourceCount: number
    notes?: string | null
  }
): Promise<SnapshotSummary> {
  const createdAt = new Date().toISOString()
  await db
    .prepare(
      `INSERT INTO snapshots (
        id, name, source, currency_code, hours_per_month,
        subscription_count, resource_count, priced_count, estimated_count,
        unmapped_count, free_count, total_monthly_payg, total_monthly_ri1y,
        total_monthly_ri3y, notes, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 0, 0, 0, 0, ?, ?)`
    )
    .bind(
      input.id,
      input.name,
      input.source,
      input.currencyCode,
      input.hoursPerMonth,
      input.subscriptionCount,
      input.resourceCount,
      input.notes ?? null,
      createdAt
    )
    .run()

  const created = await getSnapshot(db, input.id)
  if (!created) throw new Error('Failed to create snapshot')
  return created
}

export async function renameSnapshot(
  db: D1Database,
  id: string,
  name: string,
  notes?: string | null
): Promise<void> {
  await db
    .prepare('UPDATE snapshots SET name = ?, notes = ? WHERE id = ?')
    .bind(name, notes ?? null, id)
    .run()
}

export async function deleteSnapshot(db: D1Database, id: string): Promise<void> {
  await db
    .prepare('DELETE FROM snapshot_resources WHERE snapshot_id = ?')
    .bind(id)
    .run()
  await db.prepare('DELETE FROM snapshots WHERE id = ?').bind(id).run()
}

export async function insertSnapshotResources(
  db: D1Database,
  snapshotId: string,
  resources: NormalizedAzureResource[]
): Promise<void> {
  if (resources.length === 0) return

  const stmt = db.prepare(
    `INSERT INTO snapshot_resources (
      id, snapshot_id, arm_id, subscription_id, subscription_name,
      resource_group, name, resource_type, service_category, location,
      sku_name, sku_tier, kind, power_state, tags_json, properties_json,
      pricing_status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`
  )

  const CHUNK_SIZE = 40
  for (let i = 0; i < resources.length; i += CHUNK_SIZE) {
    const chunk = resources.slice(i, i + CHUNK_SIZE)
    const batch = chunk.map((r) =>
      stmt.bind(
        crypto.randomUUID(),
        snapshotId,
        r.armId,
        r.subscriptionId,
        r.subscriptionName,
        r.resourceGroup,
        r.name,
        r.resourceType,
        r.serviceCategory,
        r.location,
        r.skuName,
        r.skuTier,
        r.kind,
        r.powerState,
        JSON.stringify(r.tags ?? {}),
        JSON.stringify(r.properties ?? {})
      )
    )
    await db.batch(batch)
  }
}

export async function listSnapshotResources(
  db: D1Database,
  snapshotId: string
): Promise<SnapshotResource[]> {
  const res = await db
    .prepare(
      'SELECT * FROM snapshot_resources WHERE snapshot_id = ? ORDER BY monthly_payg DESC, name ASC'
    )
    .bind(snapshotId)
    .all<SnapshotResourceRow>()
  return (res.results ?? []).map(mapResourceRow)
}

export async function listPendingSnapshotResources(
  db: D1Database,
  snapshotId: string,
  limit: number
): Promise<SnapshotResource[]> {
  const res = await db
    .prepare(
      `SELECT * FROM snapshot_resources
       WHERE snapshot_id = ? AND pricing_status = 'pending'
       LIMIT ?`
    )
    .bind(snapshotId, limit)
    .all<SnapshotResourceRow>()
  return (res.results ?? []).map(mapResourceRow)
}

export async function countPendingSnapshotResources(
  db: D1Database,
  snapshotId: string
): Promise<number> {
  const row = await db
    .prepare(
      `SELECT COUNT(*) as cnt FROM snapshot_resources
       WHERE snapshot_id = ? AND pricing_status = 'pending'`
    )
    .bind(snapshotId)
    .first<{ cnt: number }>()
  return row?.cnt ?? 0
}

export async function getSnapshotResource(
  db: D1Database,
  id: string
): Promise<SnapshotResource | null> {
  const row = await db
    .prepare('SELECT * FROM snapshot_resources WHERE id = ?')
    .bind(id)
    .first<SnapshotResourceRow>()
  return row ? mapResourceRow(row) : null
}

export async function getSnapshotResourcesByIds(
  db: D1Database,
  snapshotId: string,
  ids: string[]
): Promise<SnapshotResource[]> {
  if (ids.length === 0) return []
  const placeholders = ids.map(() => '?').join(',')
  const res = await db
    .prepare(
      `SELECT * FROM snapshot_resources WHERE snapshot_id = ? AND id IN (${placeholders})`
    )
    .bind(snapshotId, ...ids)
    .all<SnapshotResourceRow>()
  return (res.results ?? []).map(mapResourceRow)
}

export async function updateResourceMonitorMetric(
  db: D1Database,
  id: string,
  metric: { name: string; value: number; unit: string }
): Promise<void> {
  await db
    .prepare(
      `UPDATE snapshot_resources
       SET monitor_metric_name = ?, monitor_metric_value = ?, monitor_metric_unit = ?
       WHERE id = ?`
    )
    .bind(metric.name, metric.value, metric.unit, id)
    .run()
}

export interface ResourcePricingUpdate {
  id: string
  pricingStatus: PricingStatus
  pricingBasis: string | null
  meterName: string | null
  productName: string | null
  unitOfMeasure: string | null
  quantity: number
  unitPricePayg: number
  monthlyPayg: number
  monthlyRi1y: number
  monthlyRi3y: number
  ri1yEligible: boolean
  ri3yEligible: boolean
  ri1yType: CommitmentType
  ri3yType: CommitmentType
  rawRetailItems: RetailPriceItem[]
}

export async function updateResourcePricingBatch(
  db: D1Database,
  updates: ResourcePricingUpdate[]
): Promise<void> {
  if (updates.length === 0) return
  const stmt = db.prepare(
    `UPDATE snapshot_resources SET
      pricing_status = ?,
      pricing_basis = ?,
      meter_name = ?,
      product_name = ?,
      unit_of_measure = ?,
      quantity = ?,
      unit_price_payg = ?,
      monthly_payg = ?,
      monthly_ri1y = ?,
      monthly_ri3y = ?,
      ri1y_eligible = ?,
      ri3y_eligible = ?,
      ri1y_type = ?,
      ri3y_type = ?,
      raw_retail_items_json = ?
    WHERE id = ?`
  )

  const CHUNK_SIZE = 30
  for (let i = 0; i < updates.length; i += CHUNK_SIZE) {
    const chunk = updates.slice(i, i + CHUNK_SIZE)
    await db.batch(
      chunk.map((u) =>
        stmt.bind(
          u.pricingStatus,
          u.pricingBasis,
          u.meterName,
          u.productName,
          u.unitOfMeasure,
          u.quantity,
          u.unitPricePayg,
          u.monthlyPayg,
          u.monthlyRi1y,
          u.monthlyRi3y,
          u.ri1yEligible ? 1 : 0,
          u.ri3yEligible ? 1 : 0,
          u.ri1yType,
          u.ri3yType,
          JSON.stringify(u.rawRetailItems.slice(0, 12)),
          u.id
        )
      )
    )
  }
}

export async function resetSnapshotResourcesPending(
  db: D1Database,
  snapshotId: string,
  opts?: { preserveOverrides?: boolean; currencyCode?: string; hoursPerMonth?: number }
): Promise<void> {
  if (opts?.preserveOverrides) {
    await db
      .prepare(
        `UPDATE snapshot_resources
         SET pricing_status = 'pending'
         WHERE snapshot_id = ? AND is_overridden = 0`
      )
      .bind(snapshotId)
      .run()
  } else {
    await db
      .prepare(
        `UPDATE snapshot_resources
         SET pricing_status = 'pending',
             is_overridden = 0,
             override_monthly_payg = NULL,
             override_quantity = NULL,
             override_notes = NULL
         WHERE snapshot_id = ?`
      )
      .bind(snapshotId)
      .run()
  }

  if (opts?.currencyCode || opts?.hoursPerMonth) {
    const snap = await getSnapshot(db, snapshotId)
    if (snap) {
      await db
        .prepare(
          'UPDATE snapshots SET currency_code = ?, hours_per_month = ? WHERE id = ?'
        )
        .bind(
          opts.currencyCode ?? snap.currencyCode,
          opts.hoursPerMonth ?? snap.hoursPerMonth,
          snapshotId
        )
        .run()
    }
  }
}

export async function applyResourceOverride(
  db: D1Database,
  resourceId: string,
  input: {
    overrideMonthlyPayg?: number | null
    overrideQuantity?: number | null
    overrideNotes?: string | null
    clearOverride?: boolean
  }
): Promise<SnapshotResource | null> {
  const existing = await getSnapshotResource(db, resourceId)
  if (!existing) return null

  if (input.clearOverride) {
    await db
      .prepare(
        `UPDATE snapshot_resources
         SET is_overridden = 0,
             override_monthly_payg = NULL,
             override_quantity = NULL,
             override_notes = NULL,
             pricing_status = 'pending'
         WHERE id = ?`
      )
      .bind(resourceId)
      .run()
    return getSnapshotResource(db, resourceId)
  }

  let nextQuantity = existing.quantity
  let nextMonthlyPayg = existing.monthlyPayg
  let nextMonthlyRi1y = existing.monthlyRi1y
  let nextMonthlyRi3y = existing.monthlyRi3y
  let nextBasis = existing.pricingBasis

  const ri1yRatio =
    existing.monthlyPayg > 0 ? existing.monthlyRi1y / existing.monthlyPayg : 1
  const ri3yRatio =
    existing.monthlyPayg > 0 ? existing.monthlyRi3y / existing.monthlyPayg : 1

  if (
    input.overrideMonthlyPayg !== undefined &&
    input.overrideMonthlyPayg !== null
  ) {
    nextMonthlyPayg = Math.max(0, input.overrideMonthlyPayg)
    nextMonthlyRi1y = existing.ri1yEligible
      ? Number((nextMonthlyPayg * ri1yRatio).toFixed(4))
      : nextMonthlyPayg
    nextMonthlyRi3y = existing.ri3yEligible
      ? Number((nextMonthlyPayg * ri3yRatio).toFixed(4))
      : nextMonthlyPayg
    nextBasis = `Manual monthly override${input.overrideNotes ? `: ${input.overrideNotes}` : ''}`
  } else if (
    input.overrideQuantity !== undefined &&
    input.overrideQuantity !== null
  ) {
    nextQuantity = Math.max(0, input.overrideQuantity)
    nextMonthlyPayg = Number((nextQuantity * existing.unitPricePayg).toFixed(4))
    nextMonthlyRi1y = existing.ri1yEligible
      ? Number((nextMonthlyPayg * ri1yRatio).toFixed(4))
      : nextMonthlyPayg
    nextMonthlyRi3y = existing.ri3yEligible
      ? Number((nextMonthlyPayg * ri3yRatio).toFixed(4))
      : nextMonthlyPayg
    nextBasis = `Manual quantity override (${nextQuantity} ${existing.unitOfMeasure || 'units'})`
  }

  await db
    .prepare(
      `UPDATE snapshot_resources SET
        pricing_status = 'manual_override',
        pricing_basis = ?,
        quantity = ?,
        monthly_payg = ?,
        monthly_ri1y = ?,
        monthly_ri3y = ?,
        is_overridden = 1,
        override_monthly_payg = ?,
        override_quantity = ?,
        override_notes = ?
      WHERE id = ?`
    )
    .bind(
      nextBasis,
      nextQuantity,
      nextMonthlyPayg,
      nextMonthlyRi1y,
      nextMonthlyRi3y,
      input.overrideMonthlyPayg ?? null,
      input.overrideQuantity ?? null,
      input.overrideNotes ?? null,
      resourceId
    )
    .run()

  await recomputeSnapshotTotals(db, existing.snapshotId)
  return getSnapshotResource(db, resourceId)
}

export async function recomputeSnapshotTotals(
  db: D1Database,
  snapshotId: string
): Promise<SnapshotSummary | null> {
  const agg = await db
    .prepare(
      `SELECT
        COUNT(*) as resource_count,
        COUNT(DISTINCT subscription_id) as subscription_count,
        SUM(CASE WHEN pricing_status IN ('exact', 'manual_override') THEN 1 ELSE 0 END) as priced_count,
        SUM(CASE WHEN pricing_status IN ('monitor_estimated', 'assumption_estimated') THEN 1 ELSE 0 END) as estimated_count,
        SUM(CASE WHEN pricing_status = 'unmapped' THEN 1 ELSE 0 END) as unmapped_count,
        SUM(CASE WHEN pricing_status = 'free' THEN 1 ELSE 0 END) as free_count,
        COALESCE(SUM(monthly_payg), 0) as total_monthly_payg,
        COALESCE(SUM(monthly_ri1y), 0) as total_monthly_ri1y,
        COALESCE(SUM(monthly_ri3y), 0) as total_monthly_ri3y
      FROM snapshot_resources
      WHERE snapshot_id = ?`
    )
    .bind(snapshotId)
    .first<{
      resource_count: number
      subscription_count: number
      priced_count: number
      estimated_count: number
      unmapped_count: number
      free_count: number
      total_monthly_payg: number
      total_monthly_ri1y: number
      total_monthly_ri3y: number
    }>()

  if (!agg) return null

  await db
    .prepare(
      `UPDATE snapshots SET
        subscription_count = ?,
        resource_count = ?,
        priced_count = ?,
        estimated_count = ?,
        unmapped_count = ?,
        free_count = ?,
        total_monthly_payg = ?,
        total_monthly_ri1y = ?,
        total_monthly_ri3y = ?
      WHERE id = ?`
    )
    .bind(
      agg.subscription_count ?? 0,
      agg.resource_count ?? 0,
      agg.priced_count ?? 0,
      agg.estimated_count ?? 0,
      agg.unmapped_count ?? 0,
      agg.free_count ?? 0,
      Number((agg.total_monthly_payg ?? 0).toFixed(2)),
      Number((agg.total_monthly_ri1y ?? 0).toFixed(2)),
      Number((agg.total_monthly_ri3y ?? 0).toFixed(2)),
      snapshotId
    )
    .run()

  return getSnapshot(db, snapshotId)
}

export async function getCachedPrices(
  db: D1Database,
  cacheKey: string,
  maxAgeMs = 24 * 60 * 60 * 1000
): Promise<RetailPriceItem[] | null> {
  const row = await db
    .prepare('SELECT items_json, fetched_at FROM price_cache WHERE cache_key = ?')
    .bind(cacheKey)
    .first<{ items_json: string; fetched_at: string }>()
  if (!row) return null

  const fetchedMs = Date.parse(row.fetched_at)
  if (!Number.isFinite(fetchedMs) || Date.now() - fetchedMs > maxAgeMs) {
    return null
  }
  return safeJsonParse<RetailPriceItem[]>(row.items_json, [])
}

export async function setCachedPrices(
  db: D1Database,
  cacheKey: string,
  currencyCode: string,
  items: RetailPriceItem[]
): Promise<void> {
  const now = new Date().toISOString()
  await db
    .prepare(
      `INSERT INTO price_cache (cache_key, currency_code, items_json, fetched_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(cache_key) DO UPDATE SET
         currency_code = excluded.currency_code,
         items_json = excluded.items_json,
         fetched_at = excluded.fetched_at`
    )
    .bind(cacheKey, currencyCode, JSON.stringify(items), now)
    .run()
}

export async function getPriceCacheStats(
  db: D1Database
): Promise<{ count: number; latestFetchedAt: string | null }> {
  const row = await db
    .prepare(
      'SELECT COUNT(*) as cnt, MAX(fetched_at) as latest FROM price_cache'
    )
    .first<{ cnt: number; latest: string | null }>()
  return {
    count: row?.cnt ?? 0,
    latestFetchedAt: row?.latest ?? null,
  }
}

export async function clearPriceCache(db: D1Database): Promise<void> {
  await db.prepare('DELETE FROM price_cache').run()
}
