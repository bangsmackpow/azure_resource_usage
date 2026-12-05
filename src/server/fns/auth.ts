import { createServerFn } from '@tanstack/react-start'
import { getCurrentSession } from '@/server/auth'

export const getSessionFn = createServerFn({ method: 'GET' }).handler(
  async () => {
    return getCurrentSession()
  }
)
