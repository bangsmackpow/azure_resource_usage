import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type SortingState,
} from '@tanstack/react-table'
import { z } from 'zod'
import {
  ArrowUpDown,
  Loader2,
  Search,
  SlidersHorizontal,
} from 'lucide-react'
import {
  computeReportData,
  resolveReportBranding,
} from '@/lib/export/aggregations'
import {
  formatCurrency,
  type BrandingPreset,
  type SnapshotResource,
} from '@/lib/types'
import {
  getSnapshotDetailFn,
  listSnapshotsFn,
  overrideResourceFn,
} from '@/server/fns/snapshots'
import { ExportToolbar } from '@/components/ExportToolbar'
import { ResourceInspectDrawer } from '@/components/ResourceInspectDrawer'
import { StatusBadge } from '@/components/StatusBadge'

const searchSchema = z.object({
  snapshotId: z.string().optional(),
  status: z.string().optional(),
  q: z.string().optional(),
})

export const Route = createFileRoute('/inventory')({
  validateSearch: searchSchema,
  component: InventoryPage,
})

const columnHelper = createColumnHelper<SnapshotResource>()

function InventoryPage() {
  const search = Route.useSearch()
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  const [sorting, setSorting] = useState<SortingState>([
    { id: 'monthlyPayg', desc: true },
  ])
  const [textQuery, setTextQuery] = useState(search.q ?? '')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [rgFilter, setRgFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState(search.status ?? 'all')
  const [brandingPreset, setBrandingPreset] = useState<BrandingPreset>('generic')
  const [selectedResource, setSelectedResource] =
    useState<SnapshotResource | null>(null)

  const snapshotsQuery = useQuery({
    queryKey: ['snapshots'],
    queryFn: () => listSnapshotsFn(),
  })
  const snapshots = snapshotsQuery.data?.snapshots ?? []
  const activeSnapshotId = search.snapshotId || snapshots[0]?.id

  const detailQuery = useQuery({
    queryKey: ['snapshot-detail', activeSnapshotId],
    queryFn: () =>
      getSnapshotDetailFn({ data: { snapshotId: activeSnapshotId! } }),
    enabled: Boolean(activeSnapshotId),
  })

  const overrideMutation = useMutation({
    mutationFn: (payload: {
      resourceId: string
      overrideMonthlyPayg?: number | null
      overrideQuantity?: number | null
      overrideNotes?: string | null
      clearOverride?: boolean
    }) => overrideResourceFn({ data: payload }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ['snapshot-detail', activeSnapshotId],
      })
      await queryClient.invalidateQueries({ queryKey: ['snapshots'] })
    },
  })

  const allResources = detailQuery.data?.resources ?? []
  const currency = detailQuery.data?.snapshot.currencyCode || 'USD'

  const categories = useMemo(
    () =>
      Array.from(new Set(allResources.map((r) => r.serviceCategory))).sort(),
    [allResources]
  )
  const resourceGroups = useMemo(
    () => Array.from(new Set(allResources.map((r) => r.resourceGroup))).sort(),
    [allResources]
  )

  const filteredResources = useMemo(() => {
    const q = textQuery.trim().toLowerCase()
    return allResources.filter((r) => {
      if (categoryFilter !== 'all' && r.serviceCategory !== categoryFilter) {
        return false
      }
      if (rgFilter !== 'all' && r.resourceGroup !== rgFilter) {
        return false
      }
      if (statusFilter === 'needs_review') {
        if (
          r.pricingStatus !== 'unmapped' &&
          r.pricingStatus !== 'assumption_estimated'
        ) {
          return false
        }
      } else if (statusFilter !== 'all' && r.pricingStatus !== statusFilter) {
        return false
      }
      if (q) {
        const hay = `${r.name} ${r.resourceType} ${r.resourceGroup} ${r.skuName ?? ''} ${r.location} ${r.meterName ?? ''}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [allResources, categoryFilter, rgFilter, statusFilter, textQuery])

  const filteredTotals = useMemo(() => {
    return filteredResources.reduce(
      (acc, r) => {
        acc.payg += r.monthlyPayg
        acc.ri1y += r.monthlyRi1y
        acc.ri3y += r.monthlyRi3y
        return acc
      },
      { payg: 0, ri1y: 0, ri3y: 0 }
    )
  }, [filteredResources])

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

  const personalSettings = detailQuery.data?.settings
  const hasPersonalBranding = Boolean(
    personalSettings?.customerName?.trim() ||
      personalSettings?.preparedBy?.trim() ||
      personalSettings?.logoDataUrl
  )
  const teamBrandingLabel = detailQuery.data?.teamBranding?.teamName ?? null

  const columns = useMemo(
    () => [
      columnHelper.accessor('name', {
        header: 'Resource Name',
        cell: (info) => (
          <div className="max-w-[240px]">
            <div className="truncate font-medium text-slate-900">
              {info.getValue()}
            </div>
            <div className="truncate text-[11px] text-slate-400">
              {info.row.original.resourceType}
            </div>
          </div>
        ),
      }),
      columnHelper.accessor('resourceGroup', {
        header: 'Resource Group',
        cell: (info) => (
          <span className="text-xs text-slate-700">{info.getValue()}</span>
        ),
      }),
      columnHelper.accessor('serviceCategory', {
        header: 'Category',
        cell: (info) => (
          <span className="text-xs text-slate-600">{info.getValue()}</span>
        ),
      }),
      columnHelper.accessor((r) => r.skuName || r.skuTier || '—', {
        id: 'sku',
        header: 'SKU',
        cell: (info) => (
          <span className="font-mono text-xs text-slate-700">
            {info.getValue()}
          </span>
        ),
      }),
      columnHelper.accessor('location', {
        header: 'Region',
        cell: (info) => (
          <span className="text-xs text-slate-600">{info.getValue()}</span>
        ),
      }),
      columnHelper.accessor('pricingStatus', {
        header: 'Status',
        cell: (info) => <StatusBadge status={info.getValue()} />,
      }),
      columnHelper.accessor('monthlyPayg', {
        header: 'PAYG / Mo',
        cell: (info) => (
          <span className="font-semibold text-slate-900 tabular-nums">
            {formatCurrency(info.getValue(), currency)}
          </span>
        ),
      }),
      columnHelper.accessor('monthlyRi1y', {
        header: '1-Yr / Mo',
        cell: (info) => (
          <span className="text-emerald-700 tabular-nums">
            {formatCurrency(info.getValue(), currency)}
          </span>
        ),
      }),
      columnHelper.accessor('monthlyRi3y', {
        header: '3-Yr / Mo',
        cell: (info) => (
          <span className="text-emerald-700 tabular-nums">
            {formatCurrency(info.getValue(), currency)}
          </span>
        ),
      }),
    ],
    [currency]
  )

  const table = useReactTable({
    data: filteredResources,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  })

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Itemized Inventory &amp; Overrides
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Click any resource row to inspect Azure Retail Prices API meters,
            Monitor metrics, or enter manual usage/price overrides.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {snapshots.length > 0 ? (
            <select
              value={activeSnapshotId || ''}
              onChange={(e) =>
                navigate({
                  to: '/inventory',
                  search: { snapshotId: e.target.value },
                })
              }
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 shadow-xs"
            >
              {snapshots.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          ) : null}
          <ExportToolbar
            reportData={reportData}
            brandingPreset={brandingPreset}
            onBrandingPresetChange={setBrandingPreset}
            hasPersonalBranding={hasPersonalBranding}
            teamBrandingLabel={teamBrandingLabel}
          />
        </div>
      </div>

      {/* Filters */}
      <div className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:grid-cols-2 lg:grid-cols-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={textQuery}
            onChange={(e) => setTextQuery(e.target.value)}
            placeholder="Search name, type, SKU, region..."
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-sky-500 focus:outline-none"
          />
        </div>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
        >
          <option value="all">All Service Categories</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <select
          value={rgFilter}
          onChange={(e) => setRgFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
        >
          <option value="all">All Resource Groups</option>
          {resourceGroups.map((rg) => (
            <option key={rg} value={rg}>
              {rg}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
        >
          <option value="all">All Pricing Statuses</option>
          <option value="needs_review">Needs Review (Assumed + Unmapped)</option>
          <option value="exact">Exact List Price</option>
          <option value="monitor_estimated">Monitor Estimated</option>
          <option value="assumption_estimated">Consumption Assumed</option>
          <option value="manual_override">Manual Override</option>
          <option value="unmapped">Unmapped</option>
          <option value="free">Free / Structural</option>
        </select>
      </div>

      {/* Filtered Totals Summary Strip */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-900 px-5 py-3 text-sm text-white">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="h-4 w-4 text-sky-400" />
          <span>
            Showing <strong>{filteredResources.length}</strong> of{' '}
            {allResources.length} resources
          </span>
        </div>
        <div className="flex flex-wrap gap-6 tabular-nums">
          <div>
            <span className="text-slate-400">Filtered PAYG: </span>
            <span className="font-bold">
              {formatCurrency(filteredTotals.payg, currency)}
            </span>
          </div>
          <div>
            <span className="text-slate-400">1-Yr: </span>
            <span className="font-semibold text-emerald-400">
              {formatCurrency(filteredTotals.ri1y, currency)}
            </span>
          </div>
          <div>
            <span className="text-slate-400">3-Yr: </span>
            <span className="font-semibold text-emerald-400">
              {formatCurrency(filteredTotals.ri3y, currency)}
            </span>
          </div>
        </div>
      </div>

      {/* TanStack Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        {detailQuery.isLoading ? (
          <div className="flex h-48 items-center justify-center text-slate-500">
            <Loader2 className="mr-2 h-5 w-5 animate-spin" />
            Loading resources...
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                {table.getHeaderGroups().map((hg) => (
                  <tr key={hg.id}>
                    {hg.headers.map((header) => {
                      const isRight =
                        header.id === 'monthlyPayg' ||
                        header.id === 'monthlyRi1y' ||
                        header.id === 'monthlyRi3y'
                      return (
                        <th
                          key={header.id}
                          onClick={header.column.getToggleSortingHandler()}
                          className={`cursor-pointer select-none px-4 py-3 hover:bg-slate-100 ${
                            isRight ? 'text-right' : ''
                          }`}
                        >
                          <div
                            className={`inline-flex items-center gap-1 ${
                              isRight ? 'flex-row-reverse' : ''
                            }`}
                          >
                            {flexRender(
                              header.column.columnDef.header,
                              header.getContext()
                            )}
                            <ArrowUpDown className="h-3 w-3 text-slate-400" />
                          </div>
                        </th>
                      )
                    })}
                  </tr>
                ))}
              </thead>
              <tbody className="divide-y divide-slate-200">
                {table.getRowModel().rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={columns.length}
                      className="px-4 py-12 text-center text-sm text-slate-400"
                    >
                      No resources match the selected filters.
                    </td>
                  </tr>
                ) : (
                  table.getRowModel().rows.map((row) => (
                    <tr
                      key={row.id}
                      onClick={() => setSelectedResource(row.original)}
                      className="cursor-pointer transition hover:bg-sky-50/50"
                    >
                      {row.getVisibleCells().map((cell) => {
                        const isRight =
                          cell.column.id === 'monthlyPayg' ||
                          cell.column.id === 'monthlyRi1y' ||
                          cell.column.id === 'monthlyRi3y'
                        return (
                          <td
                            key={cell.id}
                            className={`px-4 py-3 ${isRight ? 'text-right' : ''}`}
                          >
                            {flexRender(
                              cell.column.columnDef.cell,
                              cell.getContext()
                            )}
                          </td>
                        )
                      })}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ResourceInspectDrawer
        resource={selectedResource}
        currencyCode={currency}
        onClose={() => setSelectedResource(null)}
        onSaveOverride={async (payload) => {
          await overrideMutation.mutateAsync(payload)
        }}
      />
    </div>
  )
}
