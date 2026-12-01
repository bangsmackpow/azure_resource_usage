import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import {
  getCurrentSession,
  loginWithPassword,
  logoutSession,
} from '@/server/auth'

export const getSessionFn = createServerFn({ method: 'GET' }).handler(
  async () => {
    return getCurrentSession()
  }
)

export const loginFn = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      password: z.string().min(1, 'Password is required'),
    })
  )
  .handler(async ({ data }) => {
    const ok = await loginWithPassword(data.password)
    if (!ok) {
      return { ok: false as const, error: 'Invalid password' }
    }
    const session = await getCurrentSession()
    return { ok: true as const, session }
  })

export const logoutFn = createServerFn({ method: 'POST' }).handler(
  async () => {
    logoutSession()
    return { ok: true }
  }
)
