import type {
  CommitmentType,
  PricingStatus,
  RetailPriceItem,
  SnapshotResource,
} from '@/lib/types'
import type { RetailPriceFetcher } from '@/server/pricing/retailApi'

export interface PricingResult {
  pricingStatus: PricingStatus
  pricingBasis: string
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
  matchedItems: RetailPriceItem[]
}

const FREE_RESOURCE_TYPES = new Set([
  'microsoft.network/virtualnetworks',
  'microsoft.network/networksecuritygroups',
  'microsoft.network/networkinterfaces',
  'microsoft.network/routetables',
  'microsoft.network/applicationsecuritygroups',
  'microsoft.network/privatednszones/virtualnetworklinks',
  'microsoft.network/networkwatchers',
  'microsoft.network/localnetworkgateways',
  'microsoft.compute/availabilitysets',
  'microsoft.compute/sshpublickeys',
  'microsoft.compute/virtualmachines/extensions',
  'microsoft.compute/restorepointcollections',
  'microsoft.sql/servers',
  'microsoft.managedidentity/userassignedidentities',
  'microsoft.insights/actiongroups',
  'microsoft.insights/autoscalesettings',
  'microsoft.insights/metricalerts',
  'microsoft.insights/datacollectionrules',
  'microsoft.insights/datacollectionendpoints',
  'microsoft.insights/activitylogalerts',
  'microsoft.alertsmanagement/actionrules',
  'microsoft.migrate/migrateprojects',
  'microsoft.monitor/accounts',
  'microsoft.portal/dashboards',
  'microsoft.resources/deployments',
])

const DISK_SIZE_TIERS: Array<{ maxGB: number; suffix: string }> = [
  { maxGB: 4, suffix: '1' },
  { maxGB: 8, suffix: '2' },
  { maxGB: 16, suffix: '3' },
  { maxGB: 32, suffix: '4' },
  { maxGB: 64, suffix: '6' },
  { maxGB: 128, suffix: '10' },
  { maxGB: 256, suffix: '15' },
  { maxGB: 512, suffix: '20' },
  { maxGB: 1024, suffix: '30' },
  { maxGB: 2048, suffix: '40' },
  { maxGB: 4096, suffix: '50' },
  { maxGB: 8192, suffix: '60' },
  { maxGB: 16384, suffix: '70' },
  { maxGB: 32768, suffix: '80' },
]

export function resolveDiskTier(
  skuName: string | null | undefined,
  diskSizeGB: number | undefined
): { tierCode: string; family: 'Premium' | 'StandardSSD' | 'StandardHDD'; redundancy: 'LRS' | 'ZRS' } {
  const sku = (skuName || 'StandardSSD_LRS').toLowerCase()
  const redundancy: 'LRS' | 'ZRS' = sku.includes('zrs') ? 'ZRS' : 'LRS'

  let family: 'Premium' | 'StandardSSD' | 'StandardHDD' = 'StandardSSD'
  let prefix = 'E'
  if (sku.includes('premium')) {
    family = 'Premium'
    prefix = 'P'
  } else if (sku.includes('standard_lrs') || sku.includes('standardhdd')) {
    family = 'StandardHDD'
    prefix = 'S'
  }

  const size = diskSizeGB && diskSizeGB > 0 ? diskSizeGB : 128
  const tier =
    DISK_SIZE_TIERS.find((t) => size <= t.maxGB) ??
    DISK_SIZE_TIERS[DISK_SIZE_TIERS.length - 1]!

  // Premium SSD starts at P4 (32GB); Standard SSD/HDD start at E4/S4 (32GB) except E1-E3
  let suffix = tier.suffix
  if (family === 'Premium' && Number(suffix) < 4) {
    suffix = '4'
  }
  return { tierCode: `${prefix}${suffix}`, family, redundancy }
}

function roundMoney(n: number): number {
  return Number((Number.isFinite(n) ? n : 0).toFixed(2))
}

function makeFreeResult(basis: string): PricingResult {
  return {
    pricingStatus: 'free',
    pricingBasis: basis,
    meterName: null,
    productName: null,
    unitOfMeasure: null,
    quantity: 0,
    unitPricePayg: 0,
    monthlyPayg: 0,
    monthlyRi1y: 0,
    monthlyRi3y: 0,
    ri1yEligible: false,
    ri3yEligible: false,
    ri1yType: null,
    ri3yType: null,
    matchedItems: [],
  }
}

function makeUnmappedResult(basis: string, items: RetailPriceItem[] = []): PricingResult {
  return {
    pricingStatus: 'unmapped',
    pricingBasis: basis,
    meterName: null,
    productName: null,
    unitOfMeasure: null,
    quantity: 1,
    unitPricePayg: 0,
    monthlyPayg: 0,
    monthlyRi1y: 0,
    monthlyRi3y: 0,
    ri1yEligible: false,
    ri3yEligible: false,
    ri1yType: null,
    ri3yType: null,
    matchedItems: items.slice(0, 8),
  }
}

function computeCommitmentPrices(params: {
  paygItem: RetailPriceItem
  allItems: RetailPriceItem[]
  monthlyPayg: number
  instanceCount: number
  hoursPerMonth: number
  matchReservationPredicate?: (item: RetailPriceItem) => boolean
}): {
  monthlyRi1y: number
  monthlyRi3y: number
  ri1yEligible: boolean
  ri3yEligible: boolean
  ri1yType: CommitmentType
  ri3yType: CommitmentType
} {
  const {
    paygItem,
    allItems,
    monthlyPayg,
    instanceCount,
    hoursPerMonth,
    matchReservationPredicate,
  } = params

  const isEligibleCandidate = (item: RetailPriceItem) =>
    item.priceType === 'Reservation' &&
    item.retailPrice > 0 &&
    (matchReservationPredicate ? matchReservationPredicate(item) : true)

  const ri1yItems = allItems.filter(
    (i) => isEligibleCandidate(i) && i.reservationTerm === '1 Year'
  )
  const ri3yItems = allItems.filter(
    (i) => isEligibleCandidate(i) && i.reservationTerm === '3 Years'
  )

  const ri1yCandidates: Array<{ monthly: number; type: CommitmentType }> = []
  const ri3yCandidates: Array<{ monthly: number; type: CommitmentType }> = []

  for (const r of ri1yItems) {
    ri1yCandidates.push({
      monthly: (r.retailPrice / 12) * instanceCount,
      type: 'Reservation',
    })
  }
  for (const r of ri3yItems) {
    ri3yCandidates.push({
      monthly: (r.retailPrice / 36) * instanceCount,
      type: 'Reservation',
    })
  }

  for (const sp of paygItem.savingsPlan ?? []) {
    if (sp.retailPrice <= 0) continue
    if (sp.term === '1 Year') {
      ri1yCandidates.push({
        monthly: sp.retailPrice * hoursPerMonth * instanceCount,
        type: 'SavingsPlan',
      })
    } else if (sp.term === '3 Years') {
      ri3yCandidates.push({
        monthly: sp.retailPrice * hoursPerMonth * instanceCount,
        type: 'SavingsPlan',
      })
    }
  }

  ri1yCandidates.sort((a, b) => a.monthly - b.monthly)
  ri3yCandidates.sort((a, b) => a.monthly - b.monthly)

  const best1y = ri1yCandidates[0]
  const best3y = ri3yCandidates[0]

  const ri1yEligible = Boolean(best1y && best1y.monthly < monthlyPayg)
  const ri3yEligible = Boolean(best3y && best3y.monthly < monthlyPayg)

  return {
    monthlyRi1y: ri1yEligible ? roundMoney(best1y!.monthly) : roundMoney(monthlyPayg),
    monthlyRi3y: ri3yEligible ? roundMoney(best3y!.monthly) : roundMoney(monthlyPayg),
    ri1yEligible,
    ri3yEligible,
    ri1yType: ri1yEligible ? best1y!.type : null,
    ri3yType: ri3yEligible ? best3y!.type : null,
  }
}

