import { QueryClientProvider } from '@tanstack/react-query'
import {
  HeadContent,
  Outlet,
  Scripts,
  createRootRouteWithContext,
  redirect,
  useRouterState,
} from '@tanstack/react-router'
import type { RouterContext } from '@/router'
import { getSessionFn } from '@/server/fns/auth'
import { AppShell } from '@/components/AppShell'
import appCss from '@/styles/app.css?url'

export const Route = createRootRouteWithContext<RouterContext>()({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: 'Azure Cost Estimator — List-Price Reporting' },
    ],
    links: [{ rel: 'stylesheet', href: appCss }],
  }),
  beforeLoad: async ({ location }) => {
    const session = await getSessionFn()
    if (!session.authenticated && location.pathname !== '/login') {
      throw redirect({ to: '/login' })
    }
    if (session.authenticated && location.pathname === '/login') {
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
  const isLogin = pathname === '/login'

  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        <QueryClientProvider client={queryClient}>
          {isLogin || !session.authenticated ? (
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
