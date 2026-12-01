import type { NormalizedAzureResource } from '@/lib/types'
import { listAzureSubscriptions } from '@/server/azure/auth'
import { normalizeArmResource } from '@/server/azure/normalize'

const RESOURCE_GRAPH_QUERY = `
Resources
| project id, name, type, location, resourceGroup, subscriptionId, sku, kind, tags, properties,
  powerState = tostring(properties.extended.instanceView.powerState.code)
`

export async function fetchAzureInventory(
  token: string,
  filterSubscriptionIds?: string[]
): Promise<{
  resources: NormalizedAzureResource[]
  subscriptions: Array<{ subscriptionId: string; displayName: string }>
}> {
  const allSubs = await listAzureSubscriptions(token)
  const targetSubs =
    filterSubscriptionIds && filterSubscriptionIds.length > 0
      ? allSubs.filter((s) => filterSubscriptionIds.includes(s.subscriptionId))
      : allSubs.filter((s) => s.state.toLowerCase() === 'enabled')

  const effectiveSubs = targetSubs.length > 0 ? targetSubs : allSubs
  if (effectiveSubs.length === 0) {
    throw new Error(
      'No accessible Azure subscriptions found for this Service Principal.'
    )
  }

  const subNameMap = new Map<string, string>(
    effectiveSubs.map((s) => [s.subscriptionId, s.displayName])
  )
  const subIds = effectiveSubs.map((s) => s.subscriptionId)

  try {
    const rawItems = await queryResourceGraph(token, subIds)
    return {
      resources: rawItems.map((item) => normalizeArmResource(item, subNameMap)),
      subscriptions: effectiveSubs.map((s) => ({
        subscriptionId: s.subscriptionId,
        displayName: s.displayName,
      })),
    }
  } catch {
    // Fallback to ARM subscription resource listing if Resource Graph is blocked
    const rawItems = await fetchArmResourcesPerSubscription(token, subIds)
    return {
      resources: rawItems.map((item) => normalizeArmResource(item, subNameMap)),
      subscriptions: effectiveSubs.map((s) => ({
        subscriptionId: s.subscriptionId,
        displayName: s.displayName,
      })),
    }
  }
}

async function queryResourceGraph(
  token: string,
  subscriptionIds: string[]
): Promise<Array<Record<string, unknown>>> {
  const results: Array<Record<string, unknown>> = []
  let skipToken: string | undefined

  // Cap at 10 pages (10,000 resources) for safety in a Worker invocation
  for (let page = 0; page < 10; page++) {
    const body: Record<string, unknown> = {
      subscriptions: subscriptionIds,
      query: RESOURCE_GRAPH_QUERY,
      options: {
        resultFormat: 'objectArray',
        $top: 1000,
        ...(skipToken ? { $skipToken: skipToken } : {}),
      },
    }

    const res = await fetch(
      'https://management.azure.com/providers/Microsoft.ResourceGraph/resources?api-version=2022-10-01',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(15000),
      }
    )

    if (!res.ok) {
      const txt = await res.text()
      throw new Error(`Resource Graph query failed (${res.status}): ${txt.slice(0, 200)}`)
    }

    const json = (await res.json()) as {
      data?: Array<Record<string, unknown>>
      $skipToken?: string
    }
    if (Array.isArray(json.data)) {
      results.push(...json.data)
    }
    if (!json.$skipToken) break
    skipToken = json.$skipToken
  }

  return results
}

async function fetchArmResourcesPerSubscription(
  token: string,
  subscriptionIds: string[]
): Promise<Array<Record<string, unknown>>> {
  const results: Array<Record<string, unknown>> = []

  for (const subId of subscriptionIds) {
    let url: string | null =
      `https://management.azure.com/subscriptions/${encodeURIComponent(subId)}/resources?api-version=2021-04-01`

    while (url) {
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(15000),
      })
      if (!res.ok) break
      const json = (await res.json()) as {
        value?: Array<Record<string, unknown>>
        nextLink?: string
      }
      if (Array.isArray(json.value)) {
        for (const item of json.value) {
          results.push({ ...item, subscriptionId: subId })
        }
      }
      url = json.nextLink ?? null
    }
  }

  return results
}
