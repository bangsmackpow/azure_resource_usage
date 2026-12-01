import { env } from 'cloudflare:workers'

export function getDb(): D1Database {
  if (!env?.DB) {
    throw new Error('Cloudflare D1 binding "DB" is not configured')
  }
  return env.DB
}

let initialized = false

export async function ensureDbInitialized(db: D1Database): Promise<void> {
  if (initialized) return
  try {
    await db
      .prepare(
        `INSERT OR IGNORE INTO settings (
          id, customer_name, prepared_by, currency_code, hours_per_month,
          azure_subscription_ids, updated_at
        ) VALUES ('default', 'Customer Organization', 'Cloud Advisory Practice', ?, 730, '[]', ?)`
      )
      .bind(env.DEFAULT_CURRENCY || 'USD', new Date().toISOString())
      .run()
    initialized = true
  } catch {
    // Allow callers to surface schema errors if migrations haven't run
  }
}