function isNonStandardMeter(item: RetailPriceItem): boolean {
  const combined = `${item.meterName} ${item.skuName} ${item.productName}`.toLowerCase()
  return (
    combined.includes('spot') ||
    combined.includes('low priority') ||
    combined.includes('promo') ||
    combined.includes('cloud services')
  )
}

function safeLocation(location: string): string {
  const loc = location.toLowerCase().replace(/[^a-z0-9]/g, '')
  return !loc || loc === 'global' ? 'eastus' : loc
}

export async function priceResource(
  resource: SnapshotResource,
  hoursPerMonth: number,
  fetchPrices: RetailPriceFetcher
): Promise<PricingResult> {
  const type = resource.resourceType.toLowerCase()
  const loc = safeLocation(resource.location)

  if (FREE_RESOURCE_TYPES.has(type)) {
    return makeFreeResult('Structural Azure resource (no direct hourly charge)')
  }

  if (type === 'microsoft.web/sites') {
    return makeFreeResult('Hosted compute billed on parent App Service Plan')
  }

  if (type === 'microsoft.compute/virtualmachines') {
    return priceVirtualMachine(resource, loc, hoursPerMonth, fetchPrices)
  }

  if (type === 'microsoft.compute/disks') {
    return priceManagedDisk(resource, loc, fetchPrices)
  }

  if (type === 'microsoft.compute/snapshots') {
    return priceDiskSnapshot(resource, loc, fetchPrices)
  }

  if (type === 'microsoft.storage/storageaccounts') {
    return priceStorageAccount(resource, loc, fetchPrices)
  }

  if (type === 'microsoft.web/serverfarms') {
    return priceAppServicePlan(resource, loc, hoursPerMonth, fetchPrices)
  }

  if (type === 'microsoft.sql/servers/databases') {
    return priceSqlDatabase(resource, loc, hoursPerMonth, fetchPrices)
  }

  if (
    type === 'microsoft.dbforpostgresql/flexibleservers' ||
    type === 'microsoft.dbformysql/flexibleservers'
  ) {
    return priceFlexibleDb(resource, type, loc, hoursPerMonth, fetchPrices)
  }

  if (type === 'microsoft.containerservice/managedclusters') {
    return priceAksCluster(resource, loc, hoursPerMonth, fetchPrices)
  }

  if (type === 'microsoft.cache/redis') {
    return priceRedisCache(resource, loc, hoursPerMonth, fetchPrices)
  }

  if (type === 'microsoft.containerregistry/registries') {
    return priceContainerRegistry(resource, loc, fetchPrices)
  }

  if (type === 'microsoft.network/publicipaddresses') {
    return pricePublicIp(resource, loc, hoursPerMonth, fetchPrices)
  }

  if (type === 'microsoft.network/loadbalancers') {
    return priceLoadBalancer(resource, loc, hoursPerMonth, fetchPrices)
  }

  if (type === 'microsoft.network/applicationgateways') {
    return priceAppGateway(resource, loc, hoursPerMonth, fetchPrices)
  }

  if (type === 'microsoft.network/azurefirewalls') {
    return priceAzureFirewall(resource, loc, hoursPerMonth, fetchPrices)
  }

  if (type === 'microsoft.network/virtualnetworkgateways') {
    return priceVpnGateway(resource, loc, hoursPerMonth, fetchPrices)
  }

  if (type === 'microsoft.network/bastionhosts') {
    return priceBastion(resource, loc, hoursPerMonth, fetchPrices)
  }

  if (type === 'microsoft.network/natgateways') {
    return priceNatGateway(resource, loc, hoursPerMonth, fetchPrices)
  }

  if (type === 'microsoft.network/privateendpoints') {
    return pricePrivateEndpoint(loc, hoursPerMonth, fetchPrices)
  }

  if (
    type === 'microsoft.network/dnszones' ||
    type === 'microsoft.network/privatednszones'
  ) {
    return priceDnsZone(type, fetchPrices)
  }

  if (type === 'microsoft.operationalinsights/workspaces') {
    return priceLogAnalytics(resource, loc, fetchPrices)
  }

  if (type === 'microsoft.keyvault/vaults') {
    return priceKeyVault(loc, fetchPrices)
  }

  return priceGenericFallback(resource, loc, hoursPerMonth, fetchPrices)
}

async function priceVirtualMachine(
  resource: SnapshotResource,
  loc: string,
  hoursPerMonth: number,
  fetchPrices: RetailPriceFetcher
): Promise<PricingResult> {
  const vmSize = resource.properties.vmSize || resource.skuName
  if (!vmSize) {
    return makeUnmappedResult('VM missing hardwareProfile.vmSize')
  }

  const isWindows = (resource.properties.osType || '').toLowerCase() === 'windows'
  const licenseType = (resource.properties.licenseType || '').trim()
  const hasAhub =
    isWindows &&
    (licenseType.toLowerCase() === 'windows_server' ||
      licenseType.toLowerCase() === 'windows_client')

  const filter = `serviceName eq 'Virtual Machines' and armSkuName eq '${vmSize}' and armRegionName eq '${loc}'`
  const items = await fetchPrices(`vm:${vmSize}:${loc}`, filter)

  const validItems = items.filter((i) => !isNonStandardMeter(i))
  const baseItems = validItems.filter(
    (i) => !i.productName.toLowerCase().includes('windows')
  )
  const winItems = validItems.filter((i) =>
    i.productName.toLowerCase().includes('windows')
  )

  const basePayg = baseItems.find(
    (i) =>
      i.priceType === 'Consumption' &&
      i.unitOfMeasure === '1 Hour' &&
      i.retailPrice > 0
  )
  const winPayg = winItems.find(
    (i) =>
      i.priceType === 'Consumption' &&
      i.unitOfMeasure === '1 Hour' &&
      i.retailPrice > 0
  )

  const payg = isWindows && !hasAhub ? (winPayg ?? basePayg) : (basePayg ?? winPayg)

  if (!payg) {
    return makeUnmappedResult(
      `No PAYG Virtual Machines meter found for ${vmSize} (${isWindows ? 'Windows' : 'Linux'}) in ${loc}`,
      items
    )
  }

  const isDeallocated = (resource.powerState || '')
    .toLowerCase()
    .includes('deallocated')

  const osLabel = isWindows
    ? hasAhub
      ? `Windows, AHUB ${licenseType}`
      : 'Windows'
    : 'Linux'

  if (isDeallocated) {
    return {
      pricingStatus: 'exact',
      pricingBasis: `Deallocated VM (${vmSize}, ${osLabel}) — $0 compute while stopped`,
      meterName: payg.meterName,
      productName: payg.productName,
      unitOfMeasure: payg.unitOfMeasure,
      quantity: 0,
      unitPricePayg: payg.retailPrice,
      monthlyPayg: 0,
      monthlyRi1y: 0,
      monthlyRi3y: 0,
      ri1yEligible: false,
      ri3yEligible: false,
      ri1yType: null,
      ri3yType: null,
      matchedItems: validItems.slice(0, 8),
    }
  }

  const monthlyPayg = roundMoney(payg.retailPrice * hoursPerMonth)

  // Azure VM Reservations & Savings Plans apply to the base compute portion;
  // for non-AHUB Windows VMs we add the Windows OS license delta on top.
  const computeBaseItem = basePayg ?? payg
  const computeBaseMonthly = computeBaseItem.retailPrice * hoursPerMonth
  const osLicenseMonthly =
    isWindows && !hasAhub && winPayg && basePayg
      ? Math.max(0, winPayg.retailPrice - basePayg.retailPrice) * hoursPerMonth
      : 0

  const baseCommit = computeCommitmentPrices({
    paygItem: computeBaseItem,
    allItems: baseItems.length > 0 ? baseItems : validItems,
    monthlyPayg: computeBaseMonthly,
    instanceCount: 1,
    hoursPerMonth,
  })

  const monthlyRi1y = baseCommit.ri1yEligible
    ? roundMoney(baseCommit.monthlyRi1y + osLicenseMonthly)
    : monthlyPayg
  const monthlyRi3y = baseCommit.ri3yEligible
    ? roundMoney(baseCommit.monthlyRi3y + osLicenseMonthly)
    : monthlyPayg

  return {
    pricingStatus: 'exact',
    pricingBasis: `${vmSize} (${osLabel}) × ${hoursPerMonth} hrs/mo`,
    meterName: payg.meterName,
    productName: payg.productName,
    unitOfMeasure: payg.unitOfMeasure,
    quantity: hoursPerMonth,
    unitPricePayg: payg.retailPrice,
    monthlyPayg,
    monthlyRi1y,
    monthlyRi3y,
    ri1yEligible: baseCommit.ri1yEligible,
    ri3yEligible: baseCommit.ri3yEligible,
    ri1yType: baseCommit.ri1yType,
    ri3yType: baseCommit.ri3yType,
    matchedItems: validItems.slice(0, 8),
  }
}

