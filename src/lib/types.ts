export const SUPPORTED_CURRENCIES = [
  'USD',
  'EUR',
  'GBP',
  'CAD',
  'AUD',
  'JPY',
  'CHF',
  'SEK',
  'NOK',
  'DKK',
] as const

export type CurrencyCode = (typeof SUPPORTED_CURRENCIES)[number]

export type CloudProvider = 'azure'

export type SnapshotSource = 'azure_live' | 'upload_json' | 'upload_csv' | 'sample'

export type PricingStatus =
  | 'pending'
  | 'exact'
  | 'monitor_estimated'
  | 'assumption_estimated'
  | 'manual_override'
  | 'free'
  | 'unmapped'

export type ServiceCategory =
  | 'Compute'
  | 'Storage & Disks'
  | 'Databases'
  | 'Networking'
  | 'App Services & Web'
  | 'Containers & AKS'
  | 'Analytics & Monitoring'
  | 'Security & Identity'
  | 'Backup & Recovery'
  | 'Other'

export type CommitmentType = 'Reservation' | 'SavingsPlan' | null

export type TeamRole = 'owner' | 'admin' | 'member'
export type TeamInviteRole = 'admin' | 'member'
export type TeamInvitationStatus = 'pending' | 'accepted' | 'declined' | 'revoked'
export type BrandingPreset = 'generic' | 'personal' | 'team'

export interface AppSettings {
  userId: string
  customerName: string
  preparedBy: string
  currencyCode: string
  hoursPerMonth: number
  logoDataUrl: string | null
  azureTenantId: string | null
  azureClientId: string | null
  hasClientSecret: boolean
  azureSubscriptionIds: string[]
  updatedAt: string
}

export interface TeamBranding {
  teamId: string
  teamName: string
  customerName: string | null
  preparedBy: string | null
  logoDataUrl: string | null
}

export interface TeamMemberInfo {
  id: string
  teamId: string
  userId: string
  name: string
  email: string
  image: string | null
  role: TeamRole
  joinedAt: string
}

export interface TeamInvitationInfo {
  id: string
  teamId: string
  teamName: string
  email: string
  role: TeamInviteRole
  invitedByUserId: string
  invitedByName: string
  token: string
  status: TeamInvitationStatus
  expiresAt: string
  createdAt: string
}

export interface TeamSummary {
  id: string
  name: string
  slug: string
  role: TeamRole
  memberCount: number
  brandCustomerName: string | null
  brandPreparedBy: string | null
  brandLogoDataUrl: string | null
  members: TeamMemberInfo[]
  pendingInvitations: TeamInvitationInfo[]
  createdAt: string
  updatedAt: string
}

export interface SnapshotSummary {
  id: string
  ownerUserId: string
  ownerName: string
  teamId: string | null
  teamName: string | null
  isOwner: boolean
  cloudProvider: CloudProvider
  name: string
  source: SnapshotSource
  currencyCode: string
  hoursPerMonth: number
  subscriptionCount: number
  resourceCount: number
  pricedCount: number
  estimatedCount: number
  unmappedCount: number
  freeCount: number
  totalMonthlyPayg: number
  totalMonthlyRi1y: number
  totalMonthlyRi3y: number
  notes: string | null
  createdAt: string
}

export interface CompactResourceProperties {
  vmSize?: string
  osType?: string
  licenseType?: string
  powerState?: string
  diskSizeGB?: number
  diskIOPSReadWrite?: number
  diskMBpsReadWrite?: number
  accessTier?: string
  numberOfWorkers?: number
  capacity?: number
  reserved?: boolean
  agentPoolProfiles?: Array<{
    name?: string
    count?: number
    vmSize?: string
    osType?: string
  }>
  maxSizeBytes?: number
  storageSizeGB?: number
  tier?: string
  sku?: string
  publicIPAllocationMethod?: string
  dataRetention?: number
  retentionInDays?: number
  workspaceCapping?: number
  serverFarmId?: string
  state?: string
}

