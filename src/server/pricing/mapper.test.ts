import { describe, expect, it } from 'vitest'
import type { RetailPriceItem, SnapshotResource } from '@/lib/types'
import { priceResource, resolveDiskTier } from '@/server/pricing/mapper'
import type { RetailPriceFetcher } from '@/server/pricing/retailApi'

function makeBaseResource(
  overrides: Partial<SnapshotResource>
): SnapshotResource {
  return {
    id: 'res-1',
    snapshotId: 'snap-1',
    armId: '/subscriptions/sub-1/resourceGroups/rg-1/providers/test/item',
    subscriptionId: 'sub-1',
    subscriptionName: 'Prod',
    resourceGroup: 'rg-1',
    name: 'test-resource',
    resourceType: 'microsoft.compute/virtualmachines',
    serviceCategory: 'Compute',
    location: 'eastus',
    skuName: null,
    skuTier: null,
    kind: null,
    powerState: null,
    tags: {},
    properties: {},
    pricingStatus: 'pending',
    pricingBasis: null,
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
    monitorMetricName: null,
    monitorMetricValue: null,
    monitorMetricUnit: null,
    isOverridden: false,
    overrideMonthlyPayg: null,
    overrideQuantity: null,
    overrideNotes: null,
    rawRetailItems: [],
    ...overrides,
  }
}

const mockFetcher: RetailPriceFetcher = async (cacheKey) => {
  if (cacheKey.startsWith('vm:Standard_D4s_v5:eastus')) {
    const items: RetailPriceItem[] = [
      {
        currencyCode: 'USD',
        retailPrice: 0.192,
        unitPrice: 0.192,
        armRegionName: 'eastus',
        skuName: 'D4s v5',
        armSkuName: 'Standard_D4s_v5',
        productName: 'Virtual Machines Dsv5 Series',
        meterName: 'D4s v5',
        serviceName: 'Virtual Machines',
        unitOfMeasure: '1 Hour',
        priceType: 'Consumption',
        savingsPlan: [
          { term: '1 Year', retailPrice: 0.132, unitPrice: 0.132 },
          { term: '3 Years', retailPrice: 0.095, unitPrice: 0.095 },
        ],
      },
      {
        currencyCode: 'USD',
        retailPrice: 992,
        unitPrice: 992,
        armRegionName: 'eastus',
        skuName: 'D4s v5',
        armSkuName: 'Standard_D4s_v5',
        productName: 'Virtual Machines Dsv5 Series',
        meterName: 'D4s v5',
        serviceName: 'Virtual Machines',
        unitOfMeasure: '1 Hour',
        priceType: 'Reservation',
        reservationTerm: '1 Year',
      },
      {
        currencyCode: 'USD',
        retailPrice: 1850,
        unitPrice: 1850,
        armRegionName: 'eastus',
        skuName: 'D4s v5',
        armSkuName: 'Standard_D4s_v5',
        productName: 'Virtual Machines Dsv5 Series',
        meterName: 'D4s v5',
        serviceName: 'Virtual Machines',
        unitOfMeasure: '1 Hour',
        priceType: 'Reservation',
        reservationTerm: '3 Years',
      },
      {
        currencyCode: 'USD',
        retailPrice: 0.376,
        unitPrice: 0.376,
        armRegionName: 'eastus',
        skuName: 'D4s v5',
        armSkuName: 'Standard_D4s_v5',
        productName: 'Virtual Machines Dsv5 Series Windows',
        meterName: 'D4s v5',
        serviceName: 'Virtual Machines',
        unitOfMeasure: '1 Hour',
        priceType: 'Consumption',
      },
    ]
    return items
  }

  if (cacheKey.startsWith('disk:Premium SSD Managed Disks:eastus')) {
    return [
      {
        currencyCode: 'USD',
        retailPrice: 19.71,
        unitPrice: 19.71,
        armRegionName: 'eastus',
        skuName: 'P10 LRS',
        armSkuName: '',
        productName: 'Premium SSD Managed Disks',
        meterName: 'P10 LRS Disk',
        serviceName: 'Storage',
        unitOfMeasure: '1/Month',
        priceType: 'Consumption',
      },
      {
        currencyCode: 'USD',
        retailPrice: 135.17,
        unitPrice: 135.17,
        armRegionName: 'eastus',
        skuName: 'P30 LRS',
        armSkuName: '',
        productName: 'Premium SSD Managed Disks',
        meterName: 'P30 LRS Disk',
        serviceName: 'Storage',
        unitOfMeasure: '1/Month',
        priceType: 'Consumption',
      },
    ]
  }

  if (cacheKey.startsWith('blob:eastus')) {
    return [
      {
        currencyCode: 'USD',
        retailPrice: 0.0184,
        unitPrice: 0.0184,
        armRegionName: 'eastus',
        skuName: 'Hot LRS',
        armSkuName: '',
        productName: 'Blob Storage',
        meterName: 'Hot LRS Data Stored',
        serviceName: 'Storage',
        unitOfMeasure: '1 GB/Month',
        priceType: 'Consumption',
        tierMinimumUnits: 0,
      },
    ]
  }

  if (cacheKey.startsWith('appservice:eastus')) {
    return [
      {
        currencyCode: 'USD',
        retailPrice: 0.145,
        unitPrice: 0.145,
        armRegionName: 'eastus',
        skuName: 'P1v3',
        armSkuName: '',
        productName: 'Azure App Service Premium v3 Plan - Linux',
        meterName: 'P1v3',
        serviceName: 'Azure App Service',
        unitOfMeasure: '1 Hour',
        priceType: 'Consumption',
        savingsPlan: [{ term: '1 Year', retailPrice: 0.1, unitPrice: 0.1 }],
      },
    ]
  }

  return []
}

