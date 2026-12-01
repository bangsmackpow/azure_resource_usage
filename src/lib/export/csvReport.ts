import type { ReportData } from '@/lib/types'
import { sanitizeFilename, triggerBlobDownload } from '@/lib/export/aggregations'

function csvEscape(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value)
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

export function generateCsvString(report: ReportData): string {
  const headers = [
    'Subscription',
    'Subscription ID',
    'Resource Group',
    'Resource Name',
    'Resource Type',
    'Service Category',
    'Region',
    'SKU',
    'SKU Tier',
    'Power State',
    'Pricing Status',
    'Currency',
    'Meter Name',
    'Product Name',
    'Unit of Measure',
    'Quantity',
    'Unit Price PAYG',
    'Monthly PAYG',
    'Monthly 1-Yr Commitment',
    'Monthly 3-Yr Commitment',
    'Annual PAYG',
    '1-Yr Commitment Type',
    '3-Yr Commitment Type',
    'Monitor Metric',
    'Monitor Value',
    'Pricing Basis',
    'Override Notes',
    'Tags JSON',
    'ARM ID',
  ]

  const lines: string[] = [headers.map(csvEscape).join(',')]

  for (const r of report.resources) {
    const row = [
      r.subscriptionName || r.subscriptionId,
      r.subscriptionId,
      r.resourceGroup,
      r.name,
      r.resourceType,
      r.serviceCategory,
      r.location,
      r.skuName || '',
      r.skuTier || '',
      r.powerState || '',
      r.pricingStatus,
      report.snapshot.currencyCode,
      r.meterName || '',
      r.productName || '',
      r.unitOfMeasure || '',
      r.quantity,
      r.unitPricePayg,
      r.monthlyPayg,
      r.monthlyRi1y,
      r.monthlyRi3y,
      Number((r.monthlyPayg * 12).toFixed(2)),
      r.ri1yType || '',
      r.ri3yType || '',
      r.monitorMetricName || '',
      r.monitorMetricValue ?? '',
      r.pricingBasis || '',
      r.overrideNotes || '',
      JSON.stringify(r.tags ?? {}),
      r.armId,
    ]
    lines.push(row.map(csvEscape).join(','))
  }

  return '\uFEFF' + lines.join('\r\n')
}

export function downloadCsvReport(report: ReportData): void {
  const csv = generateCsvString(report)
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const file = `${sanitizeFilename(report.branding.customerName)}-${sanitizeFilename(report.snapshot.name)}.csv`
  triggerBlobDownload(blob, file)
}
