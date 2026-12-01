import type {
  CompactResourceProperties,
  NormalizedAzureResource,
  ServiceCategory,
} from '@/lib/types'

export function normalizeLocation(location: string | null | undefined): string {
  if (!location) return 'global'
  return location.toLowerCase().replace(/[^a-z0-9]/g, '') || 'global'
}

export function classifyServiceCategory(resourceType: string): ServiceCategory {
  const t = resourceType.toLowerCase()
  if (
    t.startsWith('microsoft.compute/virtualmachines') ||
    t.startsWith('microsoft.compute/virtualmachinescalesets') ||
    t.startsWith('microsoft.compute/availabilitysets') ||
    t.startsWith('microsoft.compute/hostgroups') ||
    t.startsWith('microsoft.desktopvirtualization/')
  ) {
    return 'Compute'
  }
  if (
    t.startsWith('microsoft.compute/disks') ||
    t.startsWith('microsoft.compute/snapshots') ||
    t.startsWith('microsoft.storage/') ||
    t.startsWith('microsoft.netapp/')
  ) {
    return 'Storage & Disks'
  }
  if (
    t.startsWith('microsoft.sql/') ||
    t.startsWith('microsoft.dbforpostgresql/') ||
    t.startsWith('microsoft.dbformysql/') ||
    t.startsWith('microsoft.documentdb/') ||
    t.startsWith('microsoft.cache/')
  ) {
    return 'Databases'
  }
  if (t.startsWith('microsoft.network/')) {
    return 'Networking'
  }
  if (
    t.startsWith('microsoft.web/') ||
    t.startsWith('microsoft.apimanagement/') ||
    t.startsWith('microsoft.signalrservice/')
  ) {
    return 'App Services & Web'
  }
  if (
    t.startsWith('microsoft.containerservice/') ||
    t.startsWith('microsoft.containerregistry/') ||
    t.startsWith('microsoft.app/') ||
    t.startsWith('microsoft.containerinstance/')
  ) {
    return 'Containers & AKS'
  }
  if (
    t.startsWith('microsoft.operationalinsights/') ||
    t.startsWith('microsoft.insights/') ||
    t.startsWith('microsoft.databricks/') ||
    t.startsWith('microsoft.synapse/') ||
    t.startsWith('microsoft.kusto/') ||
    t.startsWith('microsoft.servicebus/') ||
    t.startsWith('microsoft.eventhub/')
  ) {
    return 'Analytics & Monitoring'
  }
  if (
    t.startsWith('microsoft.keyvault/') ||
    t.startsWith('microsoft.managedidentity/') ||
    t.startsWith('microsoft.security/')
  ) {
    return 'Security & Identity'
  }
  if (
    t.startsWith('microsoft.recoveryservices/') ||
    t.startsWith('microsoft.dataprotection/')
  ) {
    return 'Backup & Recovery'
  }
  return 'Other'
}

export function extractResourceGroupFromId(armId: string): string {
  const match = /\/resourceGroups\/([^/]+)/i.exec(armId)
  return match?.[1] || 'default'
}

export function extractSubscriptionFromId(armId: string): string {
  const match = /\/subscriptions\/([^/]+)/i.exec(armId)
  return match?.[1] || 'unknown-subscription'
}

export function extractCompactProperties(
  resourceType: string,
  props: Record<string, unknown> | undefined | null,
  rawObj?: Record<string, unknown>
): CompactResourceProperties {
  const p = props ?? {}
  const t = resourceType.toLowerCase()
  const compact: CompactResourceProperties = {}

  if (t === 'microsoft.compute/virtualmachines') {
    const hw = p.hardwareProfile as { vmSize?: string } | undefined
    const storage = p.storageProfile as
      | {
          osDisk?: { osType?: string }
          imageReference?: { offer?: string; publisher?: string }
        }
      | undefined
    const vmSize =
      hw?.vmSize ||
      (typeof p.vmSize === 'string' ? p.vmSize : undefined) ||
      (typeof rawObj?.vmSize === 'string' ? rawObj.vmSize : undefined)
    if (vmSize) compact.vmSize = vmSize

    let osType =
      storage?.osDisk?.osType ||
      (typeof p.osType === 'string' ? p.osType : undefined) ||
      (typeof rawObj?.osType === 'string' ? rawObj.osType : undefined)
    if (!osType && storage?.imageReference?.publisher) {
      const pub = storage.imageReference.publisher.toLowerCase()
      osType = pub.includes('windows') ? 'Windows' : 'Linux'
    }
    if (osType) compact.osType = osType
    if (typeof p.licenseType === 'string') compact.licenseType = p.licenseType
  }

  if (t === 'microsoft.compute/disks' || t === 'microsoft.compute/snapshots') {
    const size =
      typeof p.diskSizeGB === 'number'
        ? p.diskSizeGB
        : typeof rawObj?.diskSizeGB === 'number'
          ? rawObj.diskSizeGB
          : undefined
    if (size !== undefined) compact.diskSizeGB = size
    if (typeof p.diskIOPSReadWrite === 'number')
      compact.diskIOPSReadWrite = p.diskIOPSReadWrite
    if (typeof p.diskMBpsReadWrite === 'number')
      compact.diskMBpsReadWrite = p.diskMBpsReadWrite
  }

  if (t === 'microsoft.storage/storageaccounts') {
    if (typeof p.accessTier === 'string') compact.accessTier = p.accessTier
  }

  if (t === 'microsoft.web/serverfarms') {
    if (typeof p.numberOfWorkers === 'number')
      compact.numberOfWorkers = p.numberOfWorkers
    if (typeof p.reserved === 'boolean') compact.reserved = p.reserved
  }

  if (t === 'microsoft.web/sites') {
    if (typeof p.serverFarmId === 'string') compact.serverFarmId = p.serverFarmId
    if (typeof p.state === 'string') compact.state = p.state
  }

  if (t === 'microsoft.containerservice/managedclusters') {
    const pools = Array.isArray(p.agentPoolProfiles)
      ? p.agentPoolProfiles.map((pool) => {
          const item = pool as Record<string, unknown>
          return {
            name: typeof item.name === 'string' ? item.name : undefined,
            count: typeof item.count === 'number' ? item.count : 1,
            vmSize: typeof item.vmSize === 'string' ? item.vmSize : undefined,
            osType: typeof item.osType === 'string' ? item.osType : undefined,
          }
        })
      : undefined
    if (pools && pools.length > 0) compact.agentPoolProfiles = pools
  }

  if (t === 'microsoft.sql/servers/databases') {
    if (typeof p.maxSizeBytes === 'number') compact.maxSizeBytes = p.maxSizeBytes
  }

  if (
    t === 'microsoft.dbforpostgresql/flexibleservers' ||
    t === 'microsoft.dbformysql/flexibleservers'
  ) {
    const storage = p.storage as { storageSizeGB?: number } | undefined
    if (typeof storage?.storageSizeGB === 'number') {
      compact.storageSizeGB = storage.storageSizeGB
    } else if (typeof p.storageSizeGB === 'number') {
      compact.storageSizeGB = p.storageSizeGB
    }
  }

  if (t === 'microsoft.network/publicipaddresses') {
    if (typeof p.publicIPAllocationMethod === 'string') {
      compact.publicIPAllocationMethod = p.publicIPAllocationMethod
    }
  }

  if (t === 'microsoft.operationalinsights/workspaces') {
    if (typeof p.retentionInDays === 'number') {
      compact.retentionInDays = p.retentionInDays
    }
  }

  return compact
}

