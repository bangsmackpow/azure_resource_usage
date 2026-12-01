import { env } from 'cloudflare:workers'
import {
  deleteCookie,
  getCookie,
  getRequestHeader,
  setCookie,
} from '@tanstack/react-start/server'
import {
  constantTimeStringCompare,
  decryptSecret,
  encryptSecret,
  signSessionToken,
  verifySessionToken,
} from '@/server/crypto'

export {
  constantTimeStringCompare,
  decryptSecret,
  encryptSecret,
  signSessionToken,
  verifySessionToken,
}

export const SESSION_COOKIE_NAME = 'aue_session'
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000 // 7 days

export interface SessionInfo {
  authenticated: boolean
  authMode: 'cloudflare_access' | 'password' | 'open_dev'
  userEmail: string | null
  passwordConfigured: boolean
}

export function getSessionSecret(): string {
  return (
    env.SESSION_SECRET ||
    env.APP_PASSWORD ||
    'azure-usage-estimate-fallback-session-secret'
  )
}

export async function getCurrentSession(): Promise<SessionInfo> {
  const cfEmail = getRequestHeader('cf-access-authenticated-user-email')
  if (cfEmail && cfEmail.trim().length > 0) {
    return {
      authenticated: true,
      authMode: 'cloudflare_access',
      userEmail: cfEmail.trim(),
      passwordConfigured: Boolean(env.APP_PASSWORD),
    }
  }

  const appPassword = env.APP_PASSWORD
  if (!appPassword) {
    return {
      authenticated: true,
      authMode: 'open_dev',
      userEmail: null,
      passwordConfigured: false,
    }
  }

  const cookieVal = getCookie(SESSION_COOKIE_NAME)
  const verified = await verifySessionToken(cookieVal, getSessionSecret())
  return {
    authenticated: Boolean(verified),
    authMode: 'password',
    userEmail: verified?.sub ?? null,
    passwordConfigured: true,
  }
}

export async function requireAuth(): Promise<SessionInfo> {
  const session = await getCurrentSession()
  if (!session.authenticated) {
    throw new Error('UNAUTHORIZED: Please sign in to access this workspace.')
  }
  return session
}

export async function loginWithPassword(password: string): Promise<boolean> {
  const expected = env.APP_PASSWORD
  if (!expected) {
    return true
  }
  const matches = await constantTimeStringCompare(password, expected)
  if (!matches) return false

  const token = await signSessionToken(
    { sub: 'admin', exp: Date.now() + SESSION_TTL_MS },
    getSessionSecret()
  )

  const proto = getRequestHeader('x-forwarded-proto')
  setCookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: proto === 'https',
    sameSite: 'lax',
    path: '/',
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  })
  return true
}

export function logoutSession(): void {
  deleteCookie(SESSION_COOKIE_NAME, { path: '/' })
}
