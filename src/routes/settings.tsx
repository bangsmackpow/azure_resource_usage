import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  KeyRound,
  Loader2,
  Lock,
  Palette,
  Save,
  UserCircle2,
  Wifi,
} from 'lucide-react'
import { SUPPORTED_CURRENCIES } from '@/lib/types'
import {
  getSettingsFn,
  testAzureConnectionFn,
  updateSettingsFn,
} from '@/server/fns/settings'

export const Route = createFileRoute('/settings')({
  component: SettingsPage,
})

const SPN_CLI_CMD = `az ad sp create-for-rbac --name "pocketcloud-readonly" --role Reader --scopes /subscriptions/<SUBSCRIPTION_ID>`

function SettingsPage() {
  const { session } = Route.useRouteContext()
  const queryClient = useQueryClient()
  const settingsQuery = useQuery({
    queryKey: ['settings'],
    queryFn: () => getSettingsFn(),
  })

  const [customerName, setCustomerName] = useState('')
  const [preparedBy, setPreparedBy] = useState('')
  const [currencyCode, setCurrencyCode] = useState('USD')
  const [hoursPerMonth, setHoursPerMonth] = useState('730')
  const [logoDataUrl, setLogoDataUrl] = useState<string | null>(null)

  const [tenantId, setTenantId] = useState('')
  const [clientId, setClientId] = useState('')
  const [clientSecret, setClientSecret] = useState('')
  const [subscriptionIds, setSubscriptionIds] = useState('')
  const [showSpnGuide, setShowSpnGuide] = useState(false)

  const [saveBanner, setSaveBanner] = useState<string | null>(null)
  const [testResult, setTestResult] = useState<{
    ok: boolean
    message: string
    subs?: Array<{ subscriptionId: string; displayName: string }>
  } | null>(null)

  useEffect(() => {
    const s = settingsQuery.data?.settings
    if (!s) return
    setCustomerName(s.customerName)
    setPreparedBy(s.preparedBy)
    setCurrencyCode(s.currencyCode)
    setHoursPerMonth(String(s.hoursPerMonth))
    setLogoDataUrl(s.logoDataUrl)
    setTenantId(s.azureTenantId ?? '')
    setClientId(s.azureClientId ?? '')
    setSubscriptionIds(s.azureSubscriptionIds.join(', '))
  }, [settingsQuery.data])

  const saveMutation = useMutation({
    mutationFn: () =>
      updateSettingsFn({
        data: {
          customerName: customerName.trim(),
          preparedBy: preparedBy.trim(),
          currencyCode: currencyCode as (typeof SUPPORTED_CURRENCIES)[number],
          hoursPerMonth: Number(hoursPerMonth) || 730,
          logoDataUrl,
          azureTenantId: tenantId.trim() || null,
          azureClientId: clientId.trim() || null,
          ...(clientSecret.trim()
            ? { azureClientSecret: clientSecret.trim() }
            : {}),
          azureSubscriptionIds: subscriptionIds
            .split(',')
            .map((x) => x.trim())
            .filter(Boolean),
        },
      }),
    onSuccess: async () => {
      setClientSecret('')
      setSaveBanner('Your private settings & branding were saved.')
      await queryClient.invalidateQueries({ queryKey: ['settings'] })
      setTimeout(() => setSaveBanner(null), 3500)
    },
  })

  const testMutation = useMutation({
    mutationFn: () =>
      testAzureConnectionFn({
        data: {
          tenantId: tenantId.trim() || undefined,
          clientId: clientId.trim() || undefined,
          clientSecret: clientSecret.trim() || undefined,
        },
      }),
    onSuccess: (res) => {
      if (res.ok) {
        setTestResult({
          ok: true,
          message: `Authenticated! Discovered ${res.subscriptions.length} subscription(s).`,
          subs: res.subscriptions,
        })
      } else {
        setTestResult({ ok: false, message: res.error })
      }
    },
  })

  const handleLogoUpload = async (file: File | undefined) => {
    if (!file) return
    if (file.size > 200 * 1024) {
      alert('Logo file must be under 200 KB for PDF & D1 storage.')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setLogoDataUrl(reader.result)
      }
    }
    reader.readAsDataURL(file)
  }

  if (settingsQuery.isLoading) {
    return (
      <div className="flex h-48 items-center justify-center text-slate-500">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" />
        Loading settings...
      </div>
    )
  }

  const s = settingsQuery.data?.settings

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Settings &amp; Personal Branding
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Configure your billing defaults, optional personal report branding,
          and your strictly private Azure Service Principal.
        </p>
      </div>

      {saveBanner ? (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          <span>{saveBanner}</span>
        </div>
      ) : null}

      {/* Account Summary */}
      <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-6 py-4 shadow-xs">
        <div className="flex items-center gap-3">
          <UserCircle2 className="h-8 w-8 text-sky-600" />
          <div>
            <div className="text-sm font-semibold text-slate-900">
              {session.user?.name}
            </div>
            <div className="text-xs text-slate-500">{session.user?.email}</div>
          </div>
        </div>
        <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">
          Personal Workspace
        </span>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault()
          saveMutation.mutate()
        }}
        className="space-y-6"
      >
        {/* Personal Report Branding & Defaults */}
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <Palette className="h-5 w-5 text-sky-600" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Personal Report Branding &amp; Defaults
              </h2>
              <p className="text-xs text-slate-500">
                Reports default to generic PocketCloud branding; switch to
                &ldquo;My Branding&rdquo; or &ldquo;Team Branding&rdquo; on export
                when delivering client-branded reports.
              </p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Customer / Organization Label (Optional)
              </label>
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="e.g. Contoso Ltd."
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Prepared By (Optional)
              </label>
              <input
                type="text"
                value={preparedBy}
                onChange={(e) => setPreparedBy(e.target.value)}
                placeholder="e.g. Your Name or Consultancy"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Default Currency
              </label>
              <select
                value={currencyCode}
                onChange={(e) => setCurrencyCode(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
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
                Default Hours per Month (Standard = 730)
              </label>
              <input
                type="number"
                min={1}
                max={744}
                value={hoursPerMonth}
                onChange={(e) => setHoursPerMonth(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Personal PDF Cover Logo (PNG / JPG, max 200 KB)
            </label>
            <div className="mt-1.5 flex items-center gap-4">
              <input
                type="file"
                accept="image/png,image/jpeg"
                onChange={(e) => handleLogoUpload(e.target.files?.[0])}
                className="text-xs text-slate-600"
              />
              {logoDataUrl ? (
                <div className="flex items-center gap-2">
                  <img
                    src={logoDataUrl}
                    alt="Report logo"
                    className="h-8 rounded border border-slate-200 bg-slate-900 p-1"
                  />
                  <button
                    type="button"
                    onClick={() => setLogoDataUrl(null)}
                    className="text-xs text-rose-600 hover:underline"
                  >
                    Remove
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </div>

        {/* Private Azure Service Principal */}
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <KeyRound className="h-5 w-5 text-sky-600" />
              <h2 className="text-base font-semibold text-slate-900">
                Private Azure Read-Only Service Principal
              </h2>
            </div>
            {s?.hasClientSecret ? (
              <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                Secret encrypted in D1
              </span>
            ) : null}
          </div>

          <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-900">
            <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" />
            <span>
              Strictly private to your account. Encrypted with AES-256-GCM at
              rest and never shared with any team or teammate.
            </span>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Directory (Tenant) ID
              </label>
              <input
                type="text"
                value={tenantId}
                onChange={(e) => setTenantId(e.target.value)}
                placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Application (Client) ID
              </label>
              <input
                type="text"
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Client Secret{' '}
                {s?.hasClientSecret ? '(leave blank to keep existing)' : ''}
              </label>
              <input
                type="password"
                value={clientSecret}
                onChange={(e) => setClientSecret(e.target.value)}
                placeholder={
                  s?.hasClientSecret ? '••••••••••••••••' : 'Enter secret'
                }
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Default Subscription IDs (comma-separated, optional)
              </label>
              <input
                type="text"
                value={subscriptionIds}
                onChange={(e) => setSubscriptionIds(e.target.value)}
                placeholder="Blank = all accessible subscriptions"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => testMutation.mutate()}
              disabled={testMutation.isPending}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              {testMutation.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Wifi className="h-3.5 w-3.5 text-sky-600" />
              )}
              Test Azure Connection
            </button>
          </div>

          {testResult ? (
            <div
              className={`rounded-lg border px-4 py-3 text-xs ${
                testResult.ok
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-rose-200 bg-rose-50 text-rose-800'
              }`}
            >
              <p className="font-semibold">{testResult.message}</p>
              {testResult.subs && testResult.subs.length > 0 ? (
                <ul className="mt-2 list-disc pl-5">
                  {testResult.subs.map((sub) => (
                    <li key={sub.subscriptionId}>
                      {sub.displayName} (<code>{sub.subscriptionId}</code>)
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}

          <div className="rounded-lg border border-slate-200 bg-slate-50">
            <button
              type="button"
              onClick={() => setShowSpnGuide((v) => !v)}
              className="flex w-full items-center justify-between px-4 py-2.5 text-xs font-semibold text-slate-700"
            >
              <span>CLI command to create a read-only Service Principal</span>
              {showSpnGuide ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
            </button>
            {showSpnGuide ? (
              <div className="border-t border-slate-200 px-4 py-3 text-xs text-slate-600">
                <p>
                  Run this in Azure Cloud Shell to grant read-only access
                  (includes Azure Resource Graph &amp; Azure Monitor metrics):
                </p>
                <pre className="mt-2 overflow-x-auto rounded bg-slate-900 p-2.5 text-[11px] text-slate-100">
                  {SPN_CLI_CMD}
                </pre>
              </div>
            ) : null}
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saveMutation.isPending}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {saveMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            Save Settings
          </button>
        </div>
      </form>
    </div>
  )
}
