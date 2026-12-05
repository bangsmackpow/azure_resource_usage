import { Link, useNavigate, useRouter, useRouterState } from '@tanstack/react-router'
import {
  LayoutDashboard,
  Table2,
  UploadCloud,
  History,
  Users,
  Settings,
  Cloud,
  LogOut,
  UserCircle2,
} from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { authClient } from '@/lib/auth-client'
import type { SessionInfo } from '@/server/auth'

interface AppShellProps {
  session: SessionInfo
  children: ReactNode
}

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/inventory', label: 'Inventory & Pricing', icon: Table2 },
  { to: '/import', label: 'Capture / Import', icon: UploadCloud },
  { to: '/snapshots', label: 'Snapshot History', icon: History },
  { to: '/teams', label: 'Teams', icon: Users },
  { to: '/settings', label: 'Settings & Branding', icon: Settings },
] as const

export function AppShell({ session, children }: AppShellProps) {
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const navigate = useNavigate()
  const router = useRouter()
  const [signingOut, setSigningOut] = useState(false)

  const handleLogout = async () => {
    setSigningOut(true)
    try {
      await authClient.signOut()
      await router.invalidate()
      await navigate({ to: '/login' })
    } finally {
      setSigningOut(false)
    }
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
              PocketCloud
            </div>
            <div className="truncate text-[11px] text-slate-400">
              Built by Vets · Cloud Inventory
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
          <div className="flex items-center gap-2 text-slate-200">
            <UserCircle2 className="h-5 w-5 shrink-0 text-sky-400" />
            <div className="min-w-0">
              <div className="truncate font-medium text-slate-100">
                {session.user?.name || 'PocketCloud User'}
              </div>
              <div className="truncate text-[11px] text-slate-400">
                {session.user?.email}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            disabled={signingOut}
            className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white disabled:opacity-50"
          >
            <LogOut className="h-3.5 w-3.5" />
            {signingOut ? 'Signing out...' : 'Sign Out'}
          </button>
        </div>
      </aside>

      {/* Mobile Top Nav */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-3 md:hidden">
          <div className="flex items-center gap-2 font-semibold text-slate-900">
            <Cloud className="h-5 w-5 text-sky-600" />
            <span>PocketCloud</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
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
            <button
              type="button"
              onClick={handleLogout}
              disabled={signingOut}
              className="rounded-md border border-slate-200 px-2 py-1 font-medium text-slate-600 hover:bg-slate-100"
            >
              Sign Out
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">{children}</main>
      </div>
    </div>
  )
}