async function priceManagedDisk(
  resource: SnapshotResource,
  loc: string,
  fetchPrices: RetailPriceFetcher
): Promise<PricingResult> {
  const { tierCode, family, redundancy } = resolveDiskTier(
    resource.skuName,
    resource.properties.diskSizeGB
  )
  const prodPrefix =
    family === 'Premium'
      ? 'Premium SSD Managed Disks'
      : family === 'StandardSSD'
        ? 'Standard SSD Managed Disks'
        : 'Standard HDD Managed Disks'

  const filter = `serviceName eq 'Storage' and productName eq '${prodPrefix}' and armRegionName eq '${loc}'`
  const items = await fetchPrices(`disk:${prodPrefix}:${loc}`, filter)

  const expectedSkuPrefix = `${tierCode} ${redundancy}`.toLowerCase()
  const candidates = items.filter(
    (i) =>
      i.skuName.toLowerCase().startsWith(expectedSkuPrefix) &&
      i.meterName.toLowerCase().includes('disk') &&
      !i.meterName.toLowerCase().includes('mount') &&
      !i.meterName.toLowerCase().includes('burst')
  )

  const payg = candidates.find(
    (i) => i.priceType === 'Consumption' && i.unitOfMeasure === '1/Month'
  )

  if (!payg) {
    return makeUnmappedResult(
      `No Managed Disk meter found for ${tierCode} ${redundancy} (${prodPrefix}) in ${loc}`,
      items
    )
  }

  const monthlyPayg = roundMoney(payg.retailPrice)
  const commit = computeCommitmentPrices({
    paygItem: payg,
    allItems: candidates,
    monthlyPayg,
    instanceCount: 1,
    hoursPerMonth: 1,
  })

  const sizeLabel = resource.properties.diskSizeGB
    ? `${resource.properties.diskSizeGB} GB`
    : 'default size'
  return {
    pricingStatus: 'exact',
    pricingBasis: `${prodPrefix} ${tierCode} ${redundancy} (${sizeLabel})`,
    meterName: payg.meterName,
    productName: payg.productName,
    unitOfMeasure: payg.unitOfMeasure,
    quantity: 1,
    unitPricePayg: payg.retailPrice,
    monthlyPayg,
    ...commit,
    matchedItems: candidates.slice(0, 8),
  }
}

async function priceDiskSnapshot(
  resource: SnapshotResource,
  loc: string,
  fetchPrices: RetailPriceFetcher
): Promise<PricingResult> {
  const isZrs = (resource.skuName || '').toLowerCase().includes('zrs')
  const redundancy = isZrs ? 'ZRS' : 'LRS'
  const filter = `serviceName eq 'Storage' and productName eq 'Standard HDD Managed Disks' and armRegionName eq '${loc}'`
  const items = await fetchPrices(`disk:Standard HDD Managed Disks:${loc}`, filter)

  const payg = items.find(
    (i) =>
      i.priceType === 'Consumption' &&
      i.unitOfMeasure === '1 GB/Month' &&
      i.retailPrice > 0 &&
      i.meterName.toLowerCase().includes(`${redundancy.toLowerCase()} snapshots`)
  )

  if (!payg) {
    return makeUnmappedResult(
      `No Managed Disk Snapshot (${redundancy}) meter found in ${loc}`,
      items
    )
  }

  const hasSize =
    typeof resource.properties.diskSizeGB === 'number' &&
    resource.properties.diskSizeGB > 0
  const gb = hasSize ? resource.properties.diskSizeGB! : 50
  const monthlyPayg = roundMoney(payg.retailPrice * gb)

  return {
    pricingStatus: 'assumption_estimated',
    pricingBasis: hasSize
      ? `Managed Disk Snapshot (${redundancy}) estimated at ${gb} GB provisioned (snapshots bill on actual incremental GB used — edit in Inventory)`
      : `Managed Disk Snapshot (${redundancy}) assumed 50 GB used (edit in Inventory)`,
    meterName: payg.meterName,
    productName: payg.productName,
    unitOfMeasure: payg.unitOfMeasure,
    quantity: gb,
    unitPricePayg: payg.retailPrice,
    monthlyPayg,
    monthlyRi1y: monthlyPayg,
    monthlyRi3y: monthlyPayg,
    ri1yEligible: false,
    ri3yEligible: false,
    ri1yType: null,
    ri3yType: null,
    matchedItems: items.filter((i) => i.meterName.toLowerCase().includes('snapshot')).slice(0, 6),
  }
}

async function priceStorageAccount(
  resource: SnapshotResource,
  loc: string,
  fetchPrices: RetailPriceFetcher
): Promise<PricingResult> {
  const skuUpper = (resource.skuName || 'Standard_LRS').toUpperCase()
  const redundancy = skuUpper.includes('RA-GRS')
    ? 'RA-GRS'
    : skuUpper.includes('GRS')
      ? 'GRS'
      : skuUpper.includes('GZRS')
        ? 'GZRS'
        : skuUpper.includes('ZRS')
          ? 'ZRS'
          : 'LRS'
  const tier =
    (resource.properties.accessTier || 'Hot').toLowerCase() === 'cool'
      ? 'Cool'
      : 'Hot'

  const filter = `serviceName eq 'Storage' and productName eq 'Blob Storage' and armRegionName eq '${loc}'`
  const items = await fetchPrices(`blob:${loc}`, filter)

  const matchSku = `${tier} ${redundancy}`.toLowerCase()
  const payg =
    items.find(
      (i) =>
        i.priceType === 'Consumption' &&
        i.unitOfMeasure === '1 GB/Month' &&
        i.skuName.toLowerCase() === matchSku &&
        i.meterName.toLowerCase().includes('data stored') &&
        (i.tierMinimumUnits ?? 0) === 0
    ) ??
    items.find(
      (i) =>
        i.priceType === 'Consumption' &&
        i.unitOfMeasure === '1 GB/Month' &&
        i.skuName.toLowerCase().includes(redundancy.toLowerCase()) &&
        i.meterName.toLowerCase().includes('data stored') &&
        (i.tierMinimumUnits ?? 0) === 0
    )

  if (!payg) {
    return makeUnmappedResult(
      `No Blob Storage Data Stored meter found for ${tier} ${redundancy} in ${loc}`,
      items
    )
  }

  const hasMonitor =
    typeof resource.monitorMetricValue === 'number' &&
    resource.monitorMetricValue >= 0
  const gbQty = hasMonitor ? Math.max(1, resource.monitorMetricValue!) : 100
  const monthlyPayg = roundMoney(payg.retailPrice * gbQty)

  return {
    pricingStatus: hasMonitor ? 'monitor_estimated' : 'assumption_estimated',
    pricingBasis: hasMonitor
      ? `${tier} ${redundancy} using Azure Monitor UsedCapacity (${gbQty} GiB)`
      : `${tier} ${redundancy} assumed 100 GB stored (edit in Inventory if actual usage differs)`,
    meterName: payg.meterName,
    productName: payg.productName,
    unitOfMeasure: payg.unitOfMeasure,
    quantity: gbQty,
    unitPricePayg: payg.retailPrice,
    monthlyPayg,
    monthlyRi1y: monthlyPayg,
    monthlyRi3y: monthlyPayg,
    ri1yEligible: false,
    ri3yEligible: false,
    ri1yType: null,
    ri3yType: null,
    matchedItems: items.filter((i) => i.meterName.toLowerCase().includes('data stored')).slice(0, 8),
  }
}

