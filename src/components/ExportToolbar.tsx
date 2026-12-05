import { useState } from 'react'
import { FileSpreadsheet, FileText, FileDown, Loader2, Palette } from 'lucide-react'
import type { BrandingPreset, ReportData } from '@/lib/types'

interface ExportToolbarProps {
  reportData: ReportData | null
  disabled?: boolean
  brandingPreset?: BrandingPreset
  onBrandingPresetChange?: (preset: BrandingPreset) => void
  hasPersonalBranding?: boolean
  teamBrandingLabel?: string | null
}

export function ExportToolbar({
  reportData,
  disabled,
  brandingPreset = 'generic',
  onBrandingPresetChange,
  hasPersonalBranding = false,
  teamBrandingLabel = null,
}: ExportToolbarProps) {
  const [busy, setBusy] = useState<'pdf' | 'xlsx' | 'csv' | null>(null)
  const [error, setError] = useState<string | null>(null)

  const isDisabled = disabled || !reportData || busy !== null
  const showBrandingSelector = Boolean(
    onBrandingPresetChange && (hasPersonalBranding || teamBrandingLabel)
  )

  const handlePdf = async () => {
    if (!reportData) return
    setBusy('pdf')
    setError(null)
    try {
      const { downloadPdfReport } = await import('@/lib/export/pdfReport')
      downloadPdfReport(reportData)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF export failed')
    } finally {
      setBusy(null)
    }
  }

  const handleExcel = async () => {
    if (!reportData) return
    setBusy('xlsx')
    setError(null)
    try {
      const { downloadExcelReport } = await import('@/lib/export/excelReport')
      await downloadExcelReport(reportData)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Excel export failed')
    } finally {
      setBusy(null)
    }
  }

  const handleCsv = async () => {
    if (!reportData) return
    setBusy('csv')
    setError(null)
    try {
      const { downloadCsvReport } = await import('@/lib/export/csvReport')
      downloadCsvReport(reportData)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'CSV export failed')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex flex-wrap items-center gap-2">
        {showBrandingSelector && onBrandingPresetChange ? (
          <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 shadow-sm">
            <Palette className="h-3.5 w-3.5 text-slate-400" />
            <span className="sr-only">Report Branding</span>
            <select
              value={brandingPreset}
              onChange={(e) =>
                onBrandingPresetChange(e.target.value as BrandingPreset)
              }
              className="bg-transparent text-xs font-medium text-slate-700 focus:outline-none"
            >
              <option value="generic">Generic PocketCloud</option>
              {hasPersonalBranding ? (
                <option value="personal">My Branding</option>
              ) : null}
              {teamBrandingLabel ? (
                <option value="team">Team: {teamBrandingLabel}</option>
              ) : null}
            </select>
          </label>
        ) : null}

        <button
          type="button"
          onClick={handlePdf}
          disabled={isDisabled}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy === 'pdf' ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <FileText className="h-4 w-4 text-sky-300" />
          )}
          Export PDF
        </button>

        <button
          type="button"
          onClick={handleExcel}
          disabled={isDisabled}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-800 shadow-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy === 'xlsx' ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
          )}
          Export Excel (.xlsx)
        </button>

        <button
          type="button"
          onClick={handleCsv}
          disabled={isDisabled}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy === 'csv' ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <FileDown className="h-4 w-4 text-slate-500" />
          )}
          CSV
        </button>
      </div>
      {error ? <p className="text-xs text-rose-600">{error}</p> : null}
    </div>
  )
}
