import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { z } from 'zod'
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  Copy,
  FileCode2,
  Loader2,
  Play,
  Sparkles,
  UploadCloud,
} from 'lucide-react'
import { SUPPORTED_CURRENCIES } from '@/lib/types'
import { getSettingsFn } from '@/server/fns/settings'
import {
  createSnapshotFromAzureLiveFn,
  createSnapshotFromSampleFn,
  createSnapshotFromUploadFn,
  enrichMonitorBatchFn,
  priceSnapshotBatchFn,
} from '@/server/fns/snapshots'
import { listTeamsFn } from '@/server/fns/teams'

const searchSchema = z.object({
  tab: z.enum(['live', 'upload', 'sample']).optional(),
})

export const Route = createFileRoute('/import')({
  validateSearch: searchSchema,
  component: ImportPage,
})

const AZ_GRAPH_CMD = `az extension add --name resource-graph --yes && az graph query -q "Resources | project id, name, type, location, resourceGroup, subscriptionId, sku, kind, tags, properties, powerState = tostring(properties.extended.instanceView.powerState.code)" --first 1000 --only-show-errors --output json > azure-inventory.json`

const AZ_LIST_CMD = `az resource list --only-show-errors --output json > azure-resources.json`

function ImportPage() {
  const { tab: initialTab } = Route.useSearch()
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  const settingsQuery = useQuery({
    queryKey: ['settings'],
    queryFn: () => getSettingsFn(),
  })

  const teamsQuery = useQuery({
    queryKey: ['teams'],
    queryFn: () => listTeamsFn(),
  })

  const settings = settingsQuery.data?.settings
  const teams = teamsQuery.data?.teams ?? []

  const [tab, setTab] = useState<'live' | 'upload' | 'sample'>(
    initialTab || 'live'
  )
  const [snapshotName, setSnapshotName] = useState(
    `Azure Assessment ${new Date().toISOString().slice(0, 10)}`
  )
  const [selectedTeamId, setSelectedTeamId] = useState<string>('')
  const [currencyCode, setCurrencyCode] = useState<string>('')
  const [hoursPerMonth, setHoursPerMonth] = useState<string>('')
  const [subFilter, setSubFilter] = useState('')

  // Upload state
  const [uploadFilename, setUploadFilename] = useState('')
  const [uploadContent, setUploadContent] = useState('')
  const [showCliHelp, setShowCliHelp] = useState(false)
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null)

  // Pipeline progress state
  const [running, setRunning] = useState(false)
  const [stageLabel, setStageLabel] = useState('')
  const [progressPct, setProgressPct] = useState(0)
  const [error, setError] = useState<string | null>(null)

  const effectiveCurrency = (currencyCode || settings?.currencyCode || 'USD') as
    (typeof SUPPORTED_CURRENCIES)[number]
  const effectiveHours = Number(hoursPerMonth || settings?.hoursPerMonth || 730)

  const runPricingAndRedirect = async (
    snapshotId: string,
    monitorEligibleIds: string[]
  ) => {
    if (monitorEligibleIds.length > 0) {
      setStageLabel(
        `Enriching consumption metrics via Azure Monitor (${monitorEligibleIds.length} resources)...`
      )
      for (let i = 0; i < monitorEligibleIds.length; i += 8) {
        const batch = monitorEligibleIds.slice(i, i + 8)
        await enrichMonitorBatchFn({
          data: { snapshotId, resourceIds: batch },
        })
        setProgressPct(
          Math.min(35, Math.round(((i + batch.length) / monitorEligibleIds.length) * 35))
        )
      }
    }

    setStageLabel('Assigning live Microsoft Azure Retail List Prices...')
    let remaining = 1
    let total = 1
    while (remaining > 0) {
      const res = await priceSnapshotBatchFn({
        data: { snapshotId, limit: 12 },
      })
      remaining = res.remaining
      total = Math.max(1, res.total)
      const done = total - remaining
      const base = monitorEligibleIds.length > 0 ? 35 : 10
      setProgressPct(base + Math.round((done / total) * (100 - base)))
      setStageLabel(
        `Pricing resources against Azure Retail Prices API (${done}/${total})...`
      )
      if (res.processed === 0) break
    }

    setProgressPct(100)
    setStageLabel('Complete! Opening dashboard...')
    await queryClient.invalidateQueries({ queryKey: ['snapshots'] })
    await navigate({ to: '/', search: { snapshotId } })
  }

  const handleLiveSync = async (e: React.FormEvent) => {
    e.preventDefault()
    setRunning(true)
    setError(null)
    setProgressPct(5)
    setStageLabel('Authenticating & querying Azure Resource Graph...')
    try {
      const subIds = subFilter
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
      const res = await createSnapshotFromAzureLiveFn({
        data: {
          name: snapshotName.trim() || 'Live Azure Capture',
          teamId: selectedTeamId || null,
          subscriptionIds: subIds.length > 0 ? subIds : undefined,
          currencyCode: effectiveCurrency,
          hoursPerMonth: effectiveHours,
        },
      })
      await runPricingAndRedirect(res.snapshot.id, res.monitorEligibleIds)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Live Azure sync failed')
      setRunning(false)
    }
  }

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!uploadContent) {
      setError('Please select a JSON or CSV export file first.')
      return
    }
    setRunning(true)
    setError(null)
    setProgressPct(10)
    setStageLabel('Parsing uploaded Azure inventory...')
    try {
      const res = await createSnapshotFromUploadFn({
        data: {
          name: snapshotName.trim() || uploadFilename || 'Uploaded Inventory',
          teamId: selectedTeamId || null,
          filename: uploadFilename || 'inventory.json',
          content: uploadContent,
          currencyCode: effectiveCurrency,
          hoursPerMonth: effectiveHours,
        },
      })
      await runPricingAndRedirect(res.snapshot.id, [])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload processing failed')
      setRunning(false)
    }
  }

  const handleSampleLaunch = async () => {
    setRunning(true)
    setError(null)
    setProgressPct(10)
    setStageLabel('Creating sample 31-resource enterprise estate...')
    try {
      const res = await createSnapshotFromSampleFn({
        data: {
          name: snapshotName.trim() || undefined,
          teamId: selectedTeamId || null,
          currencyCode: effectiveCurrency,
          hoursPerMonth: effectiveHours,
        },
      })
      await runPricingAndRedirect(res.snapshot.id, [])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sample capture failed')
      setRunning(false)
    }
  }

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return
    setUploadFilename(file.name)
    const text = await file.text()
    setUploadContent(text)
    setError(null)
  }

  const copyCommand = async (id: string, cmd: string) => {
    await navigator.clipboard.writeText(cmd)
    setCopiedCmd(id)
    setTimeout(() => setCopiedCmd(null), 2000)
  }

  const spnConfigured = Boolean(
    settings?.azureTenantId &&
      settings?.azureClientId &&
      settings?.hasClientSecret
  )

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Capture Cloud Deployment
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Sync directly using your private Azure Service Principal, upload an
          offline JSON/CSV export, or load a sample estate.
        </p>
      </div>

      {/* Common Snapshot Parameters */}
      <div className="grid gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label className="block text-xs font-medium text-slate-700">
            Snapshot Name
          </label>
          <input
            type="text"
            value={snapshotName}
            onChange={(e) => setSnapshotName(e.target.value)}
            disabled={running}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700">
            Visibility
          </label>
          <select
            value={selectedTeamId}
            onChange={(e) => setSelectedTeamId(e.target.value)}
            disabled={running}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
          >
            <option value="">Private (Only Me)</option>
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                Share with {t.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700">
            Billing Currency
          </label>
          <select
            value={effectiveCurrency}
            onChange={(e) => setCurrencyCode(e.target.value)}
            disabled={running}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
          >
            {SUPPORTED_CURRENCIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700">
            Monthly Runtime Hours
          </label>
          <input
            type="number"
            min={1}
            max={744}
            value={effectiveHours}
            onChange={(e) => setHoursPerMonth(e.target.value)}
            disabled={running}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Mode Tabs */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="flex border-b border-slate-200 bg-slate-50">
          <button
            type="button"
            disabled={running}
            onClick={() => setTab('live')}
            className={`flex flex-1 items-center justify-center gap-2 px-4 py-3 text-sm font-medium transition ${
              tab === 'live'
                ? 'border-b-2 border-sky-600 bg-white text-sky-700'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Cloud className="h-4 w-4" />
            Live Azure API Sync
          </button>
          <button
            type="button"
            disabled={running}
            onClick={() => setTab('upload')}
            className={`flex flex-1 items-center justify-center gap-2 px-4 py-3 text-sm font-medium transition ${
              tab === 'upload'
                ? 'border-b-2 border-sky-600 bg-white text-sky-700'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <UploadCloud className="h-4 w-4" />
            Offline JSON / CSV Upload
          </button>
          <button
            type="button"
            disabled={running}
            onClick={() => setTab('sample')}
            className={`flex flex-1 items-center justify-center gap-2 px-4 py-3 text-sm font-medium transition ${
              tab === 'sample'
                ? 'border-b-2 border-sky-600 bg-white text-sky-700'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Sparkles className="h-4 w-4" />
            Sample Estate
          </button>
        </div>

        <div className="p-6">
          {tab === 'live' ? (
            <form onSubmit={handleLiveSync} className="space-y-4">
              {!spnConfigured ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                  <p className="font-semibold">
                    Azure Service Principal not configured yet
                  </p>
                  <p className="mt-1 text-xs">
                    Add your read-only Service Principal (Tenant ID, Client ID,
                    and Client Secret) in Settings, or use the Offline JSON/CSV
                    Upload tab.
                  </p>
                  <Link
                    to="/settings"
                    className="mt-3 inline-block rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
                  >
                    Configure in Settings
                  </Link>
                </div>
              ) : (
                <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                  <span>
                    Connected Service Principal configured (Client ID:{' '}
                    <code className="font-mono">{settings?.azureClientId}</code>)
                  </span>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Optional Subscription ID Filter (comma-separated, leave blank
                  for all accessible subscriptions)
                </label>
                <input
                  type="text"
                  value={subFilter}
                  onChange={(e) => setSubFilter(e.target.value)}
                  disabled={running}
                  placeholder="e.g. 00000000-0000-0000-0000-000000000000"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono focus:border-sky-500 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={running || !spnConfigured}
                className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {running ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Play className="h-4 w-4" />
                )}
                Sync Resources &amp; Calculate List Prices
              </button>
            </form>
          ) : null}

          {tab === 'upload' ? (
            <form onSubmit={handleUploadSubmit} className="space-y-5">
              <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-6 py-8 text-center transition hover:border-sky-500 hover:bg-sky-50/30">
                <UploadCloud className="h-8 w-8 text-sky-600" />
                <span className="mt-2 text-sm font-semibold text-slate-900">
                  {uploadFilename || 'Click to select JSON or CSV export file'}
                </span>
                <span className="mt-1 text-xs text-slate-500">
                  Supports Azure Resource Graph JSON, <code>az resource list</code>{' '}
                  JSON, or CSV exports
                </span>
                <input
                  type="file"
                  accept=".json,.csv,application/json,text/csv"
                  className="hidden"
                  onChange={(e) => handleFileChange(e.target.files?.[0])}
                />
              </label>

              {/* Collapsible CLI Guide */}
              <div className="rounded-lg border border-slate-200 bg-slate-50">
                <button
                  type="button"
                  onClick={() => setShowCliHelp((v) => !v)}
                  className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-semibold text-slate-700"
                >
                  <span className="flex items-center gap-2">
                    <FileCode2 className="h-4 w-4 text-sky-600" />
                    How to export from Azure Cloud Shell / Azure CLI (1 command)
                  </span>
                  {showCliHelp ? (
                    <ChevronUp className="h-4 w-4" />
                  ) : (
                    <ChevronDown className="h-4 w-4" />
                  )}
                </button>
                {showCliHelp ? (
                  <div className="space-y-3 border-t border-slate-200 px-4 py-3 text-xs">
                    <div>
                      <div className="flex items-center justify-between font-medium text-slate-700">
                        <span>Recommended: Azure Resource Graph (includes VM sizes &amp; power states)</span>
                        <button
                          type="button"
                          onClick={() => copyCommand('graph', AZ_GRAPH_CMD)}
                          className="inline-flex items-center gap-1 text-sky-600 hover:text-sky-700"
                        >
                          <Copy className="h-3.5 w-3.5" />
                          {copiedCmd === 'graph' ? 'Copied!' : 'Copy'}
                        </button>
                      </div>
                      <pre className="mt-1 overflow-x-auto rounded bg-slate-900 p-2.5 text-[11px] text-slate-100">
                        {AZ_GRAPH_CMD}
                      </pre>
                    </div>
                    <div>
                      <div className="flex items-center justify-between font-medium text-slate-700">
                        <span>Alternative: Standard Azure CLI resource list</span>
                        <button
                          type="button"
                          onClick={() => copyCommand('list', AZ_LIST_CMD)}
                          className="inline-flex items-center gap-1 text-sky-600 hover:text-sky-700"
                        >
                          <Copy className="h-3.5 w-3.5" />
                          {copiedCmd === 'list' ? 'Copied!' : 'Copy'}
                        </button>
                      </div>
                      <pre className="mt-1 overflow-x-auto rounded bg-slate-900 p-2.5 text-[11px] text-slate-100">
                        {AZ_LIST_CMD}
                      </pre>
                    </div>
                  </div>
                ) : null}
              </div>

              <button
                type="submit"
                disabled={running || !uploadContent}
                className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {running ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Play className="h-4 w-4" />
                )}
                Import &amp; Calculate List Prices
              </button>
            </form>
          ) : null}

          {tab === 'sample' ? (
            <div className="space-y-4">
              <p className="text-sm text-slate-600">
                Creates a realistic 31-resource mid-market customer deployment
                across two subscriptions (VMs, Premium Disks, Azure SQL,
                PostgreSQL Flexible, AKS cluster, Azure Firewall, Application
                Gateway WAF, VPN Gateway, Bastion, Storage Accounts, Log
                Analytics) and queries live Microsoft Azure Retail Prices in{' '}
                <strong>{effectiveCurrency}</strong>.
              </p>
              <button
                type="button"
                disabled={running}
                onClick={handleSampleLaunch}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
              >
                {running ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                Create &amp; Price Sample Estate
              </button>
            </div>
          ) : null}

          {/* Progress Bar */}
          {running ? (
            <div className="mt-6 space-y-2 rounded-lg border border-sky-200 bg-sky-50 p-4">
              <div className="flex items-center justify-between text-xs font-medium text-sky-900">
                <span className="flex items-center gap-2">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  {stageLabel}
                </span>
                <span>{progressPct}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-sky-200">
                <div
                  className="h-full rounded-full bg-sky-600 transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          ) : null}

          {error ? (
            <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
              {error}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}