async function priceAppServicePlan(
  resource: SnapshotResource,
  loc: string,
  hoursPerMonth: number,
  fetchPrices: RetailPriceFetcher
): Promise<PricingResult> {
  const sku = (resource.skuName || '').trim()
  if (!sku) return makeUnmappedResult('App Service Plan missing SKU name')
  if (sku.toUpperCase() === 'F1' || sku.toUpperCase() === 'D1') {
    return makeFreeResult(`App Service Plan ${sku} tier`)
  }

  const isLinux =
    Boolean(resource.properties.reserved) ||
    (resource.kind || '').toLowerCase().includes('linux')
  const instances = Math.max(
    1,
    resource.properties.numberOfWorkers ?? resource.properties.capacity ?? 1
  )

  const filter = `serviceName eq 'Azure App Service' and armRegionName eq '${loc}'`
  const items = await fetchPrices(`appservice:${loc}`, filter)

  const skuLower = sku.toLowerCase()
  const candidates = items.filter((i) => {
    const prodLower = i.productName.toLowerCase()
    const matchesOs = isLinux
      ? prodLower.includes('linux')
      : !prodLower.includes('linux')
    const matchesSku =
      i.skuName.toLowerCase() === skuLower ||
      i.armSkuName.toLowerCase() === skuLower ||
      i.meterName.toLowerCase().startsWith(`${skuLower} `)
    return matchesOs && matchesSku && !prodLower.includes('isolated')
  })

  const payg = candidates.find(
    (i) => i.priceType === 'Consumption' && i.unitOfMeasure === '1 Hour'
  )

  if (!payg) {
    return makeUnmappedResult(
      `No Azure App Service meter found for ${sku} (${isLinux ? 'Linux' : 'Windows'}) in ${loc}`,
      items
    )
  }

  const totalQty = hoursPerMonth * instances
  const monthlyPayg = roundMoney(payg.retailPrice * totalQty)
  const commit = computeCommitmentPrices({
    paygItem: payg,
    allItems: candidates,
    monthlyPayg,
    instanceCount: instances,
    hoursPerMonth,
  })

  return {
    pricingStatus: 'exact',
    pricingBasis: `App Service ${sku} (${isLinux ? 'Linux' : 'Windows'}) × ${instances} instance(s) × ${hoursPerMonth} hrs/mo`,
    meterName: payg.meterName,
    productName: payg.productName,
    unitOfMeasure: payg.unitOfMeasure,
    quantity: totalQty,
    unitPricePayg: payg.retailPrice,
    monthlyPayg,
    ...commit,
    matchedItems: candidates.slice(0, 8),
  }
}

async function priceSqlDatabase(
  resource: SnapshotResource,
  loc: string,
  hoursPerMonth: number,
  fetchPrices: RetailPriceFetcher
): Promise<PricingResult> {
  if (resource.name.toLowerCase() === 'master') {
    return makeFreeResult('Azure SQL master system database')
  }

  const sku = (resource.skuName || '').trim()
  const tier = (resource.skuTier || '').trim()
  const capacity = resource.properties.capacity ?? 2
  const filter = `serviceName eq 'SQL Database' and armRegionName eq '${loc}'`
  const items = await fetchPrices(`sqldb:${loc}`, filter)

  // Check if vCore model (e.g., GP_Gen5, BC_Gen5, HS_Gen5)
  const isVCore = sku.includes('_') || tier.toLowerCase().includes('generalpurpose') || tier.toLowerCase().includes('businesscritical')

  if (isVCore) {
    const isBc = sku.toLowerCase().startsWith('bc') || tier.toLowerCase().includes('business')
    const vcoreMatches = items.filter((i) => {
      const p = i.productName.toLowerCase()
      const m = i.meterName.toLowerCase()
      return (
        p.includes('single database') &&
        (isBc ? p.includes('business critical') : p.includes('general purpose')) &&
        p.includes('gen5') &&
        m.includes('vcore') &&
        !p.includes('serverless')
      )
    })

    const payg = vcoreMatches.find(
      (i) => i.priceType === 'Consumption' && i.unitOfMeasure === '1 Hour'
    )
    if (payg) {
      const totalQty = hoursPerMonth * capacity
      const computeMonthly = payg.retailPrice * totalQty
      const storageItem = items.find(
        (i) =>
          i.priceType === 'Consumption' &&
          i.productName.toLowerCase().includes('general purpose') &&
          i.meterName.toLowerCase().includes('data stored') &&
          i.unitOfMeasure === '1 GB/Month'
      )
      const storageGb = resource.properties.maxSizeBytes
        ? Math.round(resource.properties.maxSizeBytes / 1073741824)
        : 32
      const storageCost = storageItem ? storageItem.retailPrice * storageGb : 0
      const monthlyPayg = roundMoney(computeMonthly + storageCost)

      const commitCompute = computeCommitmentPrices({
        paygItem: payg,
        allItems: vcoreMatches,
        monthlyPayg: computeMonthly,
        instanceCount: capacity,
        hoursPerMonth,
      })

      return {
        pricingStatus: 'exact',
        pricingBasis: `Azure SQL ${sku} (${capacity} vCores × ${hoursPerMonth}h + ${storageGb} GB storage)`,
        meterName: payg.meterName,
        productName: payg.productName,
        unitOfMeasure: payg.unitOfMeasure,
        quantity: totalQty,
        unitPricePayg: payg.retailPrice,
        monthlyPayg,
        monthlyRi1y: roundMoney(commitCompute.monthlyRi1y + storageCost),
        monthlyRi3y: roundMoney(commitCompute.monthlyRi3y + storageCost),
        ri1yEligible: commitCompute.ri1yEligible,
        ri3yEligible: commitCompute.ri3yEligible,
        ri1yType: commitCompute.ri1yType,
        ri3yType: commitCompute.ri3yType,
        matchedItems: vcoreMatches.slice(0, 8),
      }
    }
  }

  // DTU model (Basic, S0..S12, P1..P15)
  const dtuMatches = items.filter(
    (i) =>
      i.priceType === 'Consumption' &&
      i.skuName.toLowerCase() === sku.toLowerCase() &&
      i.productName.toLowerCase().includes('single database') &&
      (i.unitOfMeasure === '1/Day' || i.unitOfMeasure === '1 Hour')
  )
  const payg = dtuMatches[0]
  if (!payg) {
    return makeUnmappedResult(
      `No SQL Database meter found for SKU ${sku || tier} in ${loc}`,
      items
    )
  }

  const qty = payg.unitOfMeasure === '1/Day' ? 30.42 : hoursPerMonth
  const monthlyPayg = roundMoney(payg.retailPrice * qty)
  return {
    pricingStatus: 'exact',
    pricingBasis: `Azure SQL DTU ${sku} (${qty} ${payg.unitOfMeasure === '1/Day' ? 'days' : 'hrs'}/mo)`,
    meterName: payg.meterName,
    productName: payg.productName,
    unitOfMeasure: payg.unitOfMeasure,
    quantity: qty,
    unitPricePayg: payg.retailPrice,
    monthlyPayg,
    monthlyRi1y: monthlyPayg,
    monthlyRi3y: monthlyPayg,
    ri1yEligible: false,
    ri3yEligible: false,
    ri1yType: null,
    ri3yType: null,
    matchedItems: dtuMatches.slice(0, 8),
  }
}