describe('pricing mapper', () => {
  it('resolves managed disk tiers across sizes and families', () => {
    expect(resolveDiskTier('Premium_LRS', 128)).toEqual({
      tierCode: 'P10',
      family: 'Premium',
      redundancy: 'LRS',
    })
    expect(resolveDiskTier('Premium_LRS', 1024)).toEqual({
      tierCode: 'P30',
      family: 'Premium',
      redundancy: 'LRS',
    })
    expect(resolveDiskTier('StandardSSD_ZRS', 256)).toEqual({
      tierCode: 'E15',
      family: 'StandardSSD',
      redundancy: 'ZRS',
    })
    expect(resolveDiskTier('Standard_LRS', 512)).toEqual({
      tierCode: 'S20',
      family: 'StandardHDD',
      redundancy: 'LRS',
    })
  })

  it('prices Linux and Windows VMs with 1-Yr & 3-Yr commitments and $0 for deallocated VMs', async () => {
    const linuxVm = makeBaseResource({
      properties: { vmSize: 'Standard_D4s_v5', osType: 'Linux' },
      powerState: 'PowerState/running',
    })
    const res = await priceResource(linuxVm, 730, mockFetcher)
    expect(res.pricingStatus).toBe('exact')
    expect(res.monthlyPayg).toBeCloseTo(140.16, 2)
    // Reservation 992 / 12 = 82.67 vs SavingsPlan 0.132 * 730 = 96.36 -> picks Reservation
    expect(res.monthlyRi1y).toBeCloseTo(82.67, 2)
    expect(res.ri1yType).toBe('Reservation')
    // Reservation 1850 / 36 = 51.39
    expect(res.monthlyRi3y).toBeCloseTo(51.39, 2)

    const winVm = makeBaseResource({
      properties: { vmSize: 'Standard_D4s_v5', osType: 'Windows' },
      powerState: 'PowerState/running',
    })
    const winRes = await priceResource(winVm, 730, mockFetcher)
    expect(winRes.monthlyPayg).toBeCloseTo(274.48, 2)

    const stoppedVm = makeBaseResource({
      properties: { vmSize: 'Standard_D4s_v5', osType: 'Linux' },
      powerState: 'PowerState/deallocated',
    })
    const stoppedRes = await priceResource(stoppedVm, 730, mockFetcher)
    expect(stoppedRes.monthlyPayg).toBe(0)
    expect(stoppedRes.pricingStatus).toBe('exact')
  })

  it('prices Managed Disks by tier', async () => {
    const disk = makeBaseResource({
      resourceType: 'microsoft.compute/disks',
      serviceCategory: 'Storage & Disks',
      skuName: 'Premium_LRS',
      properties: { diskSizeGB: 128 },
    })
    const res = await priceResource(disk, 730, mockFetcher)
    expect(res.pricingStatus).toBe('exact')
    expect(res.monthlyPayg).toBe(19.71)
    expect(res.monthlyRi1y).toBe(19.71)
  })

  it('uses Azure Monitor UsedCapacity when available and falls back to assumption otherwise', async () => {
    const saMonitored = makeBaseResource({
      resourceType: 'microsoft.storage/storageaccounts',
      serviceCategory: 'Storage & Disks',
      skuName: 'Standard_LRS',
      properties: { accessTier: 'Hot' },
      monitorMetricName: 'UsedCapacity',
      monitorMetricValue: 1500,
      monitorMetricUnit: 'GiB',
    })
    const monRes = await priceResource(saMonitored, 730, mockFetcher)
    expect(monRes.pricingStatus).toBe('monitor_estimated')
    expect(monRes.monthlyPayg).toBeCloseTo(27.6, 2)

    const saAssumed = makeBaseResource({
      resourceType: 'microsoft.storage/storageaccounts',
      serviceCategory: 'Storage & Disks',
      skuName: 'Standard_LRS',
      properties: { accessTier: 'Hot' },
    })
    const assumedRes = await priceResource(saAssumed, 730, mockFetcher)
    expect(assumedRes.pricingStatus).toBe('assumption_estimated')
    expect(assumedRes.quantity).toBe(100)
  })

  it('prices multi-instance App Service Plans and AKS node pools', async () => {
    const asp = makeBaseResource({
      resourceType: 'microsoft.web/serverfarms',
      serviceCategory: 'App Services & Web',
      skuName: 'P1v3',
      kind: 'linux',
      properties: { numberOfWorkers: 2, reserved: true },
    })
    const aspRes = await priceResource(asp, 730, mockFetcher)
    expect(aspRes.pricingStatus).toBe('exact')
    expect(aspRes.monthlyPayg).toBeCloseTo(0.145 * 730 * 2, 2)
    expect(aspRes.monthlyRi1y).toBeCloseTo(0.1 * 730 * 2, 2)

    const aks = makeBaseResource({
      resourceType: 'microsoft.containerservice/managedclusters',
      serviceCategory: 'Containers & AKS',
      skuTier: 'Standard',
      properties: {
        agentPoolProfiles: [
          { name: 'system', count: 3, vmSize: 'Standard_D4s_v5', osType: 'Linux' },
        ],
      },
    })
    const aksRes = await priceResource(aks, 730, mockFetcher)
    expect(aksRes.pricingStatus).toBe('exact')
    // 3 * (0.192 * 730) + 73 SLA = 420.48 + 73 = 493.48
    expect(aksRes.monthlyPayg).toBeCloseTo(493.48, 2)
  })

  it('marks structural resources free and unknown types without SKU as unmapped', async () => {
    const vnet = makeBaseResource({
      resourceType: 'microsoft.network/virtualnetworks',
      serviceCategory: 'Networking',
    })
    const vnetRes = await priceResource(vnet, 730, mockFetcher)
    expect(vnetRes.pricingStatus).toBe('free')
    expect(vnetRes.monthlyPayg).toBe(0)

    const unknown = makeBaseResource({
      resourceType: 'microsoft.custom/unknownthing',
      serviceCategory: 'Other',
    })
    const unkRes = await priceResource(unknown, 730, mockFetcher)
    expect(unkRes.pricingStatus).toBe('unmapped')
  })
})
