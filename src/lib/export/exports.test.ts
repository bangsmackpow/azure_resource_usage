import { describe, expect, it } from 'vitest'
import ExcelJS from 'exceljs'
import { computeReportData } from '@/lib/export/aggregations'
import { generateCsvString } from '@/lib/export/csvReport'
import { generateExcelReportBuffer } from '@/lib/export/excelReport'
import { generatePdfReportBlob } from '@/lib/export/pdfReport'
import type { SnapshotResource, SnapshotSummary } from '@/lib/types'

function buildFixtureReport() {
  const snapshot: SnapshotSummary = {
    id: 'snap-test-1',
    ownerUserId: 'user-1',
    ownerName: 'Alex Rivera',
    teamId: null,
    teamName: null,
    isOwner: true,
    cloudProvider: 'azure',
    name: 'Q4 Baseline',
    source: 'sample',
    currencyCode: 'USD',
    hoursPerMonth: 730,
    subscriptionCount: 2,
    resourceCount: 3,
    pricedCount: 2,
    estimatedCount: 1,
    unmappedCount: 0,
    freeCount: 0,
    totalMonthlyPayg: 515.16,
    totalMonthlyRi1y: 380.16,
    totalMonthlyRi3y: 310.16,
    notes: 'Test fixture',
    createdAt: '2026-12-01T12:00:00.000Z',
  }

  const resources: SnapshotResource[] = [
    {
      id: 'r1',
      snapshotId: 'snap-test-1',
      armId: '/subscriptions/sub-1/resourceGroups/rg-app/providers/Microsoft.Compute/virtualMachines/vm-api-01',
      subscriptionId: 'sub-1',
      subscriptionName: 'Prod-Sub',
      resourceGroup: 'rg-app',
      name: 'vm-api-01',
      resourceType: 'microsoft.compute/virtualmachines',
      serviceCategory: 'Compute',
      location: 'eastus',
      skuName: 'Standard_D4s_v5',
      skuTier: null,
      kind: null,
      powerState: 'PowerState/running',
      tags: { Env: 'Prod' },
      properties: { vmSize: 'Standard_D4s_v5', osType: 'Linux' },
      pricingStatus: 'exact',
      pricingBasis: 'Standard_D4s_v5 (Linux) × 730 hrs/mo',
      meterName: 'D4s v5',
      productName: 'Virtual Machines Dsv5 Series',
      unitOfMeasure: '1 Hour',
      quantity: 730,
      unitPricePayg: 0.192,
      monthlyPayg: 140.16,
      monthlyRi1y: 85.16,
      monthlyRi3y: 55.16,
      ri1yEligible: true,
      ri3yEligible: true,
      ri1yType: 'Reservation',
      ri3yType: 'Reservation',
      monitorMetricName: null,
      monitorMetricValue: null,
      monitorMetricUnit: null,
      isOverridden: false,
      overrideMonthlyPayg: null,
      overrideQuantity: null,
      overrideNotes: null,
      overrideUpdatedByName: null,
      rawRetailItems: [],
    },
    {
      id: 'r2',
      snapshotId: 'snap-test-1',
      armId: '/subscriptions/sub-1/resourceGroups/rg-data/providers/Microsoft.Sql/servers/sql1/databases/db1',
      subscriptionId: 'sub-1',
      subscriptionName: 'Prod-Sub',
      resourceGroup: 'rg-data',
      name: 'sqldb-core',
      resourceType: 'microsoft.sql/servers/databases',
      serviceCategory: 'Databases',
      location: 'eastus',
      skuName: 'GP_Gen5',
      skuTier: 'GeneralPurpose',
      kind: null,
      powerState: null,
      tags: {},
      properties: { capacity: 4 },
      pricingStatus: 'exact',
      pricingBasis: 'Azure SQL GP_Gen5 4 vCore',
      meterName: 'vCore',
      productName: 'SQL Database',
      unitOfMeasure: '1 Hour',
      quantity: 2920,
      unitPricePayg: 0.12,
      monthlyPayg: 350,
      monthlyRi1y: 270,
      monthlyRi3y: 230,
      ri1yEligible: true,
      ri3yEligible: true,
      ri1yType: 'Reservation',
      ri3yType: 'Reservation',
      monitorMetricName: null,
      monitorMetricValue: null,
      monitorMetricUnit: null,
      isOverridden: false,
      overrideMonthlyPayg: null,
      overrideQuantity: null,
      overrideNotes: null,
      overrideUpdatedByName: null,
      rawRetailItems: [],
    },
    {
      id: 'r3',
      snapshotId: 'snap-test-1',
      armId: '/subscriptions/sub-2/resourceGroups/rg-ops/providers/Microsoft.Storage/storageAccounts/stlogs',
      subscriptionId: 'sub-2',
      subscriptionName: 'Shared-Sub',
      resourceGroup: 'rg-ops',
      name: 'stlogs',
      resourceType: 'microsoft.storage/storageaccounts',
      serviceCategory: 'Storage & Disks',
      location: 'eastus',
      skuName: 'Standard_LRS',
      skuTier: 'Standard',
      kind: 'StorageV2',
      powerState: null,
      tags: {},
      properties: { accessTier: 'Hot' },
      pricingStatus: 'assumption_estimated',
      pricingBasis: 'Assumed 100 GB stored',
      meterName: 'Hot LRS Data Stored',
      productName: 'Blob Storage',
      unitOfMeasure: '1 GB/Month',
      quantity: 100,
      unitPricePayg: 0.25,
      monthlyPayg: 25,
      monthlyRi1y: 25,
      monthlyRi3y: 25,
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
      overrideUpdatedByName: null,
      rawRetailItems: [],
    },
  ]

  return computeReportData(snapshot, resources, {
    customerName: 'Contoso Manufacturing',
    preparedBy: 'Cloud Advisory Co',
    logoDataUrl: null,
  })
}

describe('executive report exporters', () => {
  it('generates a valid PDF blob with %PDF- magic header', async () => {
    const report = buildFixtureReport()
    const blob = generatePdfReportBlob(report)
    expect(blob.size).toBeGreaterThan(2000)
    const buf = new Uint8Array(await blob.arrayBuffer())
    const header = new TextDecoder().decode(buf.slice(0, 5))
    expect(header).toBe('%PDF-')
  })

  it('generates a valid multi-sheet Excel (.xlsx) workbook with live formulas', async () => {
    const report = buildFixtureReport()
    const buffer = await generateExcelReportBuffer(report)
    const bytes = new Uint8Array(buffer)
    // ZIP/XLSX magic bytes PK
    expect(bytes[0]).toBe(0x50)
    expect(bytes[1]).toBe(0x4b)

    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(buffer)
    const sheetNames = wb.worksheets.map((ws) => ws.name)
    expect(sheetNames).toEqual([
      'Executive Summary',
      'By Resource Group',
      'By Service',
      'Itemized Inventory',
      'Needs Review',
    ])

    const summary = wb.getWorksheet('Executive Summary')!
    const paygFormulaCell = summary.getCell('B11')
    expect(paygFormulaCell.formula).toContain('SUM')
  })

  it('generates a UTF-8 BOM CSV with expected headers and rows', () => {
    const report = buildFixtureReport()
    const csv = generateCsvString(report)
    expect(csv.startsWith('\uFEFFSubscription,')).toBe(true)
    const lines = csv.split('\r\n')
    expect(lines).toHaveLength(4) // 1 header + 3 resource rows
    expect(csv).toContain('vm-api-01')
    expect(csv).toContain('sqldb-core')
  })
})
