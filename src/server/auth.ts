import { env } from 'cloudflare:workers'
import { getRequest, getRequestHeaders } from '@tanstack/react-start/server'
import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { tanstackStartCookies } from 'better-auth/tanstack-start'
import { getDb } from '@/server/db/client'
import * as schema from '@/server/db/schema'
import { sendPasswordResetEmail } from '@/server/email'

export interface AuthUser {
  id: string
  name: string
  email: string
  image: string | null
}

export interface SessionInfo {
  authenticated: boolean
  user: AuthUser | null
  oauthProviders: {
    google: boolean
    microsoft: boolean
  }
}

export function getEncryptionKey(): string {
  return (
    env.DATA_ENCRYPTION_KEY?.trim() ||
    env.BETTER_AUTH_SECRET?.trim() ||
    'pocketcloud-dev-encryption-key-change-me'
  )
}

export function getConfiguredOAuthProviders(): {
  google: boolean
  microsoft: boolean
} {
  return {
    google: Boolean(
      env.GOOGLE_CLIENT_ID?.trim() && env.GOOGLE_CLIENT_SECRET?.trim()
    ),
    microsoft: Boolean(
      env.MICROSOFT_CLIENT_ID?.trim() && env.MICROSOFT_CLIENT_SECRET?.trim()
    ),
  }
}

export function resolveAppBaseUrl(request?: Request): string {
  if (request) {
    try {
      const origin = new URL(request.url).origin
      if (
        origin.startsWith('http://localhost:') ||
        origin.startsWith('http://127.0.0.1:')
      ) {
        return origin
      }
      return env.BETTER_AUTH_URL?.trim() || origin
    } catch {
      // fall through
    }
  }
  return env.BETTER_AUTH_URL?.trim() || 'https://pocketcloud.builtbyvets.app'
}

export function createAuth(request?: Request) {
  const baseURL = resolveAppBaseUrl(request)
  const trustedOrigins = Array.from(
    new Set([
      baseURL,
      'https://pocketcloud.builtbyvets.app',
      'http://localhost:5173',
      'http://127.0.0.1:5173',
      'http://localhost:3000',
    ])
  )

  const providers = getConfiguredOAuthProviders()
  const socialProviders: {
    google?: { clientId: string; clientSecret: string }
    microsoft?: {
      clientId: string
      clientSecret: string
      tenantId: string
      prompt: 'select_account'
    }
  } = {}

  if (providers.google) {
    socialProviders.google = {
      clientId: env.GOOGLE_CLIENT_ID!.trim(),
      clientSecret: env.GOOGLE_CLIENT_SECRET!.trim(),
    }
  }

  if (providers.microsoft) {
    socialProviders.microsoft = {
      clientId: env.MICROSOFT_CLIENT_ID!.trim(),
      clientSecret: env.MICROSOFT_CLIENT_SECRET!.trim(),
      tenantId: env.MICROSOFT_TENANT_ID?.trim() || 'common',
      prompt: 'select_account',
    }
  }

  return betterAuth({
    appName: env.APP_NAME?.trim() || 'PocketCloud',
    database: drizzleAdapter(getDb(), {
      provider: 'sqlite',
      schema,
    }),
    secret:
      env.BETTER_AUTH_SECRET?.trim() ||
      'pocketcloud-dev-better-auth-secret-32chars',
    baseURL,
    trustedOrigins,
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: false,
      sendResetPassword: async ({ user, url }) => {
        await sendPasswordResetEmail({
          to: user.email,
          userName: user.name,
          resetUrl: url,
        })
      },
    },
    socialProviders,
    account: {
      accountLinking: {
        enabled: true,
        trustedProviders: ['google', 'microsoft'],
      },
    },
    advanced: {
      ipAddress: {
        ipAddressHeaders: ['cf-connecting-ip'],
      },
    },
    plugins: [tanstackStartCookies()],
  })
}

export async function getCurrentSession(): Promise<SessionInfo> {
  const oauthProviders = getConfiguredOAuthProviders()
  let req: Request | undefined
  try {
    req = getRequest()
  } catch {
    req = undefined
  }

  const auth = createAuth(req)
  const result = await auth.api.getSession({
    headers: getRequestHeaders(),
  })

  if (!result?.user) {
    return {
      authenticated: false,
      user: null,
      oauthProviders,
    }
  }

  return {
    authenticated: true,
    user: {
      id: result.user.id,
      name: result.user.name,
      email: result.user.email,
      image: result.user.image ?? null,
    },
    oauthProviders,
  }
}

export async function requireAuth(): Promise<{ user: AuthUser }> {
  const session = await getCurrentSession()
  if (!session.authenticated || !session.user) {
    throw new Error('UNAUTHORIZED: Please sign in to access PocketCloud.')
  }
  return { user: session.user }
}
