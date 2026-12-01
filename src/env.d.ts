/// <reference types="@cloudflare/workers-types" />

declare global {
  namespace Cloudflare {
    interface Env {
      DB: D1Database
      APP_PASSWORD?: string
      SESSION_SECRET?: string
      APP_NAME?: string
      DEFAULT_CURRENCY?: string
      AZURE_TENANT_ID?: string
      AZURE_CLIENT_ID?: string
      AZURE_CLIENT_SECRET?: string
      AZURE_SUBSCRIPTION_IDS?: string
    }
  }
}

export {}
