import { useState } from 'react'
import {
  createFileRoute,
  Link,
  useNavigate,
  useRouter,
} from '@tanstack/react-router'
import { z } from 'zod'
import { AlertCircle, Cloud, Loader2, Lock, Mail, User } from 'lucide-react'
import { authClient } from '@/lib/auth-client'

const searchSchema = z.object({
  redirect: z.string().optional(),
})

export const Route = createFileRoute('/login')({
  validateSearch: searchSchema,
  component: LoginPage,
})

function sanitizeRedirectTarget(raw?: string): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) {
    return '/'
  }
  return raw
}

function LoginPage() {
  const { redirect: rawRedirect } = Route.useSearch()
  const { session } = Route.useRouteContext()
  const navigate = useNavigate()
  const router = useRouter()

  const redirectTarget = sanitizeRedirectTarget(rawRedirect)
  const [mode, setMode] = useState<'signin' | 'signup'>('signin')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [socialBusy, setSocialBusy] = useState<'google' | 'microsoft' | null>(
    null
  )

  const oauth = session.oauthProviders

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError(null)
    try {
      if (mode === 'signup') {
        const res = await authClient.signUp.email({
          name: name.trim(),
          email: email.trim(),
          password,
        })
        if (res.error) {
          setError(res.error.message || 'Could not create account')
          return
        }
      } else {
        const res = await authClient.signIn.email({
          email: email.trim(),
          password,
        })
        if (res.error) {
          setError(res.error.message || 'Invalid email or password')
          return
        }
      }

      await router.invalidate()
      await navigate({ to: redirectTarget })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed')
    } finally {
      setLoading(false)
    }
  }

  const handleSocial = async (provider: 'google' | 'microsoft') => {
    setSocialBusy(provider)
    setError(null)
    try {
      const res = await authClient.signIn.social({
        provider,
        callbackURL: redirectTarget,
      })
      if (res?.error) {
        setError(res.error.message || `Could not sign in with ${provider}`)
        setSocialBusy(null)
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : `Could not sign in with ${provider}`
      )
      setSocialBusy(null)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-900 px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-white p-8 shadow-2xl">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-600 text-white shadow-sm">
            <Cloud className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">PocketCloud</h1>
            <p className="text-xs text-slate-500">
              Built by Vets · Cloud Inventory &amp; Cost Reporting
            </p>
          </div>
        </div>

        {/* Sign In / Create Account Tabs */}
        <div className="mt-6 grid grid-cols-2 rounded-lg bg-slate-100 p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => {
              setMode('signin')
              setError(null)
            }}
            className={`rounded-md py-2 transition ${
              mode === 'signin'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('signup')
              setError(null)
            }}
            className={`rounded-md py-2 transition ${
              mode === 'signup'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Create Account
          </button>
        </div>

        {(oauth.google || oauth.microsoft) && (
          <div className="mt-5 space-y-2.5">
            {oauth.google ? (
              <button
                type="button"
                disabled={socialBusy !== null || loading}
                onClick={() => handleSocial('google')}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 transition hover:bg-slate-50 disabled:opacity-50"
              >
                {socialBusy === 'google' ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : null}
                Continue with Google
              </button>
            ) : null}
            {oauth.microsoft ? (
              <button
                type="button"
                disabled={socialBusy !== null || loading}
                onClick={() => handleSocial('microsoft')}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 transition hover:bg-slate-50 disabled:opacity-50"
              >
                {socialBusy === 'microsoft' ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : null}
                Continue with Microsoft
              </button>
            ) : null}
            <div className="relative py-2">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-slate-200" />
              </div>
              <div className="relative flex justify-center text-[11px] uppercase tracking-wider">
                <span className="bg-white px-2 text-slate-400">
                  Or with email
                </span>
              </div>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {mode === 'signup' ? (
            <div>
              <label
                htmlFor="name"
                className="block text-sm font-medium text-slate-700"
              >
                Full Name
              </label>
              <div className="relative mt-1.5">
                <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Alex Rivera"
                  className="w-full rounded-lg border border-slate-300 py-2.5 pl-10 pr-3 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                />
              </div>
            </div>
          ) : null}

          <div>
            <label
              htmlFor="email"
              className="block text-sm font-medium text-slate-700"
            >
              Work or Personal Email
            </label>
            <div className="relative mt-1.5">
              <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                className="w-full rounded-lg border border-slate-300 py-2.5 pl-10 pr-3 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label
                htmlFor="password"
                className="block text-sm font-medium text-slate-700"
              >
                Password
              </label>
              {mode === 'signin' ? (
                <Link
                  to="/forgot-password"
                  className="text-xs font-medium text-sky-600 hover:text-sky-700"
                >
                  Forgot password?
                </Link>
              ) : null}
            </div>
            <div className="relative mt-1.5">
              <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="password"
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={
                  mode === 'signup'
                    ? 'At least 8 characters'
                    : 'Enter your password'
                }
                className="w-full rounded-lg border border-slate-300 py-2.5 pl-10 pr-3 text-sm text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
              />
            </div>
          </div>

          {error ? (
            <div className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          ) : null}

          <button
            type="submit"
            disabled={loading || socialBusy !== null}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {loading
              ? mode === 'signup'
                ? 'Creating account...'
                : 'Signing in...'
              : mode === 'signup'
                ? 'Create Free Account'
                : 'Sign In'}
          </button>
        </form>

        <p className="mt-6 text-center text-xs text-slate-400">
          Free cloud inventory &amp; cost reporting on{' '}
          <span className="font-medium text-slate-500">
            pocketcloud.builtbyvets.app
          </span>
          . Your Azure credentials stay private to your account.
        </p>
      </div>
    </div>
  )
}
