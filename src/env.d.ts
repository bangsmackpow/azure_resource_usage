/// <reference types="@cloudflare/workers-types" />

declare global {
  namespace Cloudflare {
    interface Env {
      DB: D1Database
      EMAIL?: SendEmail
      BETTER_AUTH_SECRET?: string
      BETTER_AUTH_URL?: string
      DATA_ENCRYPTION_KEY?: string
      EMAIL_FROM?: string
      GOOGLE_CLIENT_ID?: string
      GOOGLE_CLIENT_SECRET?: string
      MICROSOFT_CLIENT_ID?: string
      MICROSOFT_CLIENT_SECRET?: string
      MICROSOFT_TENANT_ID?: string
      APP_NAME?: string
      DEFAULT_CURRENCY?: string
    }
  }
}

export {}
