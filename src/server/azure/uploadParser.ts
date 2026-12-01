import type { NormalizedAzureResource } from '@/lib/types'
import { normalizeArmResource } from '@/server/azure/normalize'

export interface ParsedUploadResult {
  format: 'json' | 'csv'
  resources: NormalizedAzureResource[]
}

export function parseCsvRows(csvText: string): string[][] {
  const text = csvText.replace(/^\uFEFF/, '')
  const rows: string[][] = []
  let currentRow: string[] = []
  let currentField = ''
  let inQuotes = false

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!
    const next = text[i + 1]

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"'
        i++
      } else if (ch === '"') {
        inQuotes = false
      } else {
        currentField += ch
      }
      continue
    }

    if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      currentRow.push(currentField)
      currentField = ''
    } else if (ch === '\r' && next === '\n') {
      currentRow.push(currentField)
      rows.push(currentRow)
      currentRow = []
      currentField = ''
      i++
    } else if (ch === '\n' || ch === '\r') {
      currentRow.push(currentField)
      rows.push(currentRow)
      currentRow = []
      currentField = ''
    } else {
      currentField += ch
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField)
    rows.push(currentRow)
  }

  return rows.filter((row) => row.some((cell) => cell.trim().length > 0))
}

function parseJsonValueOrString(val: string | undefined): unknown {
  if (!val) return undefined
  const trimmed = val.trim()
  if (
    (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
    (trimmed.startsWith('[') && trimmed.endsWith(']'))
  ) {
    try {
      return JSON.parse(trimmed)
    } catch {
      return trimmed
    }
  }
  return trimmed
}

function parseResilientJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    // Strip Azure CLI warning/preview preambles that precede JSON output
    const candidates: Array<{ open: number; closeChar: '}' | ']' }> = []
    let pos = 0
    while (pos < text.length && candidates.length < 10) {
      const nextObj = text.indexOf('{', pos)
      const nextArr = text.indexOf('[', pos)
      if (nextObj === -1 && nextArr === -1) break
      if (nextObj !== -1 && (nextArr === -1 || nextObj < nextArr)) {
        candidates.push({ open: nextObj, closeChar: '}' })
        pos = nextObj + 1
      } else {
        candidates.push({ open: nextArr, closeChar: ']' })
        pos = nextArr + 1
      }
    }

    for (const { open, closeChar } of candidates) {
      const close = text.lastIndexOf(closeChar)
      if (close > open) {
        try {
          return JSON.parse(text.slice(open, close + 1))
        } catch {
          // Try next candidate
        }
      }
    }

    if (
      /the command requires the extension/i.test(text) ||
      /extension\s+['"]?resource-graph/i.test(text)
    ) {
      throw new Error(
        'The uploaded file contains an Azure CLI extension prompt instead of JSON ("The command requires the extension resource-graph..."). Run "az extension add --name resource-graph --yes" first, then re-run your az graph query with --only-show-errors.'
      )
    }

    throw new Error(
      `Invalid JSON file: could not find valid JSON payload. File starts with: "${text.slice(0, 120).replace(/\s+/g, ' ')}"`
    )
  }
}

