import ExcelJS from 'exceljs'
import type { PricingStatus, ReportData } from '@/lib/types'
import { sanitizeFilename, triggerBlobDownload } from '@/lib/export/aggregations'

function currencyNumFmt(currencyCode: string): string {
  switch (currencyCode) {
    case 'EUR':
      return '€#,##0.00'
    case 'GBP':
      return '£#,##0.00'
    case 'JPY':
      return '¥#,##0'
    case 'CHF':
      return '"CHF "#,##0.00'
    default:
      return '$#,##0.00'
  }
}

function statusDisplay(status: PricingStatus): string {
  switch (status) {
    case 'exact':
      return 'Exact List Price'
    case 'monitor_estimated':
      return 'Azure Monitor Estimated'
    case 'assumption_estimated':
      return 'Consumption Assumption'
    case 'manual_override':
      return 'Manual Override'
    case 'free':
      return 'Free / Structural'
    case 'unmapped':
      return 'Needs Review'
    case 'pending':
      return 'Pending'
  }
}

function styleHeaderRow(row: ExcelJS.Row, colCount: number): void {
  row.height = 24
  for (let c = 1; c <= colCount; c++) {
    const cell = row.getCell(c)
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 }
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF0F172A' },
    }
    cell.alignment = { vertical: 'middle', horizontal: c >= 8 ? 'right' : 'left' }
    cell.border = {
      bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    }
  }
}