export interface NormalizedAzureResource {
  armId: string
  subscriptionId: string
  subscriptionName: string | null
  resourceGroup: string
  name: string
  resourceType: string
  serviceCategory: ServiceCategory
  location: string
  skuName: string | null
  skuTier: string | null
  kind: string | null
  powerState: string | null
  tags: Record<string, string>
  properties: CompactResourceProperties
}

export interface SavingsPlanOption {
  retailPrice: number
  unitPrice: number
  term: string
}

export interface RetailPriceItem {
  currencyCode: string
  retailPrice: number
  unitPrice: number
  armRegionName: string
  skuName: string
  armSkuName: string
  productName: string
  meterName: string
  serviceName: string
  unitOfMeasure: string
  priceType: string
  reservationTerm?: string
  tierMinimumUnits?: number
  savingsPlan?: SavingsPlanOption[]
}

export interface SnapshotResource {
  id: string
  snapshotId: string
  armId: string
  subscriptionId: string
  subscriptionName: string | null
  resourceGroup: string
  name: string
  resourceType: string
  serviceCategory: ServiceCategory
  location: string
  skuName: string | null
  skuTier: string | null
  kind: string | null
  powerState: string | null
  tags: Record<string, string>
  properties: CompactResourceProperties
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
  monitorMetricName: string | null
  monitorMetricValue: number | null
  monitorMetricUnit: string | null
  isOverridden: boolean
  overrideMonthlyPayg: number | null
  overrideQuantity: number | null
  overrideNotes: string | null
  overrideUpdatedByName: string | null
  rawRetailItems: RetailPriceItem[]
}

export interface ReportBranding {
  customerName: string
  preparedBy: string
  logoDataUrl: string | null
}

export function buildGenericBranding(snapshotName?: string): ReportBranding {
  return {
    customerName: snapshotName?.trim() || 'Cloud Infrastructure Assessment',
    preparedBy: 'PocketCloud · Built by Vets',
    logoDataUrl: null,
  }
}

export interface GroupBreakdown {
  key: string
  label: string
  resourceCount: number
  monthlyPayg: number
  monthlyRi1y: number
  monthlyRi3y: number
  annualPayg: number
  percentOfPayg: number
}

export interface PricingCoverageStats {
  exact: number
  monitorEstimated: number
  assumptionEstimated: number
  manualOverride: number
  free: number
  unmapped: number
  pending: number
}

export interface ReportData {
  snapshot: SnapshotSummary
  branding: ReportBranding
  generatedAt: string
  totals: {
    monthlyPayg: number
    annualPayg: number
    monthlyRi1y: number
    annualRi1y: number
    savingsRi1yMonthly: number
    savingsRi1yAnnual: number
    savingsRi1yPercent: number
    monthlyRi3y: number
    annualRi3y: number
    savingsRi3yMonthly: number
    savingsRi3yAnnual: number
    savingsRi3yPercent: number
  }
  coverage: PricingCoverageStats
  byServiceCategory: GroupBreakdown[]
  byResourceGroup: GroupBreakdown[]
  bySubscription: GroupBreakdown[]
  byRegion: GroupBreakdown[]
  topCostDrivers: SnapshotResource[]
  needsReviewResources: SnapshotResource[]
  resources: SnapshotResource[]
}

export function formatCurrency(
  amount: number,
  currencyCode = 'USD',
  opts?: { maximumFractionDigits?: number; minimumFractionDigits?: number }
): string {
  const safe = Number.isFinite(amount) ? amount : 0
  const maxFrac =
    opts?.maximumFractionDigits ?? (currencyCode === 'JPY' ? 0 : 2)
  const minFrac =
    opts?.minimumFractionDigits ?? (currencyCode === 'JPY' ? 0 : 2)
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currencyCode || 'USD',
      minimumFractionDigits: minFrac,
      maximumFractionDigits: maxFrac,
    }).format(safe)
  } catch {
    return `${currencyCode} ${safe.toFixed(maxFrac)}`
  }
}

export function formatNumber(value: number, maxDecimals = 2): string {
  const safe = Number.isFinite(value) ? value : 0
  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: maxDecimals,
  }).format(safe)
}

export function formatPercent(value: number): string {
  const safe = Number.isFinite(value) ? value : 0
  return `${safe.toFixed(1)}%`
}