async function priceFlexibleDb(
  resource: SnapshotResource,
  type: string,
  loc: string,
  hoursPerMonth: number,
  fetchPrices: RetailPriceFetcher
): Promise<PricingResult> {
  const isPg = type.includes('postgresql')
  const serviceName = isPg
    ? 'Azure Database for PostgreSQL'
    : 'Azure Database for MySQL'
  const sku = resource.skuName || ''
  if (!sku) return makeUnmappedResult(`${serviceName} missing SKU name`)

  const filter = `serviceName eq '${serviceName}' and armRegionName eq '${loc}'`
  const items = await fetchPrices(
    `flexdb:${isPg ? 'pg' : 'mysql'}:${loc}`,
    filter
  )

  const candidates = items.filter(
    (i) =>
      i.productName.toLowerCase().includes('flexible server') &&
      (i.armSkuName.toLowerCase() === sku.toLowerCase() ||
        i.skuName.toLowerCase() === sku.toLowerCase())
  )
  const payg = candidates.find(
    (i) => i.priceType === 'Consumption' && i.unitOfMeasure === '1 Hour'
  )

  if (!payg) {
    return makeUnmappedResult(
      `No ${serviceName} Flexible Server meter found for ${sku} in ${loc}`,
      items
    )
  }

  const storageMeter = items.find(
    (i) =>
      i.priceType === 'Consumption' &&
      i.productName.toLowerCase().includes('flexible server') &&
      i.meterName.toLowerCase().includes('storage') &&
      i.unitOfMeasure === '1 GB/Month'
  )
  const storageGb = resource.properties.storageSizeGB ?? 32
  const storageCost = (storageMeter?.retailPrice ?? 0.115) * storageGb
  const computeMonthly = payg.retailPrice * hoursPerMonth
  const monthlyPayg = roundMoney(computeMonthly + storageCost)

  const commit = computeCommitmentPrices({
    paygItem: payg,
    allItems: candidates,
    monthlyPayg: computeMonthly,
    instanceCount: 1,
    hoursPerMonth,
  })

  return {
    pricingStatus: 'exact',
    pricingBasis: `${serviceName} Flexible ${sku} × ${hoursPerMonth}h + ${storageGb} GB storage`,
    meterName: payg.meterName,
    productName: payg.productName,
    unitOfMeasure: payg.unitOfMeasure,
    quantity: hoursPerMonth,
    unitPricePayg: payg.retailPrice,
    monthlyPayg,
    monthlyRi1y: roundMoney(commit.monthlyRi1y + storageCost),
    monthlyRi3y: roundMoney(commit.monthlyRi3y + storageCost),
    ri1yEligible: commit.ri1yEligible,
    ri3yEligible: commit.ri3yEligible,
    ri1yType: commit.ri1yType,
    ri3yType: commit.ri3yType,
    matchedItems: candidates.slice(0, 8),
  }
}

async function priceAksCluster(
  resource: SnapshotResource,
  loc: string,
  hoursPerMonth: number,
  fetchPrices: RetailPriceFetcher
): Promise<PricingResult> {
  const pools = resource.properties.agentPoolProfiles ?? []
  if (pools.length === 0) {
    return makeUnmappedResult('AKS cluster missing agentPoolProfiles')
  }

  let totalPayg = 0
  let totalRi1y = 0
  let totalRi3y = 0
  let any1y = false
  let any3y = false
  let totalNodes = 0
  const poolSummaries: string[] = []
  const collectedItems: RetailPriceItem[] = []

  for (const pool of pools) {
    const vmSize = pool.vmSize || 'Standard_DS2_v2'
    const count = Math.max(1, pool.count ?? 1)
    totalNodes += count
    const isWin = (pool.osType || '').toLowerCase() === 'windows'

    const filter = `serviceName eq 'Virtual Machines' and armSkuName eq '${vmSize}' and armRegionName eq '${loc}'`
    const items = await fetchPrices(`vm:${vmSize}:${loc}`, filter)
    const candidates = items.filter((i) => {
      if (isNonStandardMeter(i)) return false
      return i.productName.toLowerCase().includes('windows') === isWin
    })
    const payg = candidates.find(
      (i) => i.priceType === 'Consumption' && i.unitOfMeasure === '1 Hour'
    )
    if (!payg) {
      return makeUnmappedResult(
        `AKS node pool VM size ${vmSize} not found in Azure Retail Prices (${loc})`,
        items
      )
    }
    collectedItems.push(...candidates.slice(0, 4))

    const poolPayg = payg.retailPrice * hoursPerMonth * count
    const commit = computeCommitmentPrices({
      paygItem: payg,
      allItems: candidates,
      monthlyPayg: poolPayg,
      instanceCount: count,
      hoursPerMonth,
      matchReservationPredicate: (r) =>
        r.productName.toLowerCase().includes('windows') === isWin,
    })

    totalPayg += poolPayg
    totalRi1y += commit.monthlyRi1y
    totalRi3y += commit.monthlyRi3y
    if (commit.ri1yEligible) any1y = true
    if (commit.ri3yEligible) any3y = true
    poolSummaries.push(`${count}× ${vmSize}`)
  }

  // Standard tier AKS uptime SLA control plane ($0.10/hr)
  const isStandardSla = (resource.skuTier || '').toLowerCase() === 'standard'
  const slaFee = isStandardSla ? 0.1 * hoursPerMonth : 0
  totalPayg += slaFee
  totalRi1y += slaFee
  totalRi3y += slaFee

  return {
    pricingStatus: 'exact',
    pricingBasis: `AKS nodes (${poolSummaries.join(', ')}) × ${hoursPerMonth}h${isStandardSla ? ' + Standard Uptime SLA' : ''}`,
    meterName: `${totalNodes} AKS Node(s)`,
    productName: 'Azure Kubernetes Service (Compute)',
    unitOfMeasure: '1 Hour',
    quantity: totalNodes * hoursPerMonth,
    unitPricePayg: totalNodes > 0 ? roundMoney(totalPayg / (totalNodes * hoursPerMonth)) : 0,
    monthlyPayg: roundMoney(totalPayg),
    monthlyRi1y: roundMoney(totalRi1y),
    monthlyRi3y: roundMoney(totalRi3y),
    ri1yEligible: any1y,
    ri3yEligible: any3y,
    ri1yType: any1y ? 'Reservation' : null,
    ri3yType: any3y ? 'Reservation' : null,
    matchedItems: collectedItems.slice(0, 8),
  }
}

async function priceRedisCache(
  resource: SnapshotResource,
  loc: string,
  hoursPerMonth: number,
  fetchPrices: RetailPriceFetcher
): Promise<PricingResult> {
  const tier = (resource.skuTier || resource.skuName || 'Standard').toLowerCase()
  const family = tier.includes('premium') ? 'P' : 'C'
  const cap = resource.properties.capacity ?? 1
  const sizeCode = `${family}${cap}`

  const filter = `serviceName eq 'Redis Cache' and armRegionName eq '${loc}'`
  const items = await fetchPrices(`redis:${loc}`, filter)

  const candidates = items.filter((i) => {
    const prod = i.productName.toLowerCase()
    const sku = i.skuName.toLowerCase()
    return (
      prod.includes(tier.includes('premium') ? 'premium' : tier.includes('basic') ? 'basic' : 'standard') &&
      (sku === sizeCode.toLowerCase() || i.meterName.toLowerCase().includes(sizeCode.toLowerCase()))
    )
  })

  const payg = candidates.find(
    (i) => i.priceType === 'Consumption' && i.unitOfMeasure === '1 Hour'
  )
  if (!payg) {
    return makeUnmappedResult(
      `No Redis Cache meter found for ${tier} ${sizeCode} in ${loc}`,
      items
    )
  }

  const monthlyPayg = roundMoney(payg.retailPrice * hoursPerMonth)
  const commit = computeCommitmentPrices({
    paygItem: payg,
    allItems: candidates,
    monthlyPayg,
    instanceCount: 1,
    hoursPerMonth,
  })

  return {
    pricingStatus: 'exact',
    pricingBasis: `Azure Cache for Redis ${tier} ${sizeCode} × ${hoursPerMonth}h`,
    meterName: payg.meterName,
    productName: payg.productName,
    unitOfMeasure: payg.unitOfMeasure,
    quantity: hoursPerMonth,
    unitPricePayg: payg.retailPrice,
    monthlyPayg,
    ...commit,
    matchedItems: candidates.slice(0, 8),
  }
}

