import { QueryClientProvider } from '@tanstack/react-query'
import {
  HeadContent,
  Outlet,
  Scripts,
  createRootRouteWithContext,
  redirect,
  useRouterState,
} from '@tanstack/react-router'
import { AppShell } from '@/components/AppShell'
import type { RouterContext } from '@/router'
import { getSessionFn } from '@/server/fns/auth'
import appCss from '@/styles/app.css?url'

const PUBLIC_PATHS = ['/login', '/forgot-password', '/reset-password']

export const Route = createRootRouteWithContext<RouterContext>()({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: 'PocketCloud — Cloud Inventory & Cost Reporting' },
    ],
    links: [{ rel: 'stylesheet', href: appCss }],
  }),
  beforeLoad: async ({ location }) => {
    const session = await getSessionFn()
    const isPublic = PUBLIC_PATHS.some((p) => location.pathname === p)

    if (!session.authenticated && !isPublic) {
      const target =
        location.pathname && location.pathname !== '/'
          ? `${location.pathname}${location.searchStr || ''}`
          : undefined
      throw redirect({
        to: '/login',
        search: target ? { redirect: target } : {},
      })
    }
    if (session.authenticated && isPublic) {
      throw redirect({ to: '/' })
    }
    return { session }
  },
  component: RootDocument,
})

function RootDocument() {
  const { queryClient } = Route.useRouteContext()
  const { session } = Route.useRouteContext()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const isPublic = PUBLIC_PATHS.some((p) => pathname === p)

  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        <QueryClientProvider client={queryClient}>
          {isPublic || !session.authenticated ? (
            <Outlet />
          ) : (
            <AppShell session={session}>
              <Outlet />
            </AppShell>
          )}
        </QueryClientProvider>
        <Scripts />
      </body>
    </html>
  )
}
