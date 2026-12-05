# PocketCloud (`pocketcloud.builtbyvets.app`)

**PocketCloud** — part of the **[Built by Vets](https://builtbyvets.app)** suite — is a free, multi-user cloud inventory and list-price cost reporting application built with **TanStack Start**, **Better Auth**, **Drizzle ORM**, **Cloudflare Workers**, **Cloudflare D1**, and **Cloudflare Email Sending**.

> Architecture & authorization design specification: [`docs/superpowers/specs/2026-12-04-pocketcloud-auth-teams-design.md`](docs/superpowers/specs/2026-12-04-pocketcloud-auth-teams-design.md)

---

## Features

- **User Accounts & Private Workspaces (Better Auth)**:
  - Open self-signup with Email + Password (including password reset via Cloudflare Email Sending), plus optional **Google** and **Microsoft** OAuth with trusted email account linking.
  - Each user has an isolated private workspace. Azure Service Principal credentials are encrypted at rest with AES-256-GCM in `user_settings` and remain strictly private to that user — never shared with teams.
- **Teams & Selective Report Sharing**:
  - Create teams, invite teammates by email (sent via Cloudflare Email Sending and surfaced in-app on `/teams`), and toggle visibility per snapshot (`Private` vs `Shared with <Team>`).
  - Teammates can view, export, re-price, and edit overrides/notes on shared snapshots; only the snapshot owner can rename, change sharing, or delete.
  - Leaving or being removed from a team keeps all snapshots you created privately in your own account.
- **Dual Ingestion + Sample Estate**:
  - **Live Azure Sync**: Authenticates via your private read-only Service Principal, queries Azure Resource Graph (`Microsoft.ResourceGraph/resources`), and enriches Storage/NAT/Firewall usage via Azure Monitor Metrics.
  - **Offline JSON / CSV Upload**: Import exports from `az graph query`, `az resource list`, or CSV.
  - **Built-in Sample Enterprise Estate**: 31-resource customer estate priced live against `prices.azure.com`.
- **Live Azure Retail Prices Engine**:
  - Queries `https://prices.azure.com/api/retail/prices?api-version=2023-01-01-preview` with 24-hour caching in Cloudflare D1.
  - Compares PAYG list prices against 1-Year and 3-Year Reservations & Savings Plans.
- **Generic-by-Default & Brandable Executive Deliverables**:
  - Exports default to **Generic PocketCloud** branding (`PocketCloud · Built by Vets`), with one-click switching to **My Branding** or **Team Branding** for **PDF**, **Excel (`.xlsx`)**, and **CSV** reports.

---

## Local Development

1. **Install dependencies**:
   ```bash
   npm install --legacy-peer-deps
   ```
   *(Repository `.npmrc` also sets `legacy-peer-deps=true`.)*
2. **Create local environment variables**:
   ```bash
   cp .dev.vars.example .dev.vars
   ```
   Edit `.dev.vars` to set `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL=http://localhost:5173`, `DATA_ENCRYPTION_KEY`, and any optional OAuth keys.
3. **Apply local D1 database migrations**:
   ```bash
   npm run db:migrate:local
   ```
   *(If you modify `src/server/db/schema.ts`, generate a new migration with `npm run db:generate`.)*
4. **Start the dev server**:
   ```bash
   npm run dev
   ```

### Verification Commands
```bash
npm run build      # Production Vite + Cloudflare Workers SSR bundle
npm run typecheck  # TypeScript check (tsc --noEmit)
npm test           # Vitest suite
```

---

## Cloudflare Workers + D1 Deployment (Git Integration)

Connect this repository in **Cloudflare Dashboard → Workers & Pages → Create → Workers → Import a repository**:

| Setting | Value |
|---|---|
| **Worker Name** | `pocketcloud` *(matches `wrangler.jsonc`)* |
| **Production Branch** | `main` |
| **Build Command** | `npm run build` |
| **Deploy Command** | `npx wrangler deploy` |
| **Build Variable** *(if needed)* | `NODE_VERSION=22` |

Add custom domain `pocketcloud.builtbyvets.app` under **`pocketcloud` → Settings → Domains & Routes**.

### 1. Remote D1 Database & Migrations
Apply the Drizzle migrations to remote D1:
```bash
npm run db:migrate:remote
```
> [!NOTE]
> **Reusing an older single-tenant D1 database?** If the target D1 database previously ran the legacy single-password schema (`0001_init.sql`), drop the legacy tables before running `npm run db:migrate:remote`:
> ```bash
> npx wrangler d1 execute azure-usage-estimate-db --remote --command "DROP TABLE IF EXISTS snapshot_resources; DROP TABLE IF EXISTS snapshots; DROP TABLE IF EXISTS settings; DROP TABLE IF EXISTS price_cache; DROP TABLE IF EXISTS d1_migrations;"
> npm run db:migrate:remote
> ```

### 2. Cloudflare Email Sending (Invites & Password Resets)
`wrangler.jsonc` binds Cloudflare Email Sending as `EMAIL` and defaults `EMAIL_FROM` to `PocketCloud <noreply@pocketcloud.builtbyvets.app>`. Onboard the sending domain before first use:
```bash
npx wrangler email sending enable pocketcloud.builtbyvets.app
```

### 3. Production Secrets
Set secrets in **Cloudflare Dashboard → `pocketcloud` → Settings → Variables and Secrets** or via Wrangler:
```bash
npx wrangler secret put BETTER_AUTH_SECRET
npx wrangler secret put DATA_ENCRYPTION_KEY

# Optional OAuth providers (buttons appear automatically on /login when configured):
npx wrangler secret put GOOGLE_CLIENT_ID
npx wrangler secret put GOOGLE_CLIENT_SECRET
npx wrangler secret put MICROSOFT_CLIENT_ID
npx wrangler secret put MICROSOFT_CLIENT_SECRET
# Optional: set to "organizations" to restrict Microsoft login to work/school tenants (defaults to "common")
# npx wrangler secret put MICROSOFT_TENANT_ID
```

---

## OAuth Provider Setup

### Google OAuth (Google Cloud Console)
1. Open **Google Cloud Console → APIs & Services → Credentials** and configure the **OAuth consent screen** as **External** with authorized domain `builtbyvets.app` and scopes `openid`, `email`, `profile` (publish to Production for public signups).
2. Click **+ Create Credentials → OAuth client ID** (**Web application**):
   - **Authorized JavaScript origins**:
     - `https://pocketcloud.builtbyvets.app`
     - `http://localhost:5173` *(local dev)*
   - **Authorized redirect URIs**:
     - `https://pocketcloud.builtbyvets.app/api/auth/callback/google`
     - `http://localhost:5173/api/auth/callback/google` *(local dev)*
3. Save the **Client ID** (`GOOGLE_CLIENT_ID`) and **Client Secret** (`GOOGLE_CLIENT_SECRET`).

### Microsoft OAuth (Microsoft Entra Admin Center)
1. Open **Microsoft Entra admin center → Identity → Applications → App registrations → New registration**.
2. Set **Supported account types** to **Accounts in any organizational directory and personal Microsoft accounts** (matches default `MICROSOFT_TENANT_ID=common`).
3. Under **Authentication → Web → Redirect URIs**, add:
   - `https://pocketcloud.builtbyvets.app/api/auth/callback/microsoft`
   - `http://localhost:5173/api/auth/callback/microsoft` *(local dev)*
4. Under **Certificates & secrets**, create a client secret and copy its **Value** (`MICROSOFT_CLIENT_SECRET`), plus **Application (client) ID** (`MICROSOFT_CLIENT_ID`) from **Overview**.
5. Under **Token configuration → + Add optional claim → ID**, check `email` and `verified_primary_email` so Better Auth receives a verified email claim for account linking, and ensure delegated Graph permissions `openid`, `profile`, `email`, and `User.Read` are present.

---

## Creating a Private Read-Only Azure Service Principal

Each user configures their own private Service Principal under **Settings & Personal Branding** (encrypted with AES-256-GCM in D1 and never shared with teammates):
```bash
az ad sp create-for-rbac \
  --name "pocketcloud-readonly" \
  --role Reader \
  --scopes /subscriptions/<SUBSCRIPTION_ID>
```
Enter the resulting `tenant`, `appId` (Client ID), and `password` (Client Secret) on `/settings`.
