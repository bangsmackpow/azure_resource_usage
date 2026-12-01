import type { SnapshotResource } from '@/lib/types'

export interface MonitorMetricResult {
  name: string
  value: number
  unit: string
}

export function isMonitorEnrichable(resourceType: string): boolean {
  const t = resourceType.toLowerCase()
  return (
    t === 'microsoft.storage/storageaccounts' ||
    t === 'microsoft.network/natgateways' ||
    t === 'microsoft.network/azurefirewalls' ||
    t === 'microsoft.operationalinsights/workspaces'
  )
}

export async function fetchResourceMonitorMetric(
  token: string,
  resource: Pick<SnapshotResource, 'armId' | 'resourceType'>
): Promise<MonitorMetricResult | null> {
  const t = resource.resourceType.toLowerCase()
  if (!resource.armId.startsWith('/subscriptions/')) return null

  const end = new Date()
  const start = new Date(end.getTime() - 30 * 24 * 60 * 60 * 1000)
  const timespan = `${start.toISOString()}/${end.toISOString()}`

  if (t === 'microsoft.storage/storageaccounts') {
    const avgBytes = await queryMetric(
      token,
      resource.armId,
      'UsedCapacity',
      'Average',
      timespan
    )
    if (avgBytes !== null) {
      const gib = Number((avgBytes / 1073741824).toFixed(2))
      return { name: 'UsedCapacity', value: gib, unit: 'GiB' }
    }
    return null
  }

  if (t === 'microsoft.network/natgateways') {
    const totalBytes = await queryMetric(
      token,
      resource.armId,
      'ByteCount',
      'Total',
      timespan
    )
    if (totalBytes !== null) {
      const gb = Number((totalBytes / 1e9).toFixed(2))
      return { name: 'ByteCount', value: gb, unit: 'GB' }
    }
    return null
  }

  if (t === 'microsoft.network/azurefirewalls') {
    const avgThroughput = await queryMetric(
      token,
      resource.armId,
      'Throughput',
      'Average',
      timespan
    )
    if (avgThroughput !== null) {
      // Throughput is bits/sec -> approximate 30d GB processed
      const gb = Number(
        (((avgThroughput / 8) * 30 * 24 * 3600) / 1e9).toFixed(2)
      )
      return { name: 'ThroughputEstData', value: gb, unit: 'GB' }
    }
    return null
  }

  return null
}

async function queryMetric(
  token: string,
  armId: string,
  metricName: string,
  aggregation: 'Average' | 'Total',
  timespan: string
): Promise<number | null> {
  const url =
    `https://management.azure.com${armId}/providers/Microsoft.Insights/metrics` +
    `?api-version=2023-10-01&timespan=${encodeURIComponent(timespan)}` +
    `&interval=P1D&metricnames=${encodeURIComponent(metricName)}&aggregation=${aggregation}`

  try {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(6000),
    })
    if (!res.ok) return null

    const json = (await res.json()) as {
      value?: Array<{
        timeseries?: Array<{
          data?: Array<{ average?: number; total?: number }>
        }>
      }>
    }

    const points = json.value?.[0]?.timeseries?.[0]?.data ?? []
    const values: number[] = []
    for (const pt of points) {
      const v = aggregation === 'Average' ? pt.average : pt.total
      if (typeof v === 'number' && Number.isFinite(v)) {
        values.push(v)
      }
    }
    if (values.length === 0) return null

    if (aggregation === 'Total') {
      return values.reduce((acc, n) => acc + n, 0)
    }
    return values.reduce((acc, n) => acc + n, 0) / values.length
  } catch {
    return null
  }
}