async function priceContainerRegistry(
  resource: SnapshotResource,
  loc: string,
  fetchPrices: RetailPriceFetcher
): Promise<PricingResult> {
  const tier = (resource.skuName || resource.skuTier || 'Basic').toLowerCase()
  const filter = `serviceName eq 'Container Registry' and armRegionName eq '${loc}'`
  const items = await fetchPrices(`acr:${loc}`, filter)

  const payg = items.find(
    (i) =>
      i.priceType === 'Consumption' &&
      i.skuName.toLowerCase() === tier &&
      i.meterName.toLowerCase().includes('registry unit') &&
      i.unitOfMeasure === '1/Day'
  )

  if (!payg) {
    return makeUnmappedResult(
      `No Container Registry meter found for ${tier} in ${loc}`,
      items
    )
  }

  const days = 30.42
  const monthlyPayg = roundMoney(payg.retailPrice * days)
  return {
    pricingStatus: 'exact',
    pricingBasis: `Container Registry ${tier} (${days} days/mo)`,
    meterName: payg.meterName,
    productName: payg.productName,
    unitOfMeasure: payg.unitOfMeasure,
    quantity: days,
    unitPricePayg: payg.retailPrice,
    monthlyPayg,
    monthlyRi1y: monthlyPayg,
    monthlyRi3y: monthlyPayg,
    ri1yEligible: false,
    ri3yEligible: false,
    ri1yType: null,
    ri3yType: null,
    matchedItems: items.slice(0, 6),
  }
}

async function pricePublicIp(
  resource: SnapshotResource,
  loc: string,
  hoursPerMonth: number,
  fetchPrices: RetailPriceFetcher
): Promise<PricingResult> {
  const isStandard = (resource.skuName || 'Basic').toLowerCase() === 'standard'
  const isDynamic =
    !isStandard &&
    (resource.properties.publicIPAllocationMethod || '').toLowerCase() ===
      'dynamic'
  const filter = `serviceName eq 'Virtual Network' and armRegionName eq '${loc}'`
  const items = await fetchPrices(`pip:${loc}`, filter)

  const targetMeter = isStandard
    ? 'standard ipv4 static public ip'
    : isDynamic
      ? 'basic ipv4 dynamic public ip'
      : 'basic ipv4 static public ip'

  const payg =
    items.find(
      (i) =>
        i.priceType === 'Consumption' &&
        i.unitOfMeasure === '1 Hour' &&
        i.retailPrice > 0 &&
        i.meterName.toLowerCase().includes(targetMeter)
    ) ??
    items.find(
      (i) =>
        i.priceType === 'Consumption' &&
        i.unitOfMeasure === '1 Hour' &&
        i.retailPrice > 0 &&
        i.meterName.toLowerCase().includes('public ip') &&
        i.skuName.toLowerCase() === (isStandard ? 'standard' : 'basic')
    )

  if (!payg) {
    return makeUnmappedResult(`No Public IP meter found in ${loc}`, items)
  }

  const monthlyPayg = roundMoney(payg.retailPrice * hoursPerMonth)
  return {
    pricingStatus: 'exact',
    pricingBasis: `${isStandard ? 'Standard' : isDynamic ? 'Basic Dynamic' : 'Basic Static'} Public IP × ${hoursPerMonth} hrs/mo`,
    meterName: payg.meterName,
    productName: payg.productName,
    unitOfMeasure: payg.unitOfMeasure,
    quantity: hoursPerMonth,
    unitPricePayg: payg.retailPrice,
    monthlyPayg,
    monthlyRi1y: monthlyPayg,
    monthlyRi3y: monthlyPayg,
    ri1yEligible: false,
    ri3yEligible: false,
    ri1yType: null,
    ri3yType: null,
    matchedItems: items.filter((i) => i.meterName.toLowerCase().includes('ip')).slice(0, 6),
  }
}

async function priceLoadBalancer(
  resource: SnapshotResource,
  loc: string,
  hoursPerMonth: number,
  fetchPrices: RetailPriceFetcher
): Promise<PricingResult> {
  const sku = (resource.skuName || 'Basic').toLowerCase()
  if (sku === 'basic') {
    return makeFreeResult('Basic Load Balancer (free tier)')
  }

  const filter = `serviceName eq 'Load Balancer' and armRegionName eq '${loc}'`
  const items = await fetchPrices(`lb:${loc}`, filter)

  const payg = items.find(
    (i) =>
      i.priceType === 'Consumption' &&
      i.unitOfMeasure === '1 Hour' &&
      i.meterName.toLowerCase().includes('included lb rules')
  )

  if (!payg) {
    return makeUnmappedResult(`No Standard Load Balancer meter found in ${loc}`, items)
  }

  const monthlyPayg = roundMoney(payg.retailPrice * hoursPerMonth)
  return {
    pricingStatus: 'exact',
    pricingBasis: `Standard Load Balancer fixed rule charge × ${hoursPerMonth}h (data processed billed per GB)`,
    meterName: payg.meterName,
    productName: payg.productName,
    unitOfMeasure: payg.unitOfMeasure,
    quantity: hoursPerMonth,
    unitPricePayg: payg.retailPrice,
    monthlyPayg,
    monthlyRi1y: monthlyPayg,
    monthlyRi3y: monthlyPayg,
    ri1yEligible: false,
    ri3yEligible: false,
    ri1yType: null,
    ri3yType: null,
    matchedItems: items.slice(0, 6),
  }
}

async function priceAppGateway(
  resource: SnapshotResource,
  loc: string,
  hoursPerMonth: number,
  fetchPrices: RetailPriceFetcher
): Promise<PricingResult> {
  const sku = (resource.skuName || 'Standard_v2').toLowerCase()
  const isWaf = sku.includes('waf')
  const filter = `serviceName eq 'Application Gateway' and armRegionName eq '${loc}'`
  const items = await fetchPrices(`appgw:${loc}`, filter)

  const payg = items.find(
    (i) =>
      i.priceType === 'Consumption' &&
      i.unitOfMeasure === '1 Hour' &&
      i.meterName.toLowerCase().includes('fixed cost') &&
      (isWaf
        ? i.skuName.toLowerCase().includes('waf')
        : !i.skuName.toLowerCase().includes('waf'))
  )

  if (!payg) {
    return makeUnmappedResult(
      `No Application Gateway meter found for ${resource.skuName || 'Standard_v2'} in ${loc}`,
      items
    )
  }

  const monthlyPayg = roundMoney(payg.retailPrice * hoursPerMonth)
  return {
    pricingStatus: 'assumption_estimated',
    pricingBasis: `Application Gateway ${resource.skuName || 'Standard_v2'} fixed gateway × ${hoursPerMonth}h (excludes variable capacity units)`,
    meterName: payg.meterName,
    productName: payg.productName,
    unitOfMeasure: payg.unitOfMeasure,
    quantity: hoursPerMonth,
    unitPricePayg: payg.retailPrice,
    monthlyPayg,
    monthlyRi1y: monthlyPayg,
    monthlyRi3y: monthlyPayg,
    ri1yEligible: false,
    ri3yEligible: false,
    ri1yType: null,
    ri3yType: null,
    matchedItems: items.slice(0, 6),
  }
}