export function parseUploadedInventory(
  content: string,
  filename: string
): ParsedUploadResult {
  const trimmed = content.replace(/^\uFEFF/, '').trim()
  if (!trimmed) {
    throw new Error('Uploaded file is empty.')
  }

  const isJson =
    filename.toLowerCase().endsWith('.json') ||
    trimmed.startsWith('{') ||
    trimmed.startsWith('[')

  if (isJson) {
    const parsed = parseResilientJson(trimmed)

    let items: unknown[] = []
    if (Array.isArray(parsed)) {
      items = parsed
    } else if (parsed && typeof parsed === 'object') {
      const obj = parsed as Record<string, unknown>
      if (Array.isArray(obj.data)) {
        items = obj.data
      } else if (Array.isArray(obj.value)) {
        items = obj.value
      } else if (Array.isArray(obj.resources)) {
        items = obj.resources
      }
    }

    if (items.length === 0) {
      throw new Error(
        'No resource records found in JSON. Expected an array or { data: [...] } / { value: [...] }.'
      )
    }

    const resources = items
      .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
      .map((item) => normalizeArmResource(item))

    return { format: 'json', resources }
  }

  const rows = parseCsvRows(trimmed)
  if (rows.length < 2) {
    throw new Error('CSV file must include a header row and at least one resource row.')
  }

  const headers = rows[0]!.map((h) => h.trim().toLowerCase())
  const idx = (candidates: string[]): number =>
    headers.findIndex((h) => candidates.includes(h))

  const idIdx = idx(['id', 'armid', 'resourceid', 'resource_id'])
  const nameIdx = idx(['name', 'resourcename', 'resource_name'])
  const typeIdx = idx(['type', 'resourcetype', 'resource_type'])
  const locIdx = idx(['location', 'region'])
  const rgIdx = idx(['resourcegroup', 'resource_group', 'resourcegroupname'])
  const subIdIdx = idx(['subscriptionid', 'subscription_id'])
  const subNameIdx = idx(['subscriptionname', 'subscription_name', 'subscription'])
  const skuIdx = idx(['sku', 'skuname', 'sku_name', 'vmsize', 'vm_size'])
  const skuTierIdx = idx(['skutier', 'sku_tier', 'tier'])
  const kindIdx = idx(['kind'])
  const powerIdx = idx(['powerstate', 'power_state', 'state'])
  const diskSizeIdx = idx(['disksizegb', 'disk_size_gb'])
  const osTypeIdx = idx(['ostype', 'os_type'])
  const capacityIdx = idx(['capacity', 'instances', 'workers', 'nodecount'])
  const tagsIdx = idx(['tags', 'tags_json'])
  const propsIdx = idx(['properties', 'properties_json'])

  if (nameIdx === -1 && idIdx === -1) {
    throw new Error(
      'CSV must contain at least a "name" or "id" column, plus "type" and "location".'
    )
  }

  const resources: NormalizedAzureResource[] = []
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r]!
    const get = (colIdx: number): string | undefined =>
      colIdx >= 0 ? row[colIdx]?.trim() || undefined : undefined

    const rawPropsParsed = parseJsonValueOrString(get(propsIdx))
    const propsObj: Record<string, unknown> =
      rawPropsParsed && typeof rawPropsParsed === 'object' && !Array.isArray(rawPropsParsed)
        ? { ...(rawPropsParsed as Record<string, unknown>) }
        : {}

    const diskSizeRaw = get(diskSizeIdx)
    if (diskSizeRaw && !Number.isNaN(Number(diskSizeRaw))) {
      propsObj.diskSizeGB = Number(diskSizeRaw)
    }
    const osRaw = get(osTypeIdx)
    if (osRaw) {
      propsObj.osType = osRaw
    }

    const rawSku = parseJsonValueOrString(get(skuIdx))
    const capacityRaw = get(capacityIdx)
    const capacityNum =
      capacityRaw && !Number.isNaN(Number(capacityRaw))
        ? Number(capacityRaw)
        : undefined

    const rawTagsParsed = parseJsonValueOrString(get(tagsIdx))
    const tagsObj =
      rawTagsParsed && typeof rawTagsParsed === 'object' && !Array.isArray(rawTagsParsed)
        ? (rawTagsParsed as Record<string, unknown>)
        : {}

    const record: Record<string, unknown> = {
      id: get(idIdx),
      name: get(nameIdx),
      type: get(typeIdx),
      location: get(locIdx),
      resourceGroup: get(rgIdx),
      subscriptionId: get(subIdIdx),
      subscriptionName: get(subNameIdx),
      sku:
        rawSku && typeof rawSku === 'object'
          ? rawSku
          : rawSku
            ? { name: String(rawSku), tier: get(skuTierIdx), capacity: capacityNum }
            : undefined,
      skuTier: get(skuTierIdx),
      kind: get(kindIdx),
      powerState: get(powerIdx),
      capacity: capacityNum,
      tags: tagsObj,
      properties: propsObj,
    }

    resources.push(normalizeArmResource(record))
  }

  return { format: 'csv', resources }
}

