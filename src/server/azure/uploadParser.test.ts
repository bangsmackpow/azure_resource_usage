import { describe, expect, it } from 'vitest'
import {
  getSampleAzureEstate,
  parseCsvRows,
  parseUploadedInventory,
} from '@/server/azure/uploadParser'

describe('uploadParser', () => {
  it('parses Resource Graph JSON { data: [...] } exports', () => {
    const payload = JSON.stringify({
      data: [
        {
          id: '/subscriptions/sub-1/resourceGroups/rg-app/providers/Microsoft.Compute/virtualMachines/vm-01',
          name: 'vm-01',
          type: 'Microsoft.Compute/virtualMachines',
          location: 'East US',
          resourceGroup: 'rg-app',
          subscriptionId: 'sub-1',
          powerState: 'PowerState/running',
          properties: {
            hardwareProfile: { vmSize: 'Standard_D4s_v5' },
            storageProfile: { osDisk: { osType: 'Linux' } },
          },
        },
      ],
    })

    const res = parseUploadedInventory(payload, 'graph.json')
    expect(res.format).toBe('json')
    expect(res.resources).toHaveLength(1)
    expect(res.resources[0]?.location).toBe('eastus')
    expect(res.resources[0]?.serviceCategory).toBe('Compute')
    expect(res.resources[0]?.properties.vmSize).toBe('Standard_D4s_v5')
  })

  it('parses az resource list plain array JSON', () => {
    const payload = JSON.stringify([
      {
        id: '/subscriptions/sub-2/resourceGroups/rg-net/providers/Microsoft.Network/publicIPAddresses/pip-1',
        name: 'pip-1',
        type: 'Microsoft.Network/publicIPAddresses',
        location: 'West Europe',
        sku: { name: 'Standard' },
      },
    ])

    const res = parseUploadedInventory(payload, 'az-list.json')
    expect(res.format).toBe('json')
    expect(res.resources[0]?.subscriptionId).toBe('sub-2')
    expect(res.resources[0]?.resourceGroup).toBe('rg-net')
    expect(res.resources[0]?.location).toBe('westeurope')
    expect(res.resources[0]?.skuName).toBe('Standard')
  })

  it('parses RFC-4180 CSV with quoted commas and escaped quotes', () => {
    const csv = [
      'name,type,location,resourceGroup,subscriptionId,skuName,diskSizeGB,tags',
      '"disk-""erp""-01",Microsoft.Compute/disks,East US 2,rg-data,sub-1,Premium_LRS,512,"{""Env"":""Prod,EU""}"',
    ].join('\r\n')

    const rows = parseCsvRows(csv)
    expect(rows).toHaveLength(2)
    expect(rows[1]?.[0]).toBe('disk-"erp"-01')

    const parsed = parseUploadedInventory(csv, 'export.csv')
    expect(parsed.format).toBe('csv')
    expect(parsed.resources).toHaveLength(1)
    expect(parsed.resources[0]?.name).toBe('disk-"erp"-01')
    expect(parsed.resources[0]?.location).toBe('eastus2')
    expect(parsed.resources[0]?.properties.diskSizeGB).toBe(512)
    expect(parsed.resources[0]?.tags.Env).toBe('Prod,EU')
  })

  it('provides a realistic multi-subscription sample estate', () => {
    const sample = getSampleAzureEstate()
    expect(sample.length).toBeGreaterThanOrEqual(25)
    const subs = new Set(sample.map((r) => r.subscriptionId))
    expect(subs.size).toBe(2)
  })
})