async function priceAzureFirewall(
  resource: SnapshotResource,
  loc: string,
  hoursPerMonth: number,
  fetchPrices: RetailPriceFetcher
): Promise<PricingResult> {
  const tier = (resource.skuTier || 'Standard').toLowerCase()
  const filter = `serviceName eq 'Azure Firewall' and armRegionName eq '${loc}'`
  const items = await fetchPrices(`azfw:${loc}`, filter)

  const payg = items.find(
    (i) =>
      i.priceType === 'Consumption' &&
      i.unitOfMeasure === '1 Hour' &&
      i.meterName.toLowerCase().includes('deployment') &&
      i.skuName.toLowerCase().includes(tier)
  )

  if (!payg) {
    return makeUnmappedResult(
      `No Azure Firewall meter found for ${tier} in ${loc}`,
      items
    )
  }

  const monthlyPayg = roundMoney(payg.retailPrice * hoursPerMonth)
  return {
    pricingStatus: 'assumption_estimated',
    pricingBasis: `Azure Firewall ${tier} deployment × ${hoursPerMonth}h (excludes variable GB processed)`,
    meterName: payg.meterName,
    productName: payg.productName,
    unitOfMeasure: payg.unitOfMeasure,
    quantity: hoursPerMonth,
    unitPricePayg: payg.retailPrice,
    monthlyPayg,
    monthlyRi1y: monthlyPayg,
    monthlyRi3y: monthlyPayg,
    ri1yEligible: false,
    ri3yEligible: false,
    ri1yType: null,
    ri3yType: null,
    matchedItems: items.slice(0, 6),
  }
}

async function priceVpnGateway(
  resource: SnapshotResource,
  loc: string,
  hoursPerMonth: number,
  fetchPrices: RetailPriceFetcher
): Promise<PricingResult> {
  const sku = (resource.skuName || 'VpnGw1').toLowerCase()
  const filter = `serviceName eq 'VPN Gateway' and armRegionName eq '${loc}'`
  const items = await fetchPrices(`vpngw:${loc}`, filter)

  const payg = items.find(
    (i) =>
      i.priceType === 'Consumption' &&
      i.unitOfMeasure === '1 Hour' &&
      (i.skuName.toLowerCase() === sku ||
        i.meterName.toLowerCase().includes(sku))
  )

  if (!payg) {
    return makeUnmappedResult(
      `No VPN Gateway meter found for ${resource.skuName || 'VpnGw1'} in ${loc}`,
      items
    )
  }

  const monthlyPayg = roundMoney(payg.retailPrice * hoursPerMonth)
  return {
    pricingStatus: 'exact',
    pricingBasis: `VPN Gateway ${resource.skuName || sku} × ${hoursPerMonth} hrs/mo`,
    meterName: payg.meterName,
    productName: payg.productName,
    unitOfMeasure: payg.unitOfMeasure,
    quantity: hoursPerMonth,
    unitPricePayg: payg.retailPrice,
    monthlyPayg,
    monthlyRi1y: monthlyPayg,
    monthlyRi3y: monthlyPayg,
    ri1yEligible: false,
    ri3yEligible: false,
    ri1yType: null,
    ri3yType: null,
    matchedItems: items.slice(0, 6),
  }
}

async function priceBastion(
  resource: SnapshotResource,
  loc: string,
  hoursPerMonth: number,
  fetchPrices: RetailPriceFetcher
): Promise<PricingResult> {
  const sku = (resource.skuName || 'Standard').toLowerCase()
  const filter = `serviceName eq 'Azure Bastion' and armRegionName eq '${loc}'`
  const items = await fetchPrices(`bastion:${loc}`, filter)

  const payg = items.find(
    (i) =>
      i.priceType === 'Consumption' &&
      i.unitOfMeasure === '1 Hour' &&
      i.skuName.toLowerCase().includes(sku.includes('basic') ? 'basic' : 'standard') &&
      i.meterName.toLowerCase().includes('gateway')
  ) ??
    items.find(
      (i) =>
        i.priceType === 'Consumption' &&
        i.unitOfMeasure === '1 Hour' &&
        i.skuName.toLowerCase().includes(sku.includes('basic') ? 'basic' : 'standard')
    )

  if (!payg) {
    return makeUnmappedResult(`No Azure Bastion meter found for ${sku} in ${loc}`, items)
  }

  const monthlyPayg = roundMoney(payg.retailPrice * hoursPerMonth)
  return {
    pricingStatus: 'exact',
    pricingBasis: `Azure Bastion ${sku} × ${hoursPerMonth} hrs/mo`,
    meterName: payg.meterName,
    productName: payg.productName,
    unitOfMeasure: payg.unitOfMeasure,
    quantity: hoursPerMonth,
    unitPricePayg: payg.retailPrice,
    monthlyPayg,
    monthlyRi1y: monthlyPayg,
    monthlyRi3y: monthlyPayg,
    ri1yEligible: false,
    ri3yEligible: false,
    ri1yType: null,
    ri3yType: null,
    matchedItems: items.slice(0, 6),
  }
}

async function priceNatGateway(
  resource: SnapshotResource,
  _loc: string,
  hoursPerMonth: number,
  fetchPrices: RetailPriceFetcher
): Promise<PricingResult> {
  // Azure publishes NAT Gateway under serviceName eq 'NAT Gateway' with Global region
  const filter = `serviceName eq 'NAT Gateway' and armRegionName eq 'Global'`
  const items = await fetchPrices('nat:global', filter)

  const gatewayItem = items.find(
    (i) =>
      i.priceType === 'Consumption' &&
      i.unitOfMeasure === '1 Hour' &&
      i.retailPrice > 0 &&
      i.meterName.toLowerCase().includes('gateway')
  )
  if (!gatewayItem) {
    return makeUnmappedResult('No NAT Gateway meter found', items)
  }

  const dataItem = items.find(
    (i) =>
      i.priceType === 'Consumption' &&
      i.unitOfMeasure === '1 GB' &&
      i.retailPrice > 0 &&
      i.meterName.toLowerCase().includes('data processed')
  )

  const hasMonitor =
    typeof resource.monitorMetricValue === 'number' &&
    resource.monitorMetricValue >= 0
  const gbProcessed = hasMonitor ? resource.monitorMetricValue! : 0
  const monthlyPayg = roundMoney(
    gatewayItem.retailPrice * hoursPerMonth +
      (dataItem ? dataItem.retailPrice * gbProcessed : 0)
  )

  return {
    pricingStatus: hasMonitor ? 'monitor_estimated' : 'assumption_estimated',
    pricingBasis: hasMonitor
      ? `NAT Gateway × ${hoursPerMonth}h + Monitor ${gbProcessed} GB processed`
      : `NAT Gateway fixed × ${hoursPerMonth}h (excludes variable data processed per GB)`,
    meterName: gatewayItem.meterName,
    productName: gatewayItem.productName,
    unitOfMeasure: gatewayItem.unitOfMeasure,
    quantity: hoursPerMonth,
    unitPricePayg: gatewayItem.retailPrice,
    monthlyPayg,
    monthlyRi1y: monthlyPayg,
    monthlyRi3y: monthlyPayg,
    ri1yEligible: false,
    ri3yEligible: false,
    ri1yType: null,
    ri3yType: null,
    matchedItems: items.slice(0, 6),
  }
}

