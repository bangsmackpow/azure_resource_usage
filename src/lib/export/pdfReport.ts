import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import {
  formatCurrency,
  formatPercent,
  type GroupBreakdown,
  type PricingStatus,
  type ReportData,
} from '@/lib/types'
import { sanitizeFilename, triggerBlobDownload } from '@/lib/export/aggregations'

const COLORS = {
  navy: [15, 23, 42] as [number, number, number],
  azure: [2, 132, 199] as [number, number, number],
  emerald: [5, 150, 105] as [number, number, number],
  amber: [217, 119, 6] as [number, number, number],
  slate: [71, 85, 105] as [number, number, number],
  muted: [100, 116, 139] as [number, number, number],
  surface: [248, 250, 252] as [number, number, number],
  border: [226, 232, 240] as [number, number, number],
  white: [255, 255, 255] as [number, number, number],
}

function statusLabel(status: PricingStatus): string {
  switch (status) {
    case 'exact':
      return 'Exact List'
    case 'monitor_estimated':
      return 'Monitor Est.'
    case 'assumption_estimated':
      return 'Assumed'
    case 'manual_override':
      return 'Override'
    case 'free':
      return 'Free'
    case 'unmapped':
      return 'Needs Review'
    case 'pending':
      return 'Pending'
  }
}

function drawHorizontalBarChart(
  doc: jsPDF,
  title: string,
  items: GroupBreakdown[],
  currencyCode: string,
  x: number,
  y: number,
  width: number
): number {
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(11)
  doc.setTextColor(...COLORS.navy)
  doc.text(title, x, y)

  const topItems = items.filter((i) => i.monthlyPayg > 0).slice(0, 7)
  if (topItems.length === 0) {
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(9)
    doc.setTextColor(...COLORS.muted)
    doc.text('No billable items in this breakdown.', x, y + 8)
    return y + 18
  }

  const maxVal = Math.max(...topItems.map((i) => i.monthlyPayg), 1)
  const labelW = 46
  const valueW = 28
  const barAreaW = Math.max(20, width - labelW - valueW - 4)
  let curY = y + 7

  for (const item of topItems) {
    const truncated =
      item.label.length > 23 ? `${item.label.slice(0, 21)}..` : item.label

    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8.5)
    doc.setTextColor(...COLORS.slate)
    doc.text(truncated, x, curY + 3.5)

    // Track background
    doc.setFillColor(...COLORS.surface)
    doc.setDrawColor(...COLORS.border)
    doc.rect(x + labelW, curY, barAreaW, 4.5, 'FD')

    // Filled bar
    const fillW = Math.max(1.5, (item.monthlyPayg / maxVal) * barAreaW)
    doc.setFillColor(...COLORS.azure)
    doc.rect(x + labelW, curY, fillW, 4.5, 'F')

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(8.5)
    doc.setTextColor(...COLORS.navy)
    doc.text(
      formatCurrency(item.monthlyPayg, currencyCode),
      x + width,
      curY + 3.5,
      { align: 'right' }
    )

    curY += 7.5
  }

  return curY + 4
}

