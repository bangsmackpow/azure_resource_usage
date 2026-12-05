import {
  buildGenericBranding,
  type AppSettings,
  type BrandingPreset,
  type GroupBreakdown,
  type PricingCoverageStats,
  type ReportBranding,
  type ReportData,
  type SnapshotResource,
  type SnapshotSummary,
  type TeamBranding,
} from '@/lib/types'

function round2(n: number): number {
  return Number((Number.isFinite(n) ? n : 0).toFixed(2))
}

function buildBreakdown(
  resources: SnapshotResource[],
  totalMonthlyPayg: number,
  keySelector: (r: SnapshotResource) => { key: string; label: string }
): GroupBreakdown[] {
  const map = new Map<
    string,
    {
      key: string
      label: string
      resourceCount: number
      monthlyPayg: number
      monthlyRi1y: number
      monthlyRi3y: number
    }
  >()

  for (const r of resources) {
    const { key, label } = keySelector(r)
    const entry = map.get(key) ?? {
      key,
      label,
      resourceCount: 0,
      monthlyPayg: 0,
      monthlyRi1y: 0,
      monthlyRi3y: 0,
    }
    entry.resourceCount += 1
    entry.monthlyPayg += r.monthlyPayg
    entry.monthlyRi1y += r.monthlyRi1y
    entry.monthlyRi3y += r.monthlyRi3y
    map.set(key, entry)
  }

  return Array.from(map.values())
    .map((e) => ({
      key: e.key,
      label: e.label,
      resourceCount: e.resourceCount,
      monthlyPayg: round2(e.monthlyPayg),
      monthlyRi1y: round2(e.monthlyRi1y),
      monthlyRi3y: round2(e.monthlyRi3y),
      annualPayg: round2(e.monthlyPayg * 12),
      percentOfPayg:
        totalMonthlyPayg > 0
          ? Number(((e.monthlyPayg / totalMonthlyPayg) * 100).toFixed(1))
          : 0,
    }))
    .sort((a, b) => b.monthlyPayg - a.monthlyPayg)
}

export function resolveReportBranding(opts: {
  preset: BrandingPreset
  snapshotName?: string
  settings?: Pick<AppSettings, 'customerName' | 'preparedBy' | 'logoDataUrl'> | null
  teamBranding?: TeamBranding | null
}): ReportBranding {
  const generic = buildGenericBranding(opts.snapshotName)
  if (opts.preset === 'team' && opts.teamBranding) {
    return {
      customerName:
        opts.teamBranding.customerName?.trim() ||
        opts.teamBranding.teamName ||
        generic.customerName,
      preparedBy:
        opts.teamBranding.preparedBy?.trim() ||
        `${opts.teamBranding.teamName} · PocketCloud`,
      logoDataUrl: opts.teamBranding.logoDataUrl ?? null,
    }
  }
  if (opts.preset === 'personal' && opts.settings) {
    return {
      customerName:
        opts.settings.customerName?.trim() || generic.customerName,
      preparedBy: opts.settings.preparedBy?.trim() || generic.preparedBy,
      logoDataUrl: opts.settings.logoDataUrl ?? null,
    }
  }
  return generic
}

export function computeReportData(
  snapshot: SnapshotSummary,
  resources: SnapshotResource[],
  branding: ReportBranding
): ReportData {
  let monthlyPayg = 0
  let monthlyRi1y = 0
  let monthlyRi3y = 0

  const coverage: PricingCoverageStats = {
    exact: 0,
    monitorEstimated: 0,
    assumptionEstimated: 0,
    manualOverride: 0,
    free: 0,
    unmapped: 0,
    pending: 0,
  }

  for (const r of resources) {
    monthlyPayg += r.monthlyPayg
    monthlyRi1y += r.monthlyRi1y
    monthlyRi3y += r.monthlyRi3y

    switch (r.pricingStatus) {
      case 'exact':
        coverage.exact += 1
        break
      case 'monitor_estimated':
        coverage.monitorEstimated += 1
        break
      case 'assumption_estimated':
        coverage.assumptionEstimated += 1
        break
      case 'manual_override':
        coverage.manualOverride += 1
        break
      case 'free':
        coverage.free += 1
        break
      case 'unmapped':
        coverage.unmapped += 1
        break
      case 'pending':
        coverage.pending += 1
        break
    }
  }

  monthlyPayg = round2(monthlyPayg)
  monthlyRi1y = round2(monthlyRi1y)
  monthlyRi3y = round2(monthlyRi3y)

  const annualPayg = round2(monthlyPayg * 12)
  const annualRi1y = round2(monthlyRi1y * 12)
  const annualRi3y = round2(monthlyRi3y * 12)

  const savingsRi1yMonthly = round2(Math.max(0, monthlyPayg - monthlyRi1y))
  const savingsRi1yAnnual = round2(savingsRi1yMonthly * 12)
  const savingsRi1yPercent =
    monthlyPayg > 0 ? Number(((savingsRi1yMonthly / monthlyPayg) * 100).toFixed(1)) : 0

  const savingsRi3yMonthly = round2(Math.max(0, monthlyPayg - monthlyRi3y))
  const savingsRi3yAnnual = round2(savingsRi3yMonthly * 12)
  const savingsRi3yPercent =
    monthlyPayg > 0 ? Number(((savingsRi3yMonthly / monthlyPayg) * 100).toFixed(1)) : 0

  const byServiceCategory = buildBreakdown(resources, monthlyPayg, (r) => ({
    key: r.serviceCategory,
    label: r.serviceCategory,
  }))

  const byResourceGroup = buildBreakdown(resources, monthlyPayg, (r) => ({
    key: r.resourceGroup.toLowerCase(),
    label: r.resourceGroup,
  }))

  const bySubscription = buildBreakdown(resources, monthlyPayg, (r) => ({
    key: r.subscriptionId,
    label: r.subscriptionName || r.subscriptionId,
  }))

  const byRegion = buildBreakdown(resources, monthlyPayg, (r) => ({
    key: r.location,
    label: r.location,
  }))

  const sortedByCost = [...resources].sort(
    (a, b) => b.monthlyPayg - a.monthlyPayg
  )

  const topCostDrivers = sortedByCost.filter((r) => r.monthlyPayg > 0).slice(0, 10)

  const needsReviewResources = sortedByCost.filter(
    (r) =>
      r.pricingStatus === 'unmapped' ||
      r.pricingStatus === 'assumption_estimated' ||
      r.pricingStatus === 'manual_override' ||
      r.pricingStatus === 'monitor_estimated'
  )

  return {
    snapshot,
    branding: {
      customerName: branding.customerName,
      preparedBy: branding.preparedBy,
      logoDataUrl: branding.logoDataUrl,
    },
    generatedAt: new Date().toISOString(),
    totals: {
      monthlyPayg,
      annualPayg,
      monthlyRi1y,
      annualRi1y,
      savingsRi1yMonthly,
      savingsRi1yAnnual,
      savingsRi1yPercent,
      monthlyRi3y,
      annualRi3y,
      savingsRi3yMonthly,
      savingsRi3yAnnual,
      savingsRi3yPercent,
    },
    coverage,
    byServiceCategory,
    byResourceGroup,
    bySubscription,
    byRegion,
    topCostDrivers,
    needsReviewResources,
    resources: sortedByCost,
  }
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function sanitizeFilename(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'pocketcloud-report'
}
