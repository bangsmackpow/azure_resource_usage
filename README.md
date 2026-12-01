# Azure Cost Estimator (TanStack Start + Cloudflare Workers + D1)

A single-tenant, Cloudflare-deployable reporting tool that captures a customer's deployed Azure infrastructure, enriches consumption resources with Azure Monitor metrics where available, applies official **Azure Public Retail List Prices** (Pay-As-You-Go + 1-Year & 3-Year Reserved Instance / Savings Plan comparisons), supports inline usage/price overrides, and exports executive **PDF**, **Excel (`.xlsx`)**, and **CSV** reports.

## Features

- **Dual Ingestion + Sample Estate**:
  - **Live Azure Sync**: Authenticates via a read-only Service Principal, queries Azure Resource Graph (`Microsoft.ResourceGraph/resources`) and enriches Storage/NAT/Firewall usage via Azure Monitor Metrics.
  - **Offline JSON / CSV Upload**: Import exports from `az graph query`, `az resource list`, or CSV.
  - **Built-in Sample Enterprise Estate**: 31-resource customer estate priced live against `prices.azure.com`.
- **Live Azure Retail Prices Engine**:
  - Queries `https://prices.azure.com/api/retail/prices?api-version=2023-01-01-preview` with 24-hour caching in Cloudflare D1.
  - Compares PAYG list prices against 1-Year and 3-Year Reservations & Savings Plans.
- **Interactive Overrides & Audit Trail**:
  - Filterable `@tanstack/react-table` grid with slide-over inspector to override consumption quantities or monthly prices with audit notes.
- **Client-Side Executive Deliverables**:
  - **PDF Report**: Executive cover page, KPI cards, vector spend charts, category/RG summaries, landscape itemized resource schedule, and Needs-Review appendix.
  - **Excel Workbook (`.xlsx`)**: 5 formatted worksheets (`Executive Summary`, `By Resource Group`, `By Service`, `Itemized Inventory`, `Needs Review`) with live Excel `SUM` / `SUMIF` / `COUNTIF` formulas.
  - **CSV Export**: Full UTF-8 BOM RFC-4180 export.

---

## Local Development

1. **Install dependencies**:
   ```bash
   npm install --legacy-peer-deps
   ```
2. **Create local environment variables**:
   ```bash
   cp .dev.vars.example .dev.vars
   ```
   Edit `.dev.vars` to set `APP_PASSWORD` and `SESSION_SECRET`.
3. **Apply local D1 database migrations**:
   ```bash
   npm run db:migrate:local
   ```
4. **Start the dev server**:
   ```bash
   npm run dev
   ```

---

## Cloudflare Workers + D1 Production Deployment

1. **Create the D1 database**:
   ```bash
   npx wrangler d1 create azure-usage-estimate-db
   ```
   Copy the returned `database_id` into `wrangler.jsonc`.
2. **Apply D1 migrations to remote**:
   ```bash
   npm run db:migrate:remote
   ```
3. **Set production secrets**:
   ```bash
   npx wrangler secret put APP_PASSWORD
   npx wrangler secret put SESSION_SECRET
   ```
4. **Build and deploy**:
   ```bash
   npm run deploy
   ```

### Optional: Cloudflare Access (Zero Trust)
If you place the deployed Workers URL behind **Cloudflare Access**, authenticated requests include the `CF-Access-Authenticated-User-Email` header. The application automatically trusts this header and signs you in seamlessly without showing the password screen.

---

## Creating a Read-Only Azure Service Principal

Run in Azure Cloud Shell (granting read-only inventory + Azure Monitor metrics access):
```bash
az ad sp create-for-rbac \
  --name "azure-cost-reporter-readonly" \
  --role Reader \
  --scopes /subscriptions/<SUBSCRIPTION_ID>
```
Enter the resulting `tenant`, `appId` (Client ID), and `password` (Client Secret) under **Settings & Branding** in the web UI. The Client Secret is encrypted with AES-GCM before being stored in D1.