export function generatePdfReportBlob(report: ReportData): Blob {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const currency = report.snapshot.currencyCode
  const reportDate = new Date(report.generatedAt).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })

  // =========================================================
  // PAGE 1: EXECUTIVE COVER PAGE (Portrait A4: 210 x 297 mm)
  // =========================================================
  doc.setFillColor(...COLORS.navy)
  doc.rect(0, 0, 210, 58, 'F')

  doc.setFillColor(...COLORS.azure)
  doc.rect(0, 58, 210, 2, 'F')

  // Optional logo on top right of banner
  if (
    report.branding.logoDataUrl &&
    report.branding.logoDataUrl.startsWith('data:image/')
  ) {
    try {
      const isPng = report.branding.logoDataUrl.includes('image/png')
      doc.addImage(
        report.branding.logoDataUrl,
        isPng ? 'PNG' : 'JPEG',
        162,
        12,
        34,
        18,
        undefined,
        'FAST'
      )
    } catch {
      // Ignore invalid image encoding in PDF
    }
  }

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9.5)
  doc.setTextColor(125, 211, 252)
  doc.text('POCKETCLOUD · PUBLIC RETAIL LIST-PRICE ASSESSMENT', 14, 18)

  doc.setFontSize(21)
  doc.setTextColor(...COLORS.white)
  doc.text('Cloud Infrastructure Cost Report', 14, 30)

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10.5)
  doc.setTextColor(203, 213, 225)
  doc.text(
    `Prepared for ${report.branding.customerName}  •  ${reportDate}`,
    14,
    42
  )
  doc.text(
    `Snapshot: ${report.snapshot.name}  •  Prepared by ${report.branding.preparedBy}`,
    14,
    49
  )

  // KPI Cards (2x2 Grid)
  const cards = [
    {
      title: 'Monthly PAYG List Price',
      value: formatCurrency(report.totals.monthlyPayg, currency),
      sub: `${formatCurrency(report.totals.annualPayg, currency)} annualized (12 mos)`,
      accent: COLORS.azure,
    },
    {
      title: '1-Yr Commitment Estimate',
      value: formatCurrency(report.totals.monthlyRi1y, currency),
      sub: `Saves ${formatCurrency(report.totals.savingsRi1yAnnual, currency)}/yr (${formatPercent(report.totals.savingsRi1yPercent)})`,
      accent: COLORS.emerald,
    },
    {
      title: '3-Yr Commitment Estimate',
      value: formatCurrency(report.totals.monthlyRi3y, currency),
      sub: `Saves ${formatCurrency(report.totals.savingsRi3yAnnual, currency)}/yr (${formatPercent(report.totals.savingsRi3yPercent)})`,
      accent: COLORS.emerald,
    },
    {
      title: 'Deployed Estate Scope',
      value: `${report.snapshot.resourceCount} Resources`,
      sub: `${report.snapshot.subscriptionCount} Subscription(s) • ${report.byResourceGroup.length} Resource Group(s)`,
      accent: COLORS.navy,
    },
  ]

  let cardY = 72
  const cardW = 88
  const cardH = 30
  cards.forEach((c, idx) => {
    const col = idx % 2
    const row = Math.floor(idx / 2)
    const cx = 14 + col * (cardW + 6)
    const cy = cardY + row * (cardH + 6)

    doc.setFillColor(...COLORS.surface)
    doc.setDrawColor(...COLORS.border)
    doc.roundedRect(cx, cy, cardW, cardH, 2, 2, 'FD')

    doc.setFillColor(...c.accent)
    doc.rect(cx, cy, 2.2, cardH, 'F')

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(8.5)
    doc.setTextColor(...COLORS.muted)
    doc.text(c.title.toUpperCase(), cx + 6, cy + 8)

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(16)
    doc.setTextColor(...COLORS.navy)
    doc.text(c.value, cx + 6, cy + 18)

    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8.5)
    doc.setTextColor(...COLORS.slate)
    doc.text(c.sub, cx + 6, cy + 25)
  })

  // Pricing Coverage Summary Box
  const covY = 148
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(11)
  doc.setTextColor(...COLORS.navy)
  doc.text('Pricing Methodology & Coverage Summary', 14, covY)

  autoTable(doc, {
    startY: covY + 4,
    margin: { left: 14, right: 14 },
    theme: 'grid',
    styles: { fontSize: 8.5, cellPadding: 2.8, textColor: COLORS.slate },
    headStyles: { fillColor: COLORS.navy, textColor: COLORS.white, fontStyle: 'bold' },
    head: [['Parameter', 'Value', 'Pricing Confidence Tier', 'Resource Count']],
    body: [
      ['Currency', currency, 'Exact Provisioned SKU Match', String(report.coverage.exact)],
      ['Monthly Runtime Basis', `${report.snapshot.hoursPerMonth} hours / month`, 'Azure Monitor Metered Usage', String(report.coverage.monitorEstimated)],
      ['Capture Source', report.snapshot.source.replace('_', ' ').toUpperCase(), 'Assumption / Manual Override', String(report.coverage.assumptionEstimated + report.coverage.manualOverride)],
      ['Snapshot Captured', new Date(report.snapshot.createdAt).toLocaleString('en-US'), 'Free Structural / Needs Review', `${report.coverage.free} Free / ${report.coverage.unmapped} Review`],
    ],
  })

  // Executive Note / Disclaimer
  const noteY = 236
  doc.setFillColor(241, 245, 249)
  doc.setDrawColor(...COLORS.border)
  doc.roundedRect(14, noteY, 182, 40, 2, 2, 'FD')
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9.5)
  doc.setTextColor(...COLORS.navy)
  doc.text('Methodology & Reseller Reconciliation Note', 19, noteY + 8)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8.5)
  doc.setTextColor(...COLORS.slate)
  const disclaimerLines = doc.splitTextToSize(
    'This assessment establishes an auditable Microsoft Azure public list-price baseline using live Azure Retail Prices API rates (prices.azure.com) applied to the currently deployed infrastructure inventory. Pay-As-You-Go (PAYG) rates reflect standard retail pricing prior to any CSP reseller markup/discount, Enterprise Agreement (EA) concessions, or Azure Hybrid Benefit adjustments. Variable consumption meters (e.g., storage capacity, egress, Log Analytics ingestion) are flagged where estimated or awaiting Azure Monitor metrics.',
    172
  )
  doc.text(disclaimerLines, 19, noteY + 14.5)

  // =========================================================
  // PAGE 2: VISUAL BREAKDOWNS & SUMMARY TABLES (Portrait A4)
  // =========================================================
  doc.addPage('a4', 'portrait')
  let nextY = drawHorizontalBarChart(
    doc,
    'Monthly PAYG Spend by Service Category',
    report.byServiceCategory,
    currency,
    14,
    24,
    86
  )
  drawHorizontalBarChart(
    doc,
    'Monthly PAYG Spend by Resource Group',
    report.byResourceGroup,
    currency,
    110,
    24,
    86
  )

  const tableStartY = Math.max(nextY + 4, 96)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(11)
  doc.setTextColor(...COLORS.navy)
  doc.text('Spend Breakdown by Service Category', 14, tableStartY)

  autoTable(doc, {
    startY: tableStartY + 3,
    margin: { left: 14, right: 14 },
    theme: 'striped',
    styles: { fontSize: 8.5, cellPadding: 2.5 },
    headStyles: { fillColor: COLORS.navy, textColor: COLORS.white, fontStyle: 'bold' },
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right' },
    },
    head: [['Service Category', 'Resources', 'Share', 'PAYG / Mo', '1-Yr / Mo', '3-Yr / Mo', 'Annual PAYG']],
    body: report.byServiceCategory.map((g) => [
      g.label,
      String(g.resourceCount),
      formatPercent(g.percentOfPayg),
      formatCurrency(g.monthlyPayg, currency),
      formatCurrency(g.monthlyRi1y, currency),
      formatCurrency(g.monthlyRi3y, currency),
      formatCurrency(g.annualPayg, currency),
    ]),
    foot: [[
      'TOTAL',
      String(report.snapshot.resourceCount),
      '100.0%',
      formatCurrency(report.totals.monthlyPayg, currency),
      formatCurrency(report.totals.monthlyRi1y, currency),
      formatCurrency(report.totals.monthlyRi3y, currency),
      formatCurrency(report.totals.annualPayg, currency),
    ]],
    footStyles: { fillColor: COLORS.surface, textColor: COLORS.navy, fontStyle: 'bold' },
  })

  // Resource Group Summary Table (starts right below or new page automatically)
  const afterServiceY =
    ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 180) + 10
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(11)
  doc.setTextColor(...COLORS.navy)
  doc.text('Spend Breakdown by Resource Group', 14, afterServiceY)

  autoTable(doc, {
    startY: afterServiceY + 3,
    margin: { left: 14, right: 14 },
    theme: 'striped',
    styles: { fontSize: 8.5, cellPadding: 2.5 },
    headStyles: { fillColor: COLORS.navy, textColor: COLORS.white, fontStyle: 'bold' },
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right' },
    },
    head: [['Resource Group', 'Resources', 'Share', 'PAYG / Mo', '1-Yr / Mo', '3-Yr / Mo', 'Annual PAYG']],
    body: report.byResourceGroup.map((g) => [
      g.label,
      String(g.resourceCount),
      formatPercent(g.percentOfPayg),
      formatCurrency(g.monthlyPayg, currency),
      formatCurrency(g.monthlyRi1y, currency),
      formatCurrency(g.monthlyRi3y, currency),
      formatCurrency(g.annualPayg, currency),
    ]),
  })

  // =========================================================
  // PAGE 3+: ITEMIZED RESOURCE SCHEDULE (Landscape A4: 297 x 210 mm)
  // =========================================================
  doc.addPage('a4', 'landscape')
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(12)
  doc.setTextColor(...COLORS.navy)
  doc.text('Itemized Resource List-Price Schedule', 14, 22)

  autoTable(doc, {
    startY: 26,
    margin: { left: 14, right: 14, top: 22, bottom: 16 },
    theme: 'striped',
    styles: { fontSize: 7.5, cellPadding: 2, overflow: 'linebreak' },
    headStyles: { fillColor: COLORS.navy, textColor: COLORS.white, fontStyle: 'bold' },
    columnStyles: {
      0: { cellWidth: 34 },
      1: { cellWidth: 24 },
      2: { cellWidth: 24 },
      3: { cellWidth: 24 },
      4: { cellWidth: 16 },
      5: { cellWidth: 41 },
      6: { halign: 'right', cellWidth: 21 },
      7: { halign: 'right', cellWidth: 21 },
      8: { halign: 'right', cellWidth: 21 },
      9: { halign: 'right', cellWidth: 23 },
      10: { cellWidth: 20 },
    },
    head: [[
      'Resource Name',
      'Resource Group',
      'Service',
      'SKU',
      'Region',
      'Pricing Basis',
      'PAYG / Mo',
      '1-Yr / Mo',
      '3-Yr / Mo',
      'Annual PAYG',
      'Status',
    ]],
    body: report.resources.map((r) => [
      r.name,
      r.resourceGroup,
      r.serviceCategory,
      r.skuName || r.skuTier || '—',
      r.location,
      r.pricingBasis || '—',
      formatCurrency(r.monthlyPayg, currency),
      formatCurrency(r.monthlyRi1y, currency),
      formatCurrency(r.monthlyRi3y, currency),
      formatCurrency(r.monthlyPayg * 12, currency),
      statusLabel(r.pricingStatus),
    ]),
    foot: [[
      `GRAND TOTAL (${report.resources.length} resources)`,
      '',
      '',
      '',
      '',
      '',
      formatCurrency(report.totals.monthlyPayg, currency),
      formatCurrency(report.totals.monthlyRi1y, currency),
      formatCurrency(report.totals.monthlyRi3y, currency),
      formatCurrency(report.totals.annualPayg, currency),
      '',
    ]],
    footStyles: { fillColor: COLORS.surface, textColor: COLORS.navy, fontStyle: 'bold' },
  })

  // =========================================================
  // FINAL APPENDIX: ASSUMPTIONS & ITEMS REQUIRING REVIEW
  // =========================================================
  if (report.needsReviewResources.length > 0) {
    doc.addPage('a4', 'landscape')
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(12)
    doc.setTextColor(...COLORS.navy)
    doc.text(
      'Appendix: Consumption Assumptions, Overrides & Items Requiring Review',
      14,
      22
    )

    autoTable(doc, {
      startY: 26,
      margin: { left: 14, right: 14, top: 22, bottom: 16 },
      theme: 'grid',
      styles: { fontSize: 8, cellPadding: 2.3 },
      headStyles: { fillColor: COLORS.navy, textColor: COLORS.white, fontStyle: 'bold' },
      columnStyles: {
        4: { halign: 'right' },
      },
      head: [['Resource Name', 'Type', 'Resource Group', 'Status', 'PAYG / Mo', 'Notes / Basis']],
      body: report.needsReviewResources.map((r) => [
        r.name,
        r.resourceType,
        r.resourceGroup,
        statusLabel(r.pricingStatus),
        formatCurrency(r.monthlyPayg, currency),
        r.overrideNotes || r.pricingBasis || 'Review required',
      ]),
    })
  }

  // Running Header & Footer across pages 2..N
  const totalPages = doc.getNumberOfPages()
  for (let p = 2; p <= totalPages; p++) {
    doc.setPage(p)
    const pageW = doc.internal.pageSize.getWidth()
    const pageH = doc.internal.pageSize.getHeight()

    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8)
    doc.setTextColor(...COLORS.muted)
    doc.text(
      `${report.branding.customerName} — PocketCloud Cost Assessment (${report.snapshot.name})`,
      14,
      11
    )
    doc.text(`Currency: ${currency}`, pageW - 14, 11, { align: 'right' })

    doc.setDrawColor(...COLORS.border)
    doc.line(14, 13.5, pageW - 14, 13.5)
    doc.line(14, pageH - 12, pageW - 14, pageH - 12)

    doc.text(
      `Prepared by ${report.branding.preparedBy}  •  Generated with PocketCloud`,
      14,
      pageH - 7
    )
    doc.text(`Page ${p} of ${totalPages}`, pageW - 14, pageH - 7, {
      align: 'right',
    })
  }

  return doc.output('blob')
}

export function downloadPdfReport(report: ReportData): void {
  const blob = generatePdfReportBlob(report)
  const file = `${sanitizeFilename(report.branding.customerName)}-${sanitizeFilename(report.snapshot.name)}.pdf`
  triggerBlobDownload(blob, file)
}
