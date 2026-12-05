import type { RetailPriceItem } from '@/lib/types'
import type { AppDb } from '@/server/db/client'
import { getCachedPrices, setCachedPrices } from '@/server/db/queries'

const RETAIL_PRICES_BASE =
  'https://prices.azure.com/api/retail/prices?api-version=2023-01-01-preview'

export type RetailPriceFetcher = (
  cacheKey: string,
  odataFilter: string
) => Promise<RetailPriceItem[]>

export function trimRetailItem(raw: Record<string, unknown>): RetailPriceItem {
  const savingsRaw = Array.isArray(raw.savingsPlan) ? raw.savingsPlan : undefined
  const savingsPlan = savingsRaw
    ?.map((sp) => {
      const s = sp as Record<string, unknown>
      return {
        retailPrice: Number(s.retailPrice ?? 0),
        unitPrice: Number(s.unitPrice ?? 0),
        term: String(s.term ?? ''),
      }
    })
    .filter((s) => s.term && Number.isFinite(s.retailPrice))

  return {
    currencyCode: String(raw.currencyCode ?? 'USD'),
    retailPrice: Number(raw.retailPrice ?? 0),
    unitPrice: Number(raw.unitPrice ?? 0),
    armRegionName: String(raw.armRegionName ?? ''),
    skuName: String(raw.skuName ?? ''),
    armSkuName: String(raw.armSkuName ?? ''),
    productName: String(raw.productName ?? ''),
    meterName: String(raw.meterName ?? ''),
    serviceName: String(raw.serviceName ?? ''),
    unitOfMeasure: String(raw.unitOfMeasure ?? ''),
    priceType: String(raw.type ?? raw.priceType ?? ''),
    reservationTerm:
      typeof raw.reservationTerm === 'string' ? raw.reservationTerm : undefined,
    tierMinimumUnits:
      typeof raw.tierMinimumUnits === 'number'
        ? raw.tierMinimumUnits
        : undefined,
    ...(savingsPlan && savingsPlan.length > 0 ? { savingsPlan } : {}),
  }
}

async function fetchWithRetry(url: string, attempt = 0): Promise<Response> {
  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(10000),
  })
  if ((res.status === 429 || res.status >= 500) && attempt < 2) {
    const delayMs = 350 * (attempt + 1)
    await new Promise((r) => setTimeout(r, delayMs))
    return fetchWithRetry(url, attempt + 1)
  }
  return res
}

export async function queryRetailPrices(
  db: AppDb,
  currencyCode: string,
  cacheKeySuffix: string,
  odataFilter: string,
  forceRefresh = false
): Promise<RetailPriceItem[]> {
  const fullCacheKey = `${currencyCode.toUpperCase()}:${cacheKeySuffix}`

  if (!forceRefresh) {
    const cached = await getCachedPrices(db, fullCacheKey)
    if (cached !== null) {
      return cached
    }
  }

  const items: RetailPriceItem[] = []
  let nextUrl: string | null =
    `${RETAIL_PRICES_BASE}&currencyCode=${encodeURIComponent(currencyCode.toUpperCase())}` +
    `&$filter=${encodeURIComponent(odataFilter)}`

  for (let page = 0; page < 4 && nextUrl; page++) {
    const res = await fetchWithRetry(nextUrl)
    if (!res.ok) {
      const txt = await res.text()
      throw new Error(
        `Azure Retail Prices API error (${res.status}): ${txt.slice(0, 160)}`
      )
    }

    const json = (await res.json()) as {
      Items?: Array<Record<string, unknown>>
      NextPageLink?: string | null
    }
    if (Array.isArray(json.Items)) {
      for (const raw of json.Items) {
        items.push(trimRetailItem(raw))
      }
    }
    nextUrl = json.NextPageLink ?? null
  }

  await setCachedPrices(db, fullCacheKey, currencyCode.toUpperCase(), items)
  return items
}

export function createD1RetailFetcher(
  db: AppDb,
  currencyCode: string,
  forceRefresh = false
): RetailPriceFetcher {
  const inMemory = new Map<string, Promise<RetailPriceItem[]>>()
  return (cacheKey: string, odataFilter: string) => {
    const existing = inMemory.get(cacheKey)
    if (existing) return existing
    const promise = queryRetailPrices(
      db,
      currencyCode,
      cacheKey,
      odataFilter,
      forceRefresh
    )
    inMemory.set(cacheKey, promise)
    return promise
  }
}
