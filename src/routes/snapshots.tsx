import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import {
  ExternalLink,
  Loader2,
  Lock,
  Pencil,
  RefreshCw,
  Trash2,
  UploadCloud,
  Users,
} from 'lucide-react'
import { formatCurrency } from '@/lib/types'
import {
  deleteSnapshotFn,
  listSnapshotsFn,
  priceSnapshotBatchFn,
  renameSnapshotFn,
  resetSnapshotPricingFn,
  shareSnapshotFn,
} from '@/server/fns/snapshots'

export const Route = createFileRoute('/snapshots')({
  component: SnapshotsPage,
})

function SnapshotsPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [repricingId, setRepricingId] = useState<string | null>(null)
  const [repriceStatus, setRepriceStatus] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [scopeFilter, setScopeFilter] = useState('all')

  const snapshotsQuery = useQuery({
    queryKey: ['snapshots'],
    queryFn: () => listSnapshotsFn(),
  })

  const deleteMutation = useMutation({
    mutationFn: (snapshotId: string) =>
      deleteSnapshotFn({ data: { snapshotId } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['snapshots'] }),
  })

  const renameMutation = useMutation({
    mutationFn: (payload: { snapshotId: string; name: string }) =>
      renameSnapshotFn({ data: payload }),
    onSuccess: () => {
      setEditingId(null)
      queryClient.invalidateQueries({ queryKey: ['snapshots'] })
    },
  })

  const shareMutation = useMutation({
    mutationFn: (payload: { snapshotId: string; teamId: string | null }) =>
      shareSnapshotFn({ data: payload }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['snapshots'] }),
  })

  const handleReprice = async (snapshotId: string) => {
    setRepricingId(snapshotId)
    setRepriceStatus('Resetting non-overridden items...')
    try {
      await resetSnapshotPricingFn({
        data: { snapshotId, preserveOverrides: true },
      })
      let remaining = 1
      while (remaining > 0) {
        const res = await priceSnapshotBatchFn({
          data: { snapshotId, limit: 12, forceRefresh: true },
        })
        remaining = res.remaining
        setRepriceStatus(`Re-pricing (${res.total - remaining}/${res.total})...`)
        if (res.processed === 0) break
      }
      await queryClient.invalidateQueries({ queryKey: ['snapshots'] })
      await queryClient.invalidateQueries({
        queryKey: ['snapshot-detail', snapshotId],
      })
    } finally {
      setRepricingId(null)
      setRepriceStatus('')
    }
  }

  const allSnapshots = snapshotsQuery.data?.snapshots ?? []
  const teams = snapshotsQuery.data?.teams ?? []

  const snapshots = useMemo(() => {
    if (scopeFilter === 'all') return allSnapshots
    if (scopeFilter === 'private') return allSnapshots.filter((s) => !s.teamId)
    return allSnapshots.filter((s) => s.teamId === scopeFilter)
  }, [allSnapshots, scopeFilter])

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Snapshot History
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Your private point-in-time cloud captures and reports shared with
            your teams.
          </p>
        </div>
        <div className="flex items-center gap-3">
          {teams.length > 0 ? (
            <select
              value={scopeFilter}
              onChange={(e) => setScopeFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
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
          <Link
            to="/import"
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700"
          >
            <UploadCloud className="h-4 w-4" />
            New Capture
          </Link>
        </div>
      </div>

      {repricingId ? (
        <div className="flex items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>{repriceStatus}</span>
        </div>
      ) : null}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        {snapshotsQuery.isLoading ? (
          <div className="flex h-40 items-center justify-center text-slate-500">
            <Loader2 className="mr-2 h-5 w-5 animate-spin" />
            Loading snapshots...
          </div>
        ) : snapshots.length === 0 ? (
          <div className="p-12 text-center text-sm text-slate-500">
            No snapshots found in this view. Click &ldquo;New Capture&rdquo; to
            begin.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3">Snapshot Name</th>
                  <th className="px-4 py-3">Visibility</th>
                  <th className="px-4 py-3">Source</th>
                  <th className="px-4 py-3">Captured</th>
                  <th className="px-4 py-3 text-right">Resources</th>
                  <th className="px-4 py-3 text-right">PAYG / Mo</th>
                  <th className="px-4 py-3 text-right">1-Yr / Mo</th>
                  <th className="px-4 py-3 text-right">3-Yr / Mo</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {snapshots.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5 font-medium text-slate-900">
                      {editingId === s.id ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault()
                            renameMutation.mutate({
                              snapshotId: s.id,
                              name: editName,
                            })
                          }}
                          className="flex items-center gap-2"
                        >
                          <input
                            type="text"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            className="rounded border border-slate-300 px-2 py-1 text-sm"
                          />
                          <button
                            type="submit"
                            className="text-xs font-semibold text-sky-600"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="text-xs text-slate-400"
                          >
                            Cancel
                          </button>
                        </form>
                      ) : (
                        <div>
                          <div>{s.name}</div>
                          {!s.isOwner ? (
                            <div className="text-[11px] font-normal text-slate-500">
                              Owner: {s.ownerName}
                            </div>
                          ) : s.notes ? (
                            <div className="max-w-xs truncate text-xs font-normal text-slate-400">
                              {s.notes}
                            </div>
                          ) : null}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      {s.isOwner && teams.length > 0 ? (
                        <select
                          value={s.teamId ?? ''}
                          disabled={shareMutation.isPending}
                          onChange={(e) =>
                            shareMutation.mutate({
                              snapshotId: s.id,
                              teamId: e.target.value || null,
                            })
                          }
                          className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700"
                        >
                          <option value="">Private</option>
                          {teams.map((t) => (
                            <option key={t.id} value={t.id}>
                              Team: {t.name}
                            </option>
                          ))}
                        </select>
                      ) : s.teamId ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-700">
                          <Users className="h-3 w-3" />
                          {s.teamName}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                          <Lock className="h-3 w-3" />
                          Private
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                        {s.source}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-500">
                      {new Date(s.createdAt).toLocaleString('en-US')}
                    </td>
                    <td className="px-4 py-3.5 text-right tabular-nums">
                      {s.resourceCount}
                    </td>
                    <td className="px-4 py-3.5 text-right font-semibold text-slate-900 tabular-nums">
                      {formatCurrency(s.totalMonthlyPayg, s.currencyCode)}
                    </td>
                    <td className="px-4 py-3.5 text-right text-emerald-700 tabular-nums">
                      {formatCurrency(s.totalMonthlyRi1y, s.currencyCode)}
                    </td>
                    <td className="px-4 py-3.5 text-right text-emerald-700 tabular-nums">
                      {formatCurrency(s.totalMonthlyRi3y, s.currencyCode)}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          title="Open on Dashboard"
                          onClick={() =>
                            navigate({ to: '/', search: { snapshotId: s.id } })
                          }
                          className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 hover:text-sky-600"
                        >
                          <ExternalLink className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          title="Refresh Retail Prices"
                          disabled={repricingId !== null}
                          onClick={() => handleReprice(s.id)}
                          className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 hover:text-sky-600 disabled:opacity-40"
                        >
                          <RefreshCw
                            className={`h-4 w-4 ${repricingId === s.id ? 'animate-spin' : ''}`}
                          />
                        </button>
                        {s.isOwner ? (
                          <>
                            <button
                              type="button"
                              title="Rename"
                              onClick={() => {
                                setEditingId(s.id)
                                setEditName(s.name)
                              }}
                              className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              title="Delete Snapshot"
                              onClick={() => {
                                if (
                                  window.confirm(
                                    `Delete snapshot "${s.name}"? This cannot be undone.`
                                  )
                                ) {
                                  deleteMutation.mutate(s.id)
                                }
                              }}
                              className="rounded-md p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
