import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { z } from 'zod'
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Cloud,
  Database,
  Loader2,
  Lock,
  RefreshCw,
  Share2,
  Sparkles,
  TrendingDown,
  UploadCloud,
  Users,
} from 'lucide-react'
import {
  computeReportData,
  resolveReportBranding,
} from '@/lib/export/aggregations'
import {
  formatCurrency,
  formatPercent,
  type BrandingPreset,
  type GroupBreakdown,
} from '@/lib/types'
import {
  createSnapshotFromSampleFn,
  getSnapshotDetailFn,
  listSnapshotsFn,
  priceSnapshotBatchFn,
  resetSnapshotPricingFn,
  shareSnapshotFn,
} from '@/server/fns/snapshots'
import { ExportToolbar } from '@/components/ExportToolbar'
import { StatusBadge } from '@/components/StatusBadge'

const searchSchema = z.object({
  snapshotId: z.string().optional(),
})

export const Route = createFileRoute('/')({
  validateSearch: searchSchema,
  component: DashboardPage,
})

function HorizontalBars({
  title,
  items,
  currencyCode,
}: {
  title: string
  items: GroupBreakdown[]
  currencyCode: string
}) {
  const billable = items.filter((i) => i.monthlyPayg > 0).slice(0, 7)
  const maxVal = Math.max(...billable.map((i) => i.monthlyPayg), 1)

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
        <span className="text-xs text-slate-400">Monthly PAYG</span>
      </div>

      {billable.length === 0 ? (
        <p className="mt-6 text-sm text-slate-400">No billable items yet.</p>
      ) : (
        <div className="mt-4 space-y-3">
          {billable.map((item) => {
            const pct = Math.max(3, (item.monthlyPayg / maxVal) * 100)
            return (
              <div key={item.key} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="truncate font-medium text-slate-700">
                    {item.label}{' '}
                    <span className="text-slate-400">
                      ({item.resourceCount})
                    </span>
                  </span>
                  <span className="ml-2 shrink-0 font-semibold text-slate-900 tabular-nums">
                    {formatCurrency(item.monthlyPayg, currencyCode)}
                    <span className="ml-1.5 font-normal text-slate-400">
                      ({formatPercent(item.percentOfPayg)})
                    </span>
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-sky-600 transition-all"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

function DashboardPage() {
  const { snapshotId } = Route.useSearch()
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  const snapshotsQuery = useQuery({
    queryKey: ['snapshots'],
    queryFn: () => listSnapshotsFn(),
  })

  const [scopeFilter, setScopeFilter] = useState<string>('all')
  const [brandingPreset, setBrandingPreset] = useState<BrandingPreset>('generic')

  const allSnapshots = snapshotsQuery.data?.snapshots ?? []
  const teams = snapshotsQuery.data?.teams ?? []
  const snapshots = useMemo(() => {
    if (scopeFilter === 'all') return allSnapshots
    if (scopeFilter === 'private') {
      return allSnapshots.filter((s) => !s.teamId)
    }
    return allSnapshots.filter((s) => s.teamId === scopeFilter)
  }, [allSnapshots, scopeFilter])

  const activeSnapshotId =
    (snapshotId && allSnapshots.some((s) => s.id === snapshotId)
      ? snapshotId
      : undefined) ||
    snapshots[0]?.id ||
    allSnapshots[0]?.id

  const shareMutation = useMutation({
    mutationFn: (payload: { snapshotId: string; teamId: string | null }) =>
      shareSnapshotFn({ data: payload }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['snapshots'] })
      if (activeSnapshotId) {
        await queryClient.invalidateQueries({
          queryKey: ['snapshot-detail', activeSnapshotId],
        })
      }
    },
  })

  const detailQuery = useQuery({
    queryKey: ['snapshot-detail', activeSnapshotId],
    queryFn: () =>
      getSnapshotDetailFn({ data: { snapshotId: activeSnapshotId! } }),
    enabled: Boolean(activeSnapshotId),
  })

  const sampleMutation = useMutation({
    mutationFn: async () => {
      const created = await createSnapshotFromSampleFn({ data: {} })
      let remaining = created.snapshot.resourceCount
      while (remaining > 0) {
        const res = await priceSnapshotBatchFn({
          data: { snapshotId: created.snapshot.id, limit: 12 },
        })
        remaining = res.remaining
        if (res.processed === 0) break
      }
      return created.snapshot.id
    },
    onSuccess: async (newId) => {
      await queryClient.invalidateQueries({ queryKey: ['snapshots'] })
      await navigate({ to: '/', search: { snapshotId: newId } })
    },
  })

  const [repricing, setRepricing] = useState(false)
  const [repriceProgress, setRepriceProgress] = useState('')

  const handleRepriceSnapshot = async () => {
    if (!activeSnapshotId || repricing) return
    setRepricing(true)
    setRepriceProgress('Resetting...')
    try {
      await resetSnapshotPricingFn({
        data: { snapshotId: activeSnapshotId, preserveOverrides: true },
      })
      let remaining = 1
      while (remaining > 0) {
        const res = await priceSnapshotBatchFn({
          data: { snapshotId: activeSnapshotId, limit: 12, forceRefresh: true },
        })
        remaining = res.remaining
        setRepriceProgress(`${res.total - remaining}/${res.total}`)
        if (res.processed === 0) break
      }
      await queryClient.invalidateQueries({ queryKey: ['snapshots'] })
      await queryClient.invalidateQueries({
        queryKey: ['snapshot-detail', activeSnapshotId],
      })
    } finally {
      setRepricing(false)
      setRepriceProgress('')
    }
  }

  const reportData = useMemo(() => {
    if (!detailQuery.data) return null
    const { snapshot, resources, settings, teamBranding } = detailQuery.data
    const branding = resolveReportBranding({
      preset: brandingPreset,
      snapshotName: snapshot.name,
      settings,
      teamBranding,
    })
    return computeReportData(snapshot, resources, branding)
  }, [detailQuery.data, brandingPreset])

  if (snapshotsQuery.isLoading) {
    return (
      <div className="flex h-64 items-center justify-center text-slate-500">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" />
        Loading workspace...
      </div>
    )
  }

  if (allSnapshots.length === 0) {
    return (
      <div className="mx-auto max-w-4xl py-8">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
              <Cloud className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-900">
                PocketCloud Assessment Workspace
              </h1>
              <p className="text-sm text-slate-500">
                Capture your cloud estate, apply live public retail pricing,
                collaborate with a team if you choose, and export generic or
                branded PDF &amp; Excel reports.
              </p>
            </div>
          </div>

          <div className="mt-8 grid gap-4 md:grid-cols-3">
            <Link
              to="/import"
              search={{ tab: 'live' }}
              className="group rounded-xl border border-slate-200 p-5 transition hover:border-sky-500 hover:bg-sky-50/40"
            >
              <Cloud className="h-6 w-6 text-sky-600" />
              <h3 className="mt-3 font-semibold text-slate-900">
                Sync Live from Azure
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Connect with a read-only Service Principal to query Azure
                Resource Graph &amp; Monitor metrics.
              </p>
              <div className="mt-4 inline-flex items-center text-xs font-semibold text-sky-600">
                Configure &amp; Sync <ArrowRight className="ml-1 h-3.5 w-3.5" />
              </div>
            </Link>

            <Link
              to="/import"
              search={{ tab: 'upload' }}
              className="group rounded-xl border border-slate-200 p-5 transition hover:border-sky-500 hover:bg-sky-50/40"
            >
              <UploadCloud className="h-6 w-6 text-sky-600" />
              <h3 className="mt-3 font-semibold text-slate-900">
                Upload JSON / CSV Export
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Drop an Azure Resource Graph or <code>az resource list</code>{' '}
                export if you don&apos;t have direct SPN access yet.
              </p>
              <div className="mt-4 inline-flex items-center text-xs font-semibold text-sky-600">
                Upload Export <ArrowRight className="ml-1 h-3.5 w-3.5" />
              </div>
            </Link>

            <button
              type="button"
              onClick={() => sampleMutation.mutate()}
              disabled={sampleMutation.isPending}
              className="group rounded-xl border border-slate-200 bg-slate-50 p-5 text-left transition hover:border-emerald-500 hover:bg-emerald-50/40 disabled:opacity-60"
            >
              {sampleMutation.isPending ? (
                <Loader2 className="h-6 w-6 animate-spin text-emerald-600" />
              ) : (
                <Sparkles className="h-6 w-6 text-emerald-600" />
              )}
              <h3 className="mt-3 font-semibold text-slate-900">
                Load Sample Estate
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Load a realistic 31-resource customer deployment and price it
                live against <code>prices.azure.com</code>.
              </p>
              <div className="mt-4 inline-flex items-center text-xs font-semibold text-emerald-700">
                {sampleMutation.isPending
                  ? 'Pricing live estate...'
                  : 'Try Sample Estate'}
                <ArrowRight className="ml-1 h-3.5 w-3.5" />
              </div>
            </button>
          </div>
          {sampleMutation.isError ? (
            <p className="mt-4 text-xs text-rose-600">
              {sampleMutation.error instanceof Error
                ? sampleMutation.error.message
                : 'Failed to load sample'}
            </p>
          ) : null}
        </div>
      </div>
    )
  }

  const snap = detailQuery.data?.snapshot
  const personalSettings = detailQuery.data?.settings
  const teamBranding = detailQuery.data?.teamBranding
  const hasPersonalBranding = Boolean(
    personalSettings?.customerName?.trim() ||
      personalSettings?.preparedBy?.trim() ||
      personalSettings?.logoDataUrl
  )
  const currency = snap?.currencyCode || 'USD'
  const needsAttentionCount =
    (reportData?.coverage.unmapped ?? 0) +
    (reportData?.coverage.assumptionEstimated ?? 0)

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Header & Export Bar */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Executive Cost Dashboard
            </h1>
            {snap ? (
              <>
                <span className="rounded-full bg-slate-200/80 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                  {snap.currencyCode} • {snap.hoursPerMonth} hrs/mo
                </span>
                {snap.teamId ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-medium text-sky-700">
                    <Users className="h-3 w-3" />
                    Shared: {snap.teamName}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                    <Lock className="h-3 w-3" />
                    Private
                  </span>
                )}
              </>
            ) : null}
          </div>
          <p className="mt-1 text-sm text-slate-500">
            {snap && !snap.isOwner
              ? `Shared by ${snap.ownerName} • `
              : ''}
            Public Retail List Price baseline &amp; commitment modeling
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {teams.length > 0 ? (
            <select
              value={scopeFilter}
              onChange={(e) => setScopeFilter(e.target.value)}
              aria-label="Workspace filter"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 shadow-xs focus:border-sky-500 focus:outline-none"
            >
              <option value="all">All Accessible</option>
              <option value="private">My Private</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  Team: {t.name}
                </option>
              ))}
            </select>
          ) : null}

          <select
            value={activeSnapshotId || ''}
            onChange={(e) =>
              navigate({ to: '/', search: { snapshotId: e.target.value } })
            }
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 shadow-xs focus:border-sky-500 focus:outline-none"
          >
            {(snapshots.length > 0 ? snapshots : allSnapshots).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.resourceCount} resources)
              </option>
            ))}
          </select>

          {snap?.isOwner && teams.length > 0 ? (
            <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 shadow-xs">
              <Share2 className="h-3.5 w-3.5 text-slate-400" />
              <select
                value={snap.teamId ?? ''}
                disabled={shareMutation.isPending}
                onChange={(e) =>
                  shareMutation.mutate({
                    snapshotId: snap.id,
                    teamId: e.target.value || null,
                  })
                }
                aria-label="Share snapshot with team"
                className="bg-transparent text-xs font-medium text-slate-700 focus:outline-none"
              >
                <option value="">Private</option>
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    Share: {t.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          <button
            type="button"
            onClick={handleRepriceSnapshot}
            disabled={repricing || !activeSnapshotId}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-xs transition hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${repricing ? 'animate-spin text-sky-600' : ''}`} />
            {repricing ? `Re-pricing ${repriceProgress}` : 'Re-price'}
          </button>

          <Link
            to="/import"
            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-600 bg-sky-50 px-3 py-2 text-sm font-medium text-sky-700 transition hover:bg-sky-100"
          >
            <UploadCloud className="h-4 w-4" />
            New Capture
          </Link>

          <ExportToolbar
            reportData={reportData}
            disabled={detailQuery.isLoading}
            brandingPreset={brandingPreset}
            onBrandingPresetChange={setBrandingPreset}
            hasPersonalBranding={hasPersonalBranding}
            teamBrandingLabel={teamBranding?.teamName ?? null}
          />
        </div>
      </div>

      {detailQuery.isLoading || !reportData || !snap ? (
        <div className="flex h-64 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500">
          <Loader2 className="mr-2 h-5 w-5 animate-spin" />
          Loading snapshot metrics...
        </div>
      ) : (
        <>
          {/* Needs Review Banner */}
          {needsAttentionCount > 0 ? (
            <div className="flex flex-col justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-5 py-3.5 sm:flex-row sm:items-center">
              <div className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                <div className="text-sm text-amber-900">
                  <span className="font-semibold">
                    {needsAttentionCount} resource(s)
                  </span>{' '}
                  use consumption assumptions or require manual meter review (
                  {reportData.coverage.assumptionEstimated} assumed,{' '}
                  {reportData.coverage.unmapped} unmapped). You can refine
                  usage or override monthly prices before exporting.
                </div>
              </div>
              <Link
                to="/inventory"
                search={{ snapshotId: snap.id, status: 'needs_review' }}
                className="shrink-0 rounded-lg bg-amber-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-amber-700"
              >
                Review Items
              </Link>
            </div>
          ) : null}

          {/* KPI Cards */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Monthly PAYG List Price
              </div>
              <div className="mt-2 text-3xl font-bold text-slate-900 tabular-nums">
                {formatCurrency(reportData.totals.monthlyPayg, currency)}
              </div>
              <div className="mt-2 text-xs text-slate-500 tabular-nums">
                Annualized:{' '}
                <span className="font-semibold text-slate-700">
                  {formatCurrency(reportData.totals.annualPayg, currency)}
                </span>{' '}
                / year
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  1-Yr Commitment Est.
                </span>
                <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">
                  <TrendingDown className="h-3 w-3" />
                  {formatPercent(reportData.totals.savingsRi1yPercent)}
                </span>
              </div>
              <div className="mt-2 text-3xl font-bold text-slate-900 tabular-nums">
                {formatCurrency(reportData.totals.monthlyRi1y, currency)}
              </div>
              <div className="mt-2 text-xs text-emerald-700 tabular-nums">
                Saves{' '}
                <span className="font-semibold">
                  {formatCurrency(reportData.totals.savingsRi1yAnnual, currency)}
                </span>
                /yr vs PAYG
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  3-Yr Commitment Est.
                </span>
                <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">
                  <TrendingDown className="h-3 w-3" />
                  {formatPercent(reportData.totals.savingsRi3yPercent)}
                </span>
              </div>
              <div className="mt-2 text-3xl font-bold text-slate-900 tabular-nums">
                {formatCurrency(reportData.totals.monthlyRi3y, currency)}
              </div>
              <div className="mt-2 text-xs text-emerald-700 tabular-nums">
                Saves{' '}
                <span className="font-semibold">
                  {formatCurrency(reportData.totals.savingsRi3yAnnual, currency)}
                </span>
                /yr vs PAYG
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Estate Pricing Coverage
                </span>
                <Database className="h-4 w-4 text-slate-400" />
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-3xl font-bold text-slate-900 tabular-nums">
                  {snap.resourceCount}
                </span>
                <span className="text-xs text-slate-500">
                  resources across {snap.subscriptionCount} sub(s)
                </span>
              </div>
              <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-600">
                <span className="inline-flex items-center gap-1">
                  <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                  {reportData.coverage.exact} exact
                </span>
                <span>• {reportData.coverage.monitorEstimated} monitor</span>
                <span>• {reportData.coverage.assumptionEstimated} assumed</span>
                <span>• {reportData.coverage.free} free</span>
              </div>
            </div>
          </div>

          {/* Breakdown Charts */}
          <div className="grid gap-5 lg:grid-cols-3">
            <HorizontalBars
              title="Spend by Service Category"
              items={reportData.byServiceCategory}
              currencyCode={currency}
            />
            <HorizontalBars
              title="Spend by Resource Group"
              items={reportData.byResourceGroup}
              currencyCode={currency}
            />
            <HorizontalBars
              title="Spend by Azure Region"
              items={reportData.byRegion}
              currencyCode={currency}
            />
          </div>

          {/* Top 10 Cost Drivers */}
          <div className="rounded-xl border border-slate-200 bg-white shadow-xs">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Top 10 Monthly Cost Drivers
                </h3>
                <p className="text-xs text-slate-500">
                  Highest-spend resources ranked by Pay-As-You-Go list price
                </p>
              </div>
              <Link
                to="/inventory"
                search={{ snapshotId: snap.id }}
                className="inline-flex items-center gap-1 text-xs font-semibold text-sky-600 hover:text-sky-700"
              >
                View Full Inventory ({snap.resourceCount})
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Resource</th>
                    <th className="px-4 py-3">Resource Group</th>
                    <th className="px-4 py-3">Service</th>
                    <th className="px-4 py-3">SKU</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">PAYG / Mo</th>
                    <th className="px-4 py-3 text-right">1-Yr / Mo</th>
                    <th className="px-5 py-3 text-right">3-Yr / Mo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {reportData.topCostDrivers.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 font-medium text-slate-900">
                        <Link
                          to="/inventory"
                          search={{ snapshotId: snap.id, q: r.name }}
                          className="hover:text-sky-600 hover:underline"
                        >
                          {r.name}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        {r.resourceGroup}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        {r.serviceCategory}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-600">
                        {r.skuName || r.skuTier || '—'}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={r.pricingStatus} />
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-slate-900 tabular-nums">
                        {formatCurrency(r.monthlyPayg, currency)}
                      </td>
                      <td className="px-4 py-3 text-right text-emerald-700 tabular-nums">
                        {formatCurrency(r.monthlyRi1y, currency)}
                      </td>
                      <td className="px-5 py-3 text-right text-emerald-700 tabular-nums">
                        {formatCurrency(r.monthlyRi3y, currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
