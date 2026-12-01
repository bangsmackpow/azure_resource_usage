import { Link, useNavigate, useRouterState } from '@tanstack/react-router'
import {
  LayoutDashboard,
  Table2,
  UploadCloud,
  History,
  Settings,
  Cloud,
  LogOut,
  ShieldCheck,
} from 'lucide-react'
import type { ReactNode } from 'react'
import { logoutFn } from '@/server/fns/auth'
import type { SessionInfo } from '@/server/auth'

interface AppShellProps {
  session: SessionInfo
  customerName?: string
  children: ReactNode
}

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/inventory', label: 'Inventory & Pricing', icon: Table2 },
  { to: '/import', label: 'Capture / Import', icon: UploadCloud },
  { to: '/snapshots', label: 'Snapshot History', icon: History },
  { to: '/settings', label: 'Settings & Branding', icon: Settings },
] as const

export function AppShell({ session, customerName, children }: AppShellProps) {
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const navigate = useNavigate()

  const handleLogout = async () => {
    await logoutFn()
    await navigate({ to: '/login' })
  }

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-slate-900 text-slate-100 md:flex">
        <div className="flex items-center gap-2.5 border-b border-slate-800 px-5 py-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-600 text-white shadow-sm">
            <Cloud className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold tracking-tight text-white">
              Azure Cost Estimator
            </div>
            <div className="truncate text-[11px] text-slate-400">
              {customerName || 'Single-Tenant Workspace'}
            </div>
          </div>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-4">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon
            const active =
              item.to === '/'
                ? pathname === '/'
                : pathname.startsWith(item.to)
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition ${
                  active
                    ? 'bg-sky-600 text-white shadow-sm'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {item.label}
              </Link>
            )
          })}
        </nav>

        <div className="border-t border-slate-800 p-4 text-xs text-slate-400">
          <div className="flex items-center gap-1.5 text-slate-300">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            <span className="truncate">
              {session.authMode === 'cloudflare_access'
                ? session.userEmail
                : session.authMode === 'open_dev'
                  ? 'Local Dev Mode'
                  : 'Single-Tenant Session'}
            </span>
          </div>
          {session.authMode === 'password' ? (
            <button
              type="button"
              onClick={handleLogout}
              className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          ) : null}
        </div>
      </aside>

      {/* Mobile Top Nav */}
      <div className="flex flex-1 flex-col min-w-0">
        <header className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 md:hidden">
          <div className="flex items-center gap-2 font-semibold text-slate-900">
            <Cloud className="h-5 w-5 text-sky-600" />
            <span>Azure Cost Estimator</span>
          </div>
          <div className="flex items-center gap-2 text-xs">
            {NAV_ITEMS.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className={`rounded-md px-2 py-1 font-medium ${
                  pathname === item.to
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {item.label.split(' ')[0]}
              </Link>
            ))}
          </div>
        </header>

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">{children}</main>
      </div>
    </div>
  )
}