async function pricePrivateEndpoint(
  loc: string,
  hoursPerMonth: number,
  fetchPrices: RetailPriceFetcher
): Promise<PricingResult> {
  const filter = `serviceName eq 'Azure Private Link' and armRegionName eq '${loc}'`
  const items = await fetchPrices(`privatelink:${loc}`, filter)

  const payg = items.find(
    (i) =>
      i.priceType === 'Consumption' &&
      i.unitOfMeasure === '1 Hour' &&
      i.meterName.toLowerCase().includes('private endpoint')
  )
  if (!payg) {
    return makeUnmappedResult(`No Private Endpoint meter found in ${loc}`, items)
  }

  const monthlyPayg = roundMoney(payg.retailPrice * hoursPerMonth)
  return {
    pricingStatus: 'exact',
    pricingBasis: `Azure Private Endpoint × ${hoursPerMonth} hrs/mo`,
    meterName: payg.meterName,
    productName: payg.productName,
    unitOfMeasure: payg.unitOfMeasure,
    quantity: hoursPerMonth,
    unitPricePayg: payg.retailPrice,
    monthlyPayg,
    monthlyRi1y: monthlyPayg,
    monthlyRi3y: monthlyPayg,
    ri1yEligible: false,
    ri3yEligible: false,
    ri1yType: null,
    ri3yType: null,
    matchedItems: items.slice(0, 6),
  }
}

async function priceDnsZone(
  type: string,
  fetchPrices: RetailPriceFetcher
): Promise<PricingResult> {
  const isPrivate = type.includes('privatednszones')
  const filter = `serviceName eq 'Azure DNS' and priceType eq 'Consumption'`
  const items = await fetchPrices('azuredns:global', filter)

  const payg = items.find(
    (i) =>
      i.unitOfMeasure === '1/Month' &&
      (isPrivate
        ? i.meterName.toLowerCase().includes('private zone')
        : i.meterName.toLowerCase().includes('public zone'))
  )
  if (!payg) {
    return makeUnmappedResult('No Azure DNS Hosted Zone meter found', items)
  }

  const monthlyPayg = roundMoney(payg.retailPrice)
  return {
    pricingStatus: 'exact',
    pricingBasis: `Azure ${isPrivate ? 'Private' : 'Public'} DNS Hosted Zone`,
    meterName: payg.meterName,
    productName: payg.productName,
    unitOfMeasure: payg.unitOfMeasure,
    quantity: 1,
    unitPricePayg: payg.retailPrice,
    monthlyPayg,
    monthlyRi1y: monthlyPayg,
    monthlyRi3y: monthlyPayg,
    ri1yEligible: false,
    ri3yEligible: false,
    ri1yType: null,
    ri3yType: null,
    matchedItems: items.slice(0, 6),
  }
}

async function priceLogAnalytics(
  resource: SnapshotResource,
  loc: string,
  fetchPrices: RetailPriceFetcher
): Promise<PricingResult> {
  const filter = `serviceName eq 'Log Analytics' and armRegionName eq '${loc}'`
  const items = await fetchPrices(`law:${loc}`, filter)

  const payg =
    items.find(
      (i) =>
        i.priceType === 'Consumption' &&
        i.unitOfMeasure === '1 GB' &&
        i.retailPrice > 0 &&
        i.meterName.toLowerCase().includes('pay-as-you-go data ingestion')
    ) ??
    items.find(
      (i) =>
        i.priceType === 'Consumption' &&
        i.unitOfMeasure === '1 GB' &&
        i.retailPrice > 0 &&
        i.meterName.toLowerCase().includes('data ingestion')
    ) ??
    items.find(
      (i) =>
        i.priceType === 'Consumption' &&
        i.unitOfMeasure === '1 GB' &&
        i.retailPrice > 0 &&
        i.meterName.toLowerCase().includes('data analyzed')
    )

  if (!payg) {
    return makeUnmappedResult(`No Log Analytics ingestion meter found in ${loc}`, items)
  }

  const gb =
    typeof resource.monitorMetricValue === 'number' &&
    resource.monitorMetricValue > 0
      ? resource.monitorMetricValue
      : 50
  const monthlyPayg = roundMoney(payg.retailPrice * gb)

  return {
    pricingStatus: 'assumption_estimated',
    pricingBasis: `Log Analytics assumed ${gb} GB/mo ingestion (edit in Inventory to match workspace volume)`,
    meterName: payg.meterName,
    productName: payg.productName,
    unitOfMeasure: payg.unitOfMeasure,
    quantity: gb,
    unitPricePayg: payg.retailPrice,
    monthlyPayg,
    monthlyRi1y: monthlyPayg,
    monthlyRi3y: monthlyPayg,
    ri1yEligible: false,
    ri3yEligible: false,
    ri1yType: null,
    ri3yType: null,
    matchedItems: items.slice(0, 6),
  }
}

async function priceKeyVault(
  loc: string,
  fetchPrices: RetailPriceFetcher
): Promise<PricingResult> {
  const filter = `serviceName eq 'Key Vault' and armRegionName eq '${loc}'`
  const items = await fetchPrices(`kv:${loc}`, filter)

  const payg = items.find(
    (i) =>
      i.priceType === 'Consumption' &&
      i.skuName.toLowerCase() === 'standard' &&
      i.meterName.toLowerCase().includes('operations')
  )

  if (!payg) {
    return makeUnmappedResult(`No Key Vault Standard meter found in ${loc}`, items)
  }

  // Assume 50,000 operations (5 units of 10k)
  const units = 5
  const monthlyPayg = roundMoney(payg.retailPrice * units)
  return {
    pricingStatus: 'assumption_estimated',
    pricingBasis: 'Key Vault Standard assumed ~50k operations/mo',
    meterName: payg.meterName,
    productName: payg.productName,
    unitOfMeasure: payg.unitOfMeasure,
    quantity: units,
    unitPricePayg: payg.retailPrice,
    monthlyPayg,
    monthlyRi1y: monthlyPayg,
    monthlyRi3y: monthlyPayg,
    ri1yEligible: false,
    ri3yEligible: false,
    ri1yType: null,
    ri3yType: null,
    matchedItems: items.slice(0, 6),
  }
}

async function priceGenericFallback(
  resource: SnapshotResource,
  loc: string,
  hoursPerMonth: number,
  fetchPrices: RetailPriceFetcher
): Promise<PricingResult> {
  const type = resource.resourceType.toLowerCase()
  if (type === 'microsoft.sqlvirtualmachine/sqlvirtualmachines') {
    return makeUnmappedResult(
      'SQL Server on Azure VM licensing — verify Enterprise/Standard PAYG vs Software Assurance/AHUB and enter monthly override if PAYG'
    )
  }
  if (type === 'microsoft.recoveryservices/vaults') {
    return makeUnmappedResult(
      'Azure Backup / Recovery Services Vault — billed per protected instance + backup storage GB; enter monthly override after checking vault usage'
    )
  }

  const sku = resource.skuName
  if (!sku) {
    return makeUnmappedResult(
      `Resource type "${resource.resourceType}" requires manual review (no automated meter mapping)`
    )
  }

  const filter = `armSkuName eq '${sku}' and armRegionName eq '${loc}' and priceType eq 'Consumption'`
  const items = await fetchPrices(`generic:${sku}:${loc}`, filter)
  const payg = items.find((i) => !isNonStandardMeter(i))

  if (!payg) {
    return makeUnmappedResult(
      `Resource type "${resource.resourceType}" (${sku}) has no exact automated meter match — review & override manually`,
      items
    )
  }

  const qty = payg.unitOfMeasure === '1 Hour' ? hoursPerMonth : 1
  const monthlyPayg = roundMoney(payg.retailPrice * qty)

  return {
    pricingStatus: 'assumption_estimated',
    pricingBasis: `Matched SKU ${sku} (${payg.serviceName}) — verify meter "${payg.meterName}"`,
    meterName: payg.meterName,
    productName: payg.productName,
    unitOfMeasure: payg.unitOfMeasure,
    quantity: qty,
    unitPricePayg: payg.retailPrice,
    monthlyPayg,
    monthlyRi1y: monthlyPayg,
    monthlyRi3y: monthlyPayg,
    ri1yEligible: false,
    ri3yEligible: false,
    ri1yType: null,
    ri3yType: null,
    matchedItems: items.slice(0, 6),
  }
}