export async function generateExcelReportBuffer(
  report: ReportData
): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook()
  wb.creator = report.branding.preparedBy
  wb.created = new Date(report.generatedAt)

  const numFmt = currencyNumFmt(report.snapshot.currencyCode)
  const itemCount = report.resources.length
  const firstItemRow = 2
  const lastItemRow = Math.max(firstItemRow, firstItemRow + itemCount - 1)

  // =====================================================
  // SHEET 1: EXECUTIVE SUMMARY
  // =====================================================
  const summaryWs = wb.addWorksheet('Executive Summary', {
    views: [{ showGridLines: true }],
  })
  summaryWs.columns = [
    { width: 32 },
    { width: 22 },
    { width: 22 },
    { width: 22 },
    { width: 34 },
  ]

  summaryWs.mergeCells('A1:E1')
  const banner = summaryWs.getCell('A1')
  banner.value = 'PocketCloud — Cloud Infrastructure List Price Cost Assessment'
  banner.font = { bold: true, size: 15, color: { argb: 'FFFFFFFF' } }
  banner.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF0F172A' },
  }
  banner.alignment = { vertical: 'middle', indent: 1 }
  summaryWs.getRow(1).height = 34

  const metaRows: Array<[string, string | number]> = [
    ['Customer Organization', report.branding.customerName],
    ['Prepared By', report.branding.preparedBy],
    ['Snapshot Name', report.snapshot.name],
    ['Capture Source', report.snapshot.source.replace('_', ' ').toUpperCase()],
    ['Currency & Basis', `${report.snapshot.currencyCode} (${report.snapshot.hoursPerMonth} hrs/mo)`],
    ['Report Generated', new Date(report.generatedAt).toLocaleString('en-US')],
  ]

  metaRows.forEach(([label, val], idx) => {
    const r = summaryWs.getRow(3 + idx)
    r.getCell(1).value = label
    r.getCell(1).font = { bold: true, color: { argb: 'FF475569' } }
    r.getCell(2).value = val
  })

  // KPI Summary Table referencing 'Itemized Inventory'
  const kpiHeader = summaryWs.getRow(10)
  kpiHeader.values = [
    'Commitment Tier',
    'Monthly Estimate',
    'Annualized (12 Mos)',
    'Annual Savings vs PAYG',
    'Savings %',
  ]
  styleHeaderRow(kpiHeader, 5)
  kpiHeader.getCell(2).alignment = { vertical: 'middle', horizontal: 'right' }
  kpiHeader.getCell(3).alignment = { vertical: 'middle', horizontal: 'right' }
  kpiHeader.getCell(4).alignment = { vertical: 'middle', horizontal: 'right' }
  kpiHeader.getCell(5).alignment = { vertical: 'middle', horizontal: 'right' }

  const paygRange = `'Itemized Inventory'!$L$${firstItemRow}:$L$${lastItemRow}`
  const ri1yRange = `'Itemized Inventory'!$M$${firstItemRow}:$M$${lastItemRow}`
  const ri3yRange = `'Itemized Inventory'!$N$${firstItemRow}:$N$${lastItemRow}`

  const rPayg = summaryWs.getRow(11)
  rPayg.values = [
    'Pay-As-You-Go (List Price)',
    { formula: itemCount > 0 ? `SUM(${paygRange})` : '0', result: report.totals.monthlyPayg },
    { formula: 'B11*12', result: report.totals.annualPayg },
    { formula: '0', result: 0 },
    { formula: '0', result: 0 },
  ]

  const r1y = summaryWs.getRow(12)
  r1y.values = [
    '1-Year Reserved / Savings Plan',
    { formula: itemCount > 0 ? `SUM(${ri1yRange})` : '0', result: report.totals.monthlyRi1y },
    { formula: 'B12*12', result: report.totals.annualRi1y },
    { formula: 'C11-C12', result: report.totals.savingsRi1yAnnual },
    { formula: 'IF(C11>0,D12/C11,0)', result: report.totals.savingsRi1yPercent / 100 },
  ]

  const r3y = summaryWs.getRow(13)
  r3y.values = [
    '3-Year Reserved / Savings Plan',
    { formula: itemCount > 0 ? `SUM(${ri3yRange})` : '0', result: report.totals.monthlyRi3y },
    { formula: 'B13*12', result: report.totals.annualRi3y },
    { formula: 'C11-C13', result: report.totals.savingsRi3yAnnual },
    { formula: 'IF(C11>0,D13/C11,0)', result: report.totals.savingsRi3yPercent / 100 },
  ]

  for (const row of [rPayg, r1y, r3y]) {
    row.getCell(1).font = { bold: true }
    row.getCell(2).numFmt = numFmt
    row.getCell(3).numFmt = numFmt
    row.getCell(4).numFmt = numFmt
    row.getCell(5).numFmt = '0.0%'
  }

  // Service Category live SUMIF block
  const catStart = 16
  const catHeader = summaryWs.getRow(catStart)
  catHeader.values = [
    'Service Category',
    'Resource Count',
    'Monthly PAYG',
    'Monthly 1-Yr',
    'Monthly 3-Yr',
  ]
  styleHeaderRow(catHeader, 5)
  for (let c = 2; c <= 5; c++) {
    catHeader.getCell(c).alignment = { vertical: 'middle', horizontal: 'right' }
  }

  const svcRange = `'Itemized Inventory'!$E$${firstItemRow}:$E$${lastItemRow}`
  report.byServiceCategory.forEach((cat, idx) => {
    const rowIdx = catStart + 1 + idx
    const row = summaryWs.getRow(rowIdx)
    row.values = [
      cat.label,
      { formula: itemCount > 0 ? `COUNTIF(${svcRange},A${rowIdx})` : '0', result: cat.resourceCount },
      { formula: itemCount > 0 ? `SUMIF(${svcRange},A${rowIdx},${paygRange})` : '0', result: cat.monthlyPayg },
      { formula: itemCount > 0 ? `SUMIF(${svcRange},A${rowIdx},${ri1yRange})` : '0', result: cat.monthlyRi1y },
      { formula: itemCount > 0 ? `SUMIF(${svcRange},A${rowIdx},${ri3yRange})` : '0', result: cat.monthlyRi3y },
    ]
    row.getCell(2).numFmt = '#,##0'
    row.getCell(3).numFmt = numFmt
    row.getCell(4).numFmt = numFmt
    row.getCell(5).numFmt = numFmt
  })

  // =====================================================
  // SHEET 2: BY RESOURCE GROUP
  // =====================================================
  const rgWs = wb.addWorksheet('By Resource Group', {
    views: [{ state: 'frozen', ySplit: 1 }],
  })
  rgWs.columns = [
    { width: 32 },
    { width: 16 },
    { width: 18 },
    { width: 18 },
    { width: 18 },
    { width: 20 },
  ]
  const rgHeader = rgWs.getRow(1)
  rgHeader.values = [
    'Resource Group',
    'Resources',
    'Monthly PAYG',
    'Monthly 1-Yr',
    'Monthly 3-Yr',
    'Annual PAYG',
  ]
  styleHeaderRow(rgHeader, 6)
  for (let c = 2; c <= 6; c++) {
    rgHeader.getCell(c).alignment = { vertical: 'middle', horizontal: 'right' }
  }

  const rgRange = `'Itemized Inventory'!$B$${firstItemRow}:$B$${lastItemRow}`
  report.byResourceGroup.forEach((rg, idx) => {
    const rowIdx = 2 + idx
    const r = rgWs.getRow(rowIdx)
    r.values = [
      rg.label,
      { formula: itemCount > 0 ? `COUNTIF(${rgRange},A${rowIdx})` : '0', result: rg.resourceCount },
      { formula: itemCount > 0 ? `SUMIF(${rgRange},A${rowIdx},${paygRange})` : '0', result: rg.monthlyPayg },
      { formula: itemCount > 0 ? `SUMIF(${rgRange},A${rowIdx},${ri1yRange})` : '0', result: rg.monthlyRi1y },
      { formula: itemCount > 0 ? `SUMIF(${rgRange},A${rowIdx},${ri3yRange})` : '0', result: rg.monthlyRi3y },
      { formula: `C${rowIdx}*12`, result: rg.annualPayg },
    ]
    r.getCell(2).numFmt = '#,##0'
    r.getCell(3).numFmt = numFmt
    r.getCell(4).numFmt = numFmt
    r.getCell(5).numFmt = numFmt
    r.getCell(6).numFmt = numFmt
  })

  // =====================================================
  // SHEET 3: BY SERVICE
  // =====================================================
  const svcWs = wb.addWorksheet('By Service', {
    views: [{ state: 'frozen', ySplit: 1 }],
  })
  svcWs.columns = [
    { width: 32 },
    { width: 16 },
    { width: 18 },
    { width: 18 },
    { width: 18 },
    { width: 20 },
  ]
  const svcHeader = svcWs.getRow(1)
  svcHeader.values = [
    'Service Category',
    'Resources',
    'Monthly PAYG',
    'Monthly 1-Yr',
    'Monthly 3-Yr',
    'Annual PAYG',
  ]
  styleHeaderRow(svcHeader, 6)
  for (let c = 2; c <= 6; c++) {
    svcHeader.getCell(c).alignment = { vertical: 'middle', horizontal: 'right' }
  }

  report.byServiceCategory.forEach((s, idx) => {
    const rowIdx = 2 + idx
    const r = svcWs.getRow(rowIdx)
    r.values = [
      s.label,
      { formula: itemCount > 0 ? `COUNTIF(${svcRange},A${rowIdx})` : '0', result: s.resourceCount },
      { formula: itemCount > 0 ? `SUMIF(${svcRange},A${rowIdx},${paygRange})` : '0', result: s.monthlyPayg },
      { formula: itemCount > 0 ? `SUMIF(${svcRange},A${rowIdx},${ri1yRange})` : '0', result: s.monthlyRi1y },
      { formula: itemCount > 0 ? `SUMIF(${svcRange},A${rowIdx},${ri3yRange})` : '0', result: s.monthlyRi3y },
      { formula: `C${rowIdx}*12`, result: s.annualPayg },
    ]
    r.getCell(2).numFmt = '#,##0'
    r.getCell(3).numFmt = numFmt
    r.getCell(4).numFmt = numFmt
    r.getCell(5).numFmt = numFmt
    r.getCell(6).numFmt = numFmt
  })

  // =====================================================
  // SHEET 4: ITEMIZED INVENTORY
  // =====================================================
  const invWs = wb.addWorksheet('Itemized Inventory', {
    views: [{ state: 'frozen', ySplit: 1 }],
  })
  invWs.columns = [
    { width: 28 }, // A Subscription
    { width: 24 }, // B Resource Group
    { width: 30 }, // C Resource Name
    { width: 34 }, // D ARM Type
    { width: 22 }, // E Service Category
    { width: 14 }, // F Region
    { width: 20 }, // G SKU
    { width: 22 }, // H Pricing Status
    { width: 28 }, // I Meter Name
    { width: 12 }, // J Quantity
    { width: 14 }, // K Unit Price
    { width: 16 }, // L Monthly PAYG
    { width: 16 }, // M Monthly 1-Yr
    { width: 16 }, // N Monthly 3-Yr
    { width: 18 }, // O Annual PAYG
    { width: 18 }, // P 1-Yr Annual Savings
    { width: 18 }, // Q 3-Yr Annual Savings
    { width: 46 }, // R Basis / Notes
    { width: 55 }, // S ARM ID
  ]

  const invHeader = invWs.getRow(1)
  invHeader.values = [
    'Subscription',
    'Resource Group',
    'Resource Name',
    'Resource Type',
    'Service Category',
    'Region',
    'SKU',
    'Pricing Status',
    'Meter Name',
    'Quantity',
    'Unit Price',
    'Monthly PAYG',
    'Monthly 1-Yr',
    'Monthly 3-Yr',
    'Annual PAYG',
    '1-Yr Annual Savings',
    '3-Yr Annual Savings',
    'Pricing Basis / Notes',
    'ARM Resource ID',
  ]
  styleHeaderRow(invHeader, 19)
  for (let c = 10; c <= 17; c++) {
    invHeader.getCell(c).alignment = { vertical: 'middle', horizontal: 'right' }
  }

  report.resources.forEach((res, idx) => {
    const rowNum = 2 + idx
    const row = invWs.getRow(rowNum)
    row.values = [
      res.subscriptionName || res.subscriptionId,
      res.resourceGroup,
      res.name,
      res.resourceType,
      res.serviceCategory,
      res.location,
      res.skuName || res.skuTier || '',
      statusDisplay(res.pricingStatus),
      res.meterName || '',
      res.quantity,
      res.unitPricePayg,
      res.monthlyPayg,
      res.monthlyRi1y,
      res.monthlyRi3y,
      { formula: `L${rowNum}*12`, result: res.monthlyPayg * 12 },
      { formula: `(L${rowNum}-M${rowNum})*12`, result: (res.monthlyPayg - res.monthlyRi1y) * 12 },
      { formula: `(L${rowNum}-N${rowNum})*12`, result: (res.monthlyPayg - res.monthlyRi3y) * 12 },
      res.overrideNotes || res.pricingBasis || '',
      res.armId,
    ]
    row.getCell(10).numFmt = '#,##0.00'
    row.getCell(11).numFmt = numFmt
    row.getCell(12).numFmt = numFmt
    row.getCell(13).numFmt = numFmt
    row.getCell(14).numFmt = numFmt
    row.getCell(15).numFmt = numFmt
    row.getCell(16).numFmt = numFmt
    row.getCell(17).numFmt = numFmt
  })

  if (itemCount > 0) {
    const totalRowIdx = lastItemRow + 1
    const totalRow = invWs.getRow(totalRowIdx)
    totalRow.values = [
      `TOTAL (${itemCount} resources)`,
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      { formula: `SUM(L2:L${lastItemRow})`, result: report.totals.monthlyPayg },
      { formula: `SUM(M2:M${lastItemRow})`, result: report.totals.monthlyRi1y },
      { formula: `SUM(N2:N${lastItemRow})`, result: report.totals.monthlyRi3y },
      { formula: `SUM(O2:O${lastItemRow})`, result: report.totals.annualPayg },
      { formula: `SUM(P2:P${lastItemRow})`, result: report.totals.savingsRi1yAnnual },
      { formula: `SUM(Q2:Q${lastItemRow})`, result: report.totals.savingsRi3yAnnual },
      '',
      '',
    ]
    for (let c = 1; c <= 19; c++) {
      const cell = totalRow.getCell(c)
      cell.font = { bold: true, color: { argb: 'FF0F172A' } }
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFF1F5F9' },
      }
      if (c >= 12 && c <= 17) cell.numFmt = numFmt
    }
    invWs.autoFilter = `A1:S${lastItemRow}`
  }

  // =====================================================
  // SHEET 5: NEEDS REVIEW
  // =====================================================
  const revWs = wb.addWorksheet('Needs Review', {
    views: [{ state: 'frozen', ySplit: 1 }],
  })
  revWs.columns = [
    { width: 28 },
    { width: 24 },
    { width: 32 },
    { width: 22 },
    { width: 16 },
    { width: 54 },
  ]
  const revHeader = revWs.getRow(1)
  revHeader.values = [
    'Resource Name',
    'Resource Group',
    'Resource Type',
    'Status',
    'Monthly PAYG',
    'Basis / Review Action Needed',
  ]
  styleHeaderRow(revHeader, 6)
  revHeader.getCell(5).alignment = { vertical: 'middle', horizontal: 'right' }

  report.needsReviewResources.forEach((res, idx) => {
    const r = revWs.getRow(2 + idx)
    r.values = [
      res.name,
      res.resourceGroup,
      res.resourceType,
      statusDisplay(res.pricingStatus),
      res.monthlyPayg,
      res.overrideNotes || res.pricingBasis || 'Manual verification needed',
    ]
    r.getCell(5).numFmt = numFmt
  })

  return wb.xlsx.writeBuffer()
}

export async function downloadExcelReport(report: ReportData): Promise<void> {
  const buffer = await generateExcelReportBuffer(report)
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
  const file = `${sanitizeFilename(report.branding.customerName)}-${sanitizeFilename(report.snapshot.name)}.xlsx`
  triggerBlobDownload(blob, file)
}