export function getSampleAzureEstate(): NormalizedAzureResource[] {
  const subProd = '11111111-aaaa-4444-8888-prod00000001'
  const subShared = '22222222-bbbb-4444-8888-shared000002'
  const subMap = new Map<string, string>([
    [subProd, 'Contoso-Production'],
    [subShared, 'Contoso-SharedServices'],
  ])

  const rawSamples: Array<Record<string, unknown>> = [
    // Compute VMs
    {
      id: `/subscriptions/${subProd}/resourceGroups/rg-prod-app/providers/Microsoft.Compute/virtualMachines/vm-prod-api-01`,
      name: 'vm-prod-api-01',
      type: 'Microsoft.Compute/virtualMachines',
      location: 'eastus',
      subscriptionId: subProd,
      resourceGroup: 'rg-prod-app',
      powerState: 'PowerState/running',
      tags: { Environment: 'Production', Owner: 'Platform', CostCenter: 'CC-410' },
      properties: {
        hardwareProfile: { vmSize: 'Standard_D4s_v5' },
        storageProfile: { osDisk: { osType: 'Linux' } },
      },
    },
    {
      id: `/subscriptions/${subProd}/resourceGroups/rg-prod-app/providers/Microsoft.Compute/virtualMachines/vm-prod-api-02`,
      name: 'vm-prod-api-02',
      type: 'Microsoft.Compute/virtualMachines',
      location: 'eastus',
      subscriptionId: subProd,
      resourceGroup: 'rg-prod-app',
      powerState: 'PowerState/running',
      tags: { Environment: 'Production', Owner: 'Platform', CostCenter: 'CC-410' },
      properties: {
        hardwareProfile: { vmSize: 'Standard_D4s_v5' },
        storageProfile: { osDisk: { osType: 'Linux' } },
      },
    },
    {
      id: `/subscriptions/${subProd}/resourceGroups/rg-prod-app/providers/Microsoft.Compute/virtualMachines/vm-prod-erp-win01`,
      name: 'vm-prod-erp-win01',
      type: 'Microsoft.Compute/virtualMachines',
      location: 'eastus',
      subscriptionId: subProd,
      resourceGroup: 'rg-prod-app',
      powerState: 'PowerState/running',
      tags: { Environment: 'Production', Workload: 'ERP', CostCenter: 'CC-420' },
      properties: {
        hardwareProfile: { vmSize: 'Standard_D8s_v5' },
        storageProfile: { osDisk: { osType: 'Windows' } },
      },
    },
    {
      id: `/subscriptions/${subProd}/resourceGroups/rg-prod-data/providers/Microsoft.Compute/virtualMachines/vm-prod-bi-01`,
      name: 'vm-prod-bi-01',
      type: 'Microsoft.Compute/virtualMachines',
      location: 'eastus',
      subscriptionId: subProd,
      resourceGroup: 'rg-prod-data',
      powerState: 'PowerState/running',
      tags: { Environment: 'Production', Workload: 'Analytics', CostCenter: 'CC-430' },
      properties: {
        hardwareProfile: { vmSize: 'Standard_E4s_v5' },
        storageProfile: { osDisk: { osType: 'Windows' } },
      },
    },
    {
      id: `/subscriptions/${subShared}/resourceGroups/rg-shared-ops/providers/Microsoft.Compute/virtualMachines/vm-jumpbox-01`,
      name: 'vm-jumpbox-01',
      type: 'Microsoft.Compute/virtualMachines',
      location: 'eastus',
      subscriptionId: subShared,
      resourceGroup: 'rg-shared-ops',
      powerState: 'PowerState/running',
      tags: { Environment: 'Shared', Owner: 'SecOps' },
      properties: {
        hardwareProfile: { vmSize: 'Standard_B2ms' },
        storageProfile: { osDisk: { osType: 'Linux' } },
      },
    },
    {
      id: `/subscriptions/${subProd}/resourceGroups/rg-prod-app/providers/Microsoft.Compute/virtualMachines/vm-staging-worker`,
      name: 'vm-staging-worker',
      type: 'Microsoft.Compute/virtualMachines',
      location: 'eastus',
      subscriptionId: subProd,
      resourceGroup: 'rg-prod-app',
      powerState: 'PowerState/deallocated',
      tags: { Environment: 'Staging', Owner: 'Platform' },
      properties: {
        hardwareProfile: { vmSize: 'Standard_D4s_v5' },
        storageProfile: { osDisk: { osType: 'Linux' } },
      },
    },
    // Managed Disks
    {
      id: `/subscriptions/${subProd}/resourceGroups/rg-prod-app/providers/Microsoft.Compute/disks/disk-api-01-os`,
      name: 'disk-api-01-os',
      type: 'Microsoft.Compute/disks',
      location: 'eastus',
      subscriptionId: subProd,
      resourceGroup: 'rg-prod-app',
      sku: { name: 'Premium_LRS', tier: 'Premium' },
      properties: { diskSizeGB: 128 },
    },
    {
      id: `/subscriptions/${subProd}/resourceGroups/rg-prod-app/providers/Microsoft.Compute/disks/disk-erp-data`,
      name: 'disk-erp-data',
      type: 'Microsoft.Compute/disks',
      location: 'eastus',
      subscriptionId: subProd,
      resourceGroup: 'rg-prod-app',
      sku: { name: 'Premium_LRS', tier: 'Premium' },
      properties: { diskSizeGB: 1024 },
    },
    {
      id: `/subscriptions/${subProd}/resourceGroups/rg-prod-data/providers/Microsoft.Compute/disks/disk-bi-cache`,
      name: 'disk-bi-cache',
      type: 'Microsoft.Compute/disks',
      location: 'eastus',
      subscriptionId: subProd,
      resourceGroup: 'rg-prod-data',
      sku: { name: 'Premium_LRS', tier: 'Premium' },
      properties: { diskSizeGB: 512 },
    },
    {
      id: `/subscriptions/${subShared}/resourceGroups/rg-shared-ops/providers/Microsoft.Compute/disks/disk-jumpbox-os`,
      name: 'disk-jumpbox-os',
      type: 'Microsoft.Compute/disks',
      location: 'eastus',
      subscriptionId: subShared,
      resourceGroup: 'rg-shared-ops',
      sku: { name: 'StandardSSD_LRS', tier: 'Standard' },
      properties: { diskSizeGB: 256 },
    },
    // Storage Accounts
    {
      id: `/subscriptions/${subProd}/resourceGroups/rg-prod-data/providers/Microsoft.Storage/storageAccounts/stcontosodatalake`,
      name: 'stcontosodatalake',
      type: 'Microsoft.Storage/storageAccounts',
      location: 'eastus',
      subscriptionId: subProd,
      resourceGroup: 'rg-prod-data',
      sku: { name: 'Standard_LRS', tier: 'Standard' },
      kind: 'StorageV2',
      properties: { accessTier: 'Hot' },
    },
    {
      id: `/subscriptions/${subShared}/resourceGroups/rg-shared-ops/providers/Microsoft.Storage/storageAccounts/stcontosoarchive`,
      name: 'stcontosoarchive',
      type: 'Microsoft.Storage/storageAccounts',
      location: 'eastus',
      subscriptionId: subShared,
      resourceGroup: 'rg-shared-ops',
      sku: { name: 'Standard_GRS', tier: 'Standard' },
      kind: 'StorageV2',
      properties: { accessTier: 'Cool' },
    },
    // App Service Plan + Web Apps
    {
      id: `/subscriptions/${subProd}/resourceGroups/rg-prod-app/providers/Microsoft.Web/serverfarms/asp-prod-portal`,
      name: 'asp-prod-portal',
      type: 'Microsoft.Web/serverfarms',
      location: 'eastus',
      subscriptionId: subProd,
      resourceGroup: 'rg-prod-app',
      sku: { name: 'P1v3', tier: 'PremiumV3', capacity: 2 },
      kind: 'linux',
      properties: { numberOfWorkers: 2, reserved: true },
    },
    {
      id: `/subscriptions/${subProd}/resourceGroups/rg-prod-app/providers/Microsoft.Web/sites/app-customer-portal`,
      name: 'app-customer-portal',
      type: 'Microsoft.Web/sites',
      location: 'eastus',
      subscriptionId: subProd,
      resourceGroup: 'rg-prod-app',
      kind: 'app,linux',
      properties: {
        serverFarmId: `/subscriptions/${subProd}/resourceGroups/rg-prod-app/providers/Microsoft.Web/serverfarms/asp-prod-portal`,
      },
    },
    // Databases
    {
      id: `/subscriptions/${subProd}/resourceGroups/rg-prod-data/providers/Microsoft.Sql/servers/sql-contoso-prod`,
      name: 'sql-contoso-prod',
      type: 'Microsoft.Sql/servers',
      location: 'eastus',
      subscriptionId: subProd,
      resourceGroup: 'rg-prod-data',
    },
    {
      id: `/subscriptions/${subProd}/resourceGroups/rg-prod-data/providers/Microsoft.Sql/servers/sql-contoso-prod/databases/sqldb-core-erp`,
      name: 'sqldb-core-erp',
      type: 'Microsoft.Sql/servers/databases',
      location: 'eastus',
      subscriptionId: subProd,
      resourceGroup: 'rg-prod-data',
      sku: { name: 'GP_Gen5', tier: 'GeneralPurpose', capacity: 4 },
      properties: { maxSizeBytes: 268435456000 },
    },
    {
      id: `/subscriptions/${subProd}/resourceGroups/rg-prod-data/providers/Microsoft.Sql/servers/sql-contoso-prod/databases/sqldb-reporting`,
      name: 'sqldb-reporting',
      type: 'Microsoft.Sql/servers/databases',
      location: 'eastus',
      subscriptionId: subProd,
      resourceGroup: 'rg-prod-data',
      sku: { name: 'S2', tier: 'Standard' },
      properties: { maxSizeBytes: 268435456000 },
    },
    {
      id: `/subscriptions/${subProd}/resourceGroups/rg-prod-data/providers/Microsoft.DBforPostgreSQL/flexibleServers/psql-prod-events`,
      name: 'psql-prod-events',
      type: 'Microsoft.DBforPostgreSQL/flexibleServers',
      location: 'eastus',
      subscriptionId: subProd,
      resourceGroup: 'rg-prod-data',
      sku: { name: 'Standard_D2ds_v4', tier: 'GeneralPurpose' },
      properties: { storage: { storageSizeGB: 128 } },
    },
    {
      id: `/subscriptions/${subProd}/resourceGroups/rg-prod-data/providers/Microsoft.Cache/Redis/redis-prod-session`,
      name: 'redis-prod-session',
      type: 'Microsoft.Cache/Redis',
      location: 'eastus',
      subscriptionId: subProd,
      resourceGroup: 'rg-prod-data',
      sku: { name: 'Standard', tier: 'Standard', capacity: 2 },
    },
    // Containers & AKS
    {
      id: `/subscriptions/${subProd}/resourceGroups/rg-prod-aks/providers/Microsoft.ContainerService/managedClusters/aks-prod-eastus`,
      name: 'aks-prod-eastus',
      type: 'Microsoft.ContainerService/managedClusters',
      location: 'eastus',
      subscriptionId: subProd,
      resourceGroup: 'rg-prod-aks',
      sku: { name: 'Base', tier: 'Standard' },
      properties: {
        agentPoolProfiles: [
          { name: 'system', count: 3, vmSize: 'Standard_D4s_v5', osType: 'Linux' },
        ],
      },
    },
    {
      id: `/subscriptions/${subShared}/resourceGroups/rg-shared-ops/providers/Microsoft.ContainerRegistry/registries/acrcontosoprod`,
      name: 'acrcontosoprod',
      type: 'Microsoft.ContainerRegistry/registries',
      location: 'eastus',
      subscriptionId: subShared,
      resourceGroup: 'rg-shared-ops',
      sku: { name: 'Standard', tier: 'Standard' },
    },
    // Networking
    {
      id: `/subscriptions/${subShared}/resourceGroups/rg-hub-network/providers/Microsoft.Network/azureFirewalls/afw-hub-eastus`,
      name: 'afw-hub-eastus',
      type: 'Microsoft.Network/azureFirewalls',
      location: 'eastus',
      subscriptionId: subShared,
      resourceGroup: 'rg-hub-network',
      sku: { name: 'AZFW_VNet', tier: 'Standard' },
    },
    {
      id: `/subscriptions/${subProd}/resourceGroups/rg-hub-network/providers/Microsoft.Network/applicationGateways/agw-prod-waf`,
      name: 'agw-prod-waf',
      type: 'Microsoft.Network/applicationGateways',
      location: 'eastus',
      subscriptionId: subProd,
      resourceGroup: 'rg-hub-network',
      sku: { name: 'WAF_v2', tier: 'WAF_v2', capacity: 2 },
    },
    {
      id: `/subscriptions/${subShared}/resourceGroups/rg-hub-network/providers/Microsoft.Network/virtualNetworkGateways/vpngw-hub-01`,
      name: 'vpngw-hub-01',
      type: 'Microsoft.Network/virtualNetworkGateways',
      location: 'eastus',
      subscriptionId: subShared,
      resourceGroup: 'rg-hub-network',
      sku: { name: 'VpnGw1', tier: 'VpnGw1' },
    },
    {
      id: `/subscriptions/${subShared}/resourceGroups/rg-hub-network/providers/Microsoft.Network/bastionHosts/bas-hub-eastus`,
      name: 'bas-hub-eastus',
      type: 'Microsoft.Network/bastionHosts',
      location: 'eastus',
      subscriptionId: subShared,
      resourceGroup: 'rg-hub-network',
      sku: { name: 'Standard', tier: 'Standard' },
    },
    {
      id: `/subscriptions/${subShared}/resourceGroups/rg-hub-network/providers/Microsoft.Network/natGateways/nat-prod-egress`,
      name: 'nat-prod-egress',
      type: 'Microsoft.Network/natGateways',
      location: 'eastus',
      subscriptionId: subShared,
      resourceGroup: 'rg-hub-network',
      sku: { name: 'Standard', tier: 'Standard' },
    },
    {
      id: `/subscriptions/${subShared}/resourceGroups/rg-hub-network/providers/Microsoft.Network/publicIPAddresses/pip-afw-hub`,
      name: 'pip-afw-hub',
      type: 'Microsoft.Network/publicIPAddresses',
      location: 'eastus',
      subscriptionId: subShared,
      resourceGroup: 'rg-hub-network',
      sku: { name: 'Standard', tier: 'Regional' },
      properties: { publicIPAllocationMethod: 'Static' },
    },
    {
      id: `/subscriptions/${subShared}/resourceGroups/rg-hub-network/providers/Microsoft.Network/virtualNetworks/vnet-hub-eastus`,
      name: 'vnet-hub-eastus',
      type: 'Microsoft.Network/virtualNetworks',
      location: 'eastus',
      subscriptionId: subShared,
      resourceGroup: 'rg-hub-network',
    },
    // Analytics & Security
    {
      id: `/subscriptions/${subShared}/resourceGroups/rg-shared-ops/providers/Microsoft.OperationalInsights/workspaces/law-contoso-central`,
      name: 'law-contoso-central',
      type: 'Microsoft.OperationalInsights/workspaces',
      location: 'eastus',
      subscriptionId: subShared,
      resourceGroup: 'rg-shared-ops',
      sku: { name: 'PerGB2018' },
    },
    {
      id: `/subscriptions/${subShared}/resourceGroups/rg-shared-ops/providers/Microsoft.KeyVault/vaults/kv-contoso-prod`,
      name: 'kv-contoso-prod',
      type: 'Microsoft.KeyVault/vaults',
      location: 'eastus',
      subscriptionId: subShared,
      resourceGroup: 'rg-shared-ops',
      sku: { name: 'standard', tier: 'Standard' },
    },
    // Needs review example (custom / variable workload)
    {
      id: `/subscriptions/${subProd}/resourceGroups/rg-prod-data/providers/Microsoft.RecoveryServices/vaults/rsv-contoso-backup`,
      name: 'rsv-contoso-backup',
      type: 'Microsoft.RecoveryServices/vaults',
      location: 'eastus',
      subscriptionId: subProd,
      resourceGroup: 'rg-prod-data',
      sku: { name: 'Standard', tier: 'Standard' },
    },
  ]

  return rawSamples.map((raw) => normalizeArmResource(raw, subMap))
}
