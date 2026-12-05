# PocketCloud — Multi-User Auth, Teams & Brandable Reports Design

**Date:** 2026-12-04  
**App:** PocketCloud (`pocketcloud.builtbyvets.app`), part of Built by Vets (`builtbyvets.app`)  
**Stack:** TanStack Start + Better Auth + Drizzle ORM + Cloudflare Workers + Cloudflare D1 + Cloudflare Email Sending

---

## 1. Overview & Goals

Transform the single-tenant Azure Cost Estimator into **PocketCloud**, a free multi-user cloud inventory and cost-reporting service for technology professionals:

- **Open Self-Signup:** Email/password plus Google and Microsoft OAuth via Better Auth. Old `APP_PASSWORD` and Cloudflare Access auth are removed cleanly.
- **Private Workspaces & Private Credentials:** Every signed-in user gets an isolated personal workspace. Azure Service Principal credentials are encrypted with AES-256-GCM in `user_settings` and are **never** shared with teammates.
- **Teams & Selective Sharing:** Users can create teams, belong to multiple teams, and invite teammates by email. Each snapshot defaults to private (`teamId = null`) and can be selectively shared with a team by its owner.
- **Multi-Cloud Ready:** Schema (`snapshots.cloud_provider = 'azure'`) and generic PocketCloud copy/reports are structured so AWS and other clouds can be added without breaking schema changes.
- **Generic-by-Default, Brandable Reports:** PDF, Excel (`.xlsx`), and CSV exports default to generic PocketCloud branding (`PocketCloud — Built by Vets`), with one-click switching to **Personal Branding** or **Team Branding**.

---

## 2. Architecture & Data Model (`src/server/db/schema.ts`)

### Better Auth Core Tables
- `user` (`id`, `name`, `email`, `emailVerified`, `image`, `createdAt`, `updatedAt`)
- `session` (`id`, `expiresAt`, `token`, `createdAt`, `updatedAt`, `ipAddress`, `userAgent`, `userId`)
- `account` (`id`, `accountId`, `providerId`, `userId`, `accessToken`, `refreshToken`, `idToken`, `accessTokenExpiresAt`, `refreshTokenExpiresAt`, `scope`, `password`, `createdAt`, `updatedAt`)
- `verification` (`id`, `identifier`, `value`, `expiresAt`, `createdAt`, `updatedAt`)

### Application Tables
- `user_settings` (`userId` PK FK -> `user.id` cascade): personal defaults (`currencyCode`, `hoursPerMonth`), personal branding (`customerName`, `preparedBy`, `logoDataUrl`), and private Azure SPN fields (`azureTenantId`, `azureClientId`, `azureClientSecretEnc`, `azureSubscriptionIds`).
- `teams` (`id`, `name`, `slug`, `createdByUserId`, `brandCustomerName`, `brandPreparedBy`, `brandLogoDataUrl`, `createdAt`, `updatedAt`).
- `team_members` (`id`, `teamId`, `userId`, `role`: `'owner' | 'admin' | 'member'`, `joinedAt`), unique index on `(teamId, userId)`.
- `team_invitations` (`id`, `teamId`, `email`, `role`: `'admin' | 'member'`, `invitedByUserId`, `token`, `status`: `'pending' | 'accepted' | 'declined' | 'revoked'`, `expiresAt`, `createdAt`).
- `snapshots` (existing fields + `ownerUserId` NOT NULL FK -> `user.id` cascade, `teamId` nullable FK -> `teams.id` `ON DELETE SET NULL`, `cloudProvider` default `'azure'`).
- `snapshot_resources` (existing fields + `overrideUpdatedByName`).
- `price_cache` (shared public Azure Retail Prices cache, keyed by `cacheKey`).

---

## 3. Authorization & Lifecycle Matrix

| Action | Snapshot Owner | Team Member (Non-Owner) | Non-Member |
|---|---|---|---|
| View / Export Snapshot | Yes | Yes (if shared with team) | No |
| Edit Resource Overrides & Notes / Re-price | Yes | Yes (if shared with team) | No |
| Rename / Share / Unshare / Delete Snapshot | Yes | No | No |
| View / Use Owner's Azure SPN Credentials | Yes | **Never** | **Never** |

### Team Lifecycle Rules
- **Invite by Email:** `owner` or `admin` can invite by email; sends transactional email via Cloudflare Email Sending (`env.EMAIL`) and also surfaces pending invites in-app on `/teams` for matching email addresses.
- **Accepting Invites:** Invited user accepts in-app (or via `/teams?accept=<token>`); email match is verified case-insensitively.
- **Leaving / Removing a Member:** Removes the `team_members` row and sets `snapshots.team_id = NULL` for snapshots owned by that user in that team — **everything the user created stays privately in their account**. Sole owners cannot leave without transferring ownership or deleting the team.
- **Deleting a Team:** `owner` only. `ON DELETE SET NULL` returns all shared snapshots to their respective owners' private spaces.

---

## 4. Transactional Email (Cloudflare Email Sending)

- Uses native Workers `send_email` binding (`env.EMAIL`) configured in `wrangler.jsonc` sending from `PocketCloud <noreply@pocketcloud.builtbyvets.app>` (`EMAIL_FROM`).
- Sends HTML + plain-text emails for:
  1. Team invitations (`/teams?accept=<token>`)
  2. Password resets (`/reset-password?token=...`)
- Gracefully logs action links in local dev when `env.EMAIL` is unavailable.

---

## 5. Authentication & OAuth

- Mounted at `/api/auth/$` via Better Auth with `drizzleAdapter(db, { provider: 'sqlite', schema })`, `tanstackStartCookies()`, and `ipAddressHeaders: ['cf-connecting-ip']`.
- Supports Email/Password (`requireEmailVerification: false`) + Google & Microsoft OAuth (enabled when `GOOGLE_CLIENT_ID`/`SECRET` and `MICROSOFT_CLIENT_ID`/`SECRET` are configured), with trusted email account linking enabled for `['google', 'microsoft']`.
- All routes except `/login`, `/forgot-password`, and `/reset-password` require an authenticated session.

---

## 6. Report Branding & UI Routes

- **Branding Selector on Export (`ExportToolbar`):**
  1. `Generic PocketCloud` (default): `PocketCloud — Cloud Inventory`, `PocketCloud · Built by Vets`, no custom logo.
  2. `My Branding`: user's saved personal branding from Settings.
  3. `Team: <Name>`: shared team branding from `/teams` (shown when viewing a team-shared snapshot or when the user belongs to teams with branding).
- **Routes:**
  - `/` — Dashboard (workspace scope filter `All / My Private / Team`, owner share dropdown, branding-aware export)
  - `/inventory` — Itemized Inventory & Pricing grid (with `overrideUpdatedByName` attribution)
  - `/import` — Capture / Import (Live Azure using *private* SPN, JSON/CSV upload, Sample estate + optional Visibility selector)
  - `/snapshots` — Snapshot History (scope filter, owner share/unshare, rename, delete)
  - `/teams` — Teams management, pending invitations, member management, Team Branding
  - `/settings` — Personal defaults, Personal Branding, Private Azure SPN credentials (no global price cache clear button)
  - `/login`, `/forgot-password`, `/reset-password` — PocketCloud authentication flows
