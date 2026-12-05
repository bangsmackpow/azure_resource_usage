import { env } from 'cloudflare:workers'
import { drizzle, type DrizzleD1Database } from 'drizzle-orm/d1'
import * as schema from '@/server/db/schema'

export type AppDb = DrizzleD1Database<typeof schema>

export function getD1(): D1Database {
  if (!env?.DB) {
    throw new Error('Cloudflare D1 binding "DB" is not configured')
  }
  return env.DB
}

export function createDb(d1: D1Database): AppDb {
  return drizzle(d1, { schema })
}

export function getDb(): AppDb {
  return createDb(getD1())
}
