import { useEffect, useState } from 'react'
import { X, RotateCcw, Save, Activity, DollarSign } from 'lucide-react'
import { formatCurrency, type SnapshotResource } from '@/lib/types'
import { StatusBadge } from '@/components/StatusBadge'

interface ResourceInspectDrawerProps {
  resource: SnapshotResource | null
  currencyCode: string
  onClose: () => void
  onSaveOverride: (payload: {
    resourceId: string
    overrideMonthlyPayg?: number | null
    overrideQuantity?: number | null
    overrideNotes?: string | null
    clearOverride?: boolean
  }) => Promise<void>
}

export function ResourceInspectDrawer({
  resource,
  currencyCode,
  onClose,
  onSaveOverride,
}: ResourceInspectDrawerProps) {
  const [mode, setMode] = useState<'quantity' | 'monthly'>('quantity')
  const [quantityInput, setQuantityInput] = useState('')
  const [monthlyInput, setMonthlyInput] = useState('')
  const [notesInput, setNotesInput] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!resource) return
    setQuantityInput(String(resource.overrideQuantity ?? resource.quantity ?? 1))
    setMonthlyInput(
      String(resource.overrideMonthlyPayg ?? resource.monthlyPayg ?? 0)
    )
    setNotesInput(resource.overrideNotes ?? '')
    setMode(
      resource.overrideMonthlyPayg !== null &&
        resource.overrideMonthlyPayg !== undefined
        ? 'monthly'
        : 'quantity'
    )
    setError(null)
  }, [resource])

  if (!resource) return null

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      if (mode === 'monthly') {
        const val = Number(monthlyInput)
        if (!Number.isFinite(val) || val < 0) {
          throw new Error('Enter a valid non-negative monthly amount')
        }
        await onSaveOverride({
          resourceId: resource.id,
          overrideMonthlyPayg: val,
          overrideQuantity: null,
          overrideNotes: notesInput.trim() || null,
        })
      } else {
        const qty = Number(quantityInput)
        if (!Number.isFinite(qty) || qty < 0) {
          throw new Error('Enter a valid non-negative quantity')
        }
        await onSaveOverride({
          resourceId: resource.id,
          overrideQuantity: qty,
          overrideMonthlyPayg: null,
          overrideNotes: notesInput.trim() || null,
        })
      }
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save override')
    } finally {
      setSaving(false)
    }
  }

  const handleClear = async () => {
    setSaving(true)
    setError(null)
    try {
      await onSaveOverride({
        resourceId: resource.id,
        clearOverride: true,
      })
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reset override')
    } finally {
      setSaving(false)
    }
  }

  const tagEntries = Object.entries(resource.tags ?? {})

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/35 backdrop-blur-[1px]">
      <div className="flex h-full w-full max-w-xl flex-col bg-white shadow-2xl">
        <div className="flex items-start justify-between border-b border-slate-200 px-6 py-4">
          <div className="min-w-0 pr-4">
            <div className="flex items-center gap-2">
              <StatusBadge status={resource.pricingStatus} />
              <span className="text-xs font-medium text-slate-500">
                {resource.serviceCategory}
              </span>
            </div>
            <h2 className="mt-1 truncate text-lg font-semibold text-slate-900">
              {resource.name}
            </h2>
            <p className="truncate text-xs text-slate-500">
              {resource.resourceType}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {/* Pricing Summary */}
          <div className="grid grid-cols-3 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div>
              <div className="text-xs font-medium text-slate-500">
                PAYG / Month
              </div>
              <div className="mt-1 text-lg font-bold text-slate-900 tabular-nums">
                {formatCurrency(resource.monthlyPayg, currencyCode)}
              </div>
            </div>
            <div>
              <div className="text-xs font-medium text-slate-500">
                1-Yr Est. / Mo
              </div>
              <div className="mt-1 text-lg font-bold text-emerald-700 tabular-nums">
                {formatCurrency(resource.monthlyRi1y, currencyCode)}
              </div>
            </div>
            <div>
              <div className="text-xs font-medium text-slate-500">
                3-Yr Est. / Mo
              </div>
              <div className="mt-1 text-lg font-bold text-emerald-700 tabular-nums">
                {formatCurrency(resource.monthlyRi3y, currencyCode)}
              </div>
            </div>
          </div>

          {/* Resource Metadata */}
          <div className="space-y-2 text-sm">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Resource Details
            </h3>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg border border-slate-200 p-3 text-xs">
              <div>
                <dt className="text-slate-500">Subscription</dt>
                <dd className="font-medium text-slate-900">
                  {resource.subscriptionName || resource.subscriptionId}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Resource Group</dt>
                <dd className="font-medium text-slate-900">
                  {resource.resourceGroup}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Region</dt>
                <dd className="font-medium text-slate-900">{resource.location}</dd>
              </div>
              <div>
                <dt className="text-slate-500">SKU / Power State</dt>
                <dd className="font-medium text-slate-900">
                  {resource.skuName || resource.skuTier || '—'}
                  {resource.powerState ? ` (${resource.powerState})` : ''}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-slate-500">Pricing Basis</dt>
                <dd className="font-medium text-slate-900">
                  {resource.pricingBasis || '—'}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-slate-500">ARM Resource ID</dt>
                <dd className="break-all font-mono text-[11px] text-slate-600">
                  {resource.armId}
                </dd>
              </div>
            </dl>
          </div>

          {/* Azure Monitor Metric */}
          {resource.monitorMetricName ? (
            <div className="flex items-center gap-3 rounded-lg border border-sky-200 bg-sky-50 px-4 py-3 text-xs text-sky-900">
              <Activity className="h-4 w-4 shrink-0 text-sky-600" />
              <div>
                <span className="font-semibold">Azure Monitor (30d):</span>{' '}
                {resource.monitorMetricName} ={' '}
                <span className="font-bold">
                  {resource.monitorMetricValue} {resource.monitorMetricUnit}
                </span>
              </div>
            </div>
          ) : null}

          {/* Override Form */}
          <form onSubmit={handleSave} className="space-y-4 rounded-xl border border-slate-200 p-4">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                <DollarSign className="h-4 w-4 text-sky-600" />
                Adjust Usage or Override Monthly Price
              </h3>
              {resource.isOverridden ? (
                <div className="flex items-center gap-2">
                  {resource.overrideUpdatedByName ? (
                    <span className="text-[11px] text-slate-500">
                      Updated by {resource.overrideUpdatedByName}
                    </span>
                  ) : null}
                  <button
                    type="button"
                    onClick={handleClear}
                    disabled={saving}
                    className="inline-flex items-center gap-1 text-xs font-medium text-rose-600 hover:text-rose-700"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Revert to Auto
                  </button>
                </div>
              ) : null}
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setMode('quantity')}
                className={`flex-1 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                  mode === 'quantity'
                    ? 'border-sky-600 bg-sky-50 text-sky-700'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                Adjust Usage Quantity
              </button>
              <button
                type="button"
                onClick={() => setMode('monthly')}
                className={`flex-1 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                  mode === 'monthly'
                    ? 'border-sky-600 bg-sky-50 text-sky-700'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                Custom Monthly Price
              </button>
            </div>

            {mode === 'quantity' ? (
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Quantity ({resource.unitOfMeasure || 'units'}) — Unit rate:{' '}
                  {formatCurrency(resource.unitPricePayg, currencyCode, {
                    maximumFractionDigits: 4,
                  })}
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={quantityInput}
                  onChange={(e) => setQuantityInput(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
                />
                {resource.unitPricePayg === 0 ? (
                  <p className="mt-1 text-[11px] text-amber-700">
                    Unit rate is $0 (unmapped/free). Switch to &ldquo;Custom Monthly Price&rdquo; to enter an explicit monthly cost.
                  </p>
                ) : null}
              </div>
            ) : (
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Custom Monthly PAYG Cost ({currencyCode})
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={monthlyInput}
                  onChange={(e) => setMonthlyInput(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700">
                Audit Note (included in PDF &amp; Excel appendix)
              </label>
              <textarea
                rows={2}
                value={notesInput}
                onChange={(e) => setNotesInput(e.target.value)}
                placeholder="e.g. Verified actual 2.4 TB storage usage from portal metrics"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
              />
            </div>

            {error ? <p className="text-xs text-rose-600">{error}</p> : null}

            <button
              type="submit"
              disabled={saving}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-sky-700 disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              {saving ? 'Saving...' : 'Save Override'}
            </button>
          </form>

          {/* Matched Retail Price Meters */}
          {resource.rawRetailItems.length > 0 ? (
            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Azure Retail Prices API Candidates
              </h3>
              <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 text-xs">
                {resource.rawRetailItems.slice(0, 6).map((item, idx) => (
                  <div
                    key={`${item.meterName}-${item.priceType}-${idx}`}
                    className="flex items-center justify-between px-3 py-2"
                  >
                    <div className="min-w-0 pr-2">
                      <div className="truncate font-medium text-slate-800">
                        {item.meterName}
                      </div>
                      <div className="truncate text-[11px] text-slate-500">
                        {item.productName} • {item.priceType}
                        {item.reservationTerm ? ` (${item.reservationTerm})` : ''}
                      </div>
                    </div>
                    <div className="shrink-0 text-right font-semibold text-slate-900 tabular-nums">
                      {formatCurrency(item.retailPrice, item.currencyCode, {
                        maximumFractionDigits: 4,
                      })}
                      <div className="text-[10px] font-normal text-slate-500">
                        /{item.unitOfMeasure}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {/* Tags */}
          {tagEntries.length > 0 ? (
            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Azure Resource Tags
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {tagEntries.map(([k, v]) => (
                  <span
                    key={k}
                    className="rounded-md bg-slate-100 px-2 py-1 text-xs text-slate-700"
                  >
                    <span className="font-medium text-slate-900">{k}:</span> {v}
                  </span>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}