export function normalizeArmResource(
  raw: Record<string, unknown>,
  subNameMap?: Map<string, string>
): NormalizedAzureResource {
  const armId = String(raw.id || raw.armId || raw.resourceId || '').trim()
  const name = String(raw.name || raw.resourceName || 'unnamed-resource').trim()
  const resourceType = String(
    raw.type || raw.resourceType || 'microsoft.resources/unknown'
  )
    .trim()
    .toLowerCase()

  const subscriptionId = String(
    raw.subscriptionId || extractSubscriptionFromId(armId)
  ).trim()
  const subscriptionName =
    (typeof raw.subscriptionName === 'string' && raw.subscriptionName) ||
    subNameMap?.get(subscriptionId) ||
    null

  const resourceGroup = String(
    raw.resourceGroup ||
      raw.resourceGroupName ||
      extractResourceGroupFromId(armId)
  ).trim()

  const location = normalizeLocation(
    typeof raw.location === 'string'
      ? raw.location
      : typeof raw.region === 'string'
        ? raw.region
        : 'global'
  )

  const skuObj =
    raw.sku && typeof raw.sku === 'object'
      ? (raw.sku as Record<string, unknown>)
      : null

  const props =
    raw.properties && typeof raw.properties === 'object'
      ? (raw.properties as Record<string, unknown>)
      : {}

  const propsSku =
    props.sku && typeof props.sku === 'object'
      ? (props.sku as Record<string, unknown>)
      : null

  const compact = extractCompactProperties(resourceType, props, raw)
  if (skuObj && typeof skuObj.capacity === 'number') {
    compact.capacity = skuObj.capacity
  } else if (typeof raw.capacity === 'number') {
    compact.capacity = raw.capacity
  }

  const skuName =
    (skuObj && typeof skuObj.name === 'string' ? skuObj.name : null) ||
    (propsSku && typeof propsSku.name === 'string' ? propsSku.name : null) ||
    (typeof raw.skuName === 'string' ? raw.skuName : null) ||
    (typeof raw.sku === 'string' ? raw.sku : null) ||
    compact.vmSize ||
    null

  const skuTier =
    (skuObj && typeof skuObj.tier === 'string' ? skuObj.tier : null) ||
    (propsSku && typeof propsSku.tier === 'string' ? propsSku.tier : null) ||
    (typeof raw.skuTier === 'string' ? raw.skuTier : null) ||
    null

  const kind = typeof raw.kind === 'string' ? raw.kind : null

  let powerState: string | null = null
  if (typeof raw.powerState === 'string' && raw.powerState) {
    powerState = raw.powerState
  } else if (typeof props.powerState === 'string' && props.powerState) {
    powerState = props.powerState
  } else {
    const ext = props.extended as
      | { instanceView?: { powerState?: { code?: string; displayStatus?: string } } }
      | undefined
    powerState =
      ext?.instanceView?.powerState?.code ||
      ext?.instanceView?.powerState?.displayStatus ||
      null
  }

  const rawTags =
    raw.tags && typeof raw.tags === 'object'
      ? (raw.tags as Record<string, unknown>)
      : {}
  const tags: Record<string, string> = {}
  for (const [k, v] of Object.entries(rawTags)) {
    if (v !== null && v !== undefined) {
      tags[k] = String(v)
    }
  }

  const safeArmId =
    armId ||
    `/subscriptions/${subscriptionId}/resourceGroups/${resourceGroup}/providers/${resourceType}/${name}`

  return {
    armId: safeArmId,
    subscriptionId,
    subscriptionName,
    resourceGroup,
    name,
    resourceType,
    serviceCategory: classifyServiceCategory(resourceType),
    location,
    skuName,
    skuTier,
    kind,
    powerState,
    tags,
    properties: compact,
  }
}
