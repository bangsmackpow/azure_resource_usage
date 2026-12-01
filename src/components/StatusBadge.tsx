import type { PricingStatus } from '@/lib/types'

const CONFIG: Record<
  PricingStatus,
  { label: string; className: string }
> = {
  exact: {
    label: 'Exact List',
    className: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  },
  monitor_estimated: {
    label: 'Monitor Est.',
    className: 'bg-sky-50 text-sky-700 ring-sky-600/20',
  },
  assumption_estimated: {
    label: 'Assumed',
    className: 'bg-amber-50 text-amber-700 ring-amber-600/20',
  },
  manual_override: {
    label: 'Override',
    className: 'bg-violet-50 text-violet-700 ring-violet-600/20',
  },
  free: {
    label: 'Free',
    className: 'bg-slate-100 text-slate-600 ring-slate-500/20',
  },
  unmapped: {
    label: 'Needs Review',
    className: 'bg-rose-50 text-rose-700 ring-rose-600/20',
  },
  pending: {
    label: 'Pending',
    className: 'bg-slate-100 text-slate-500 ring-slate-400/20',
  },
}

export function StatusBadge({ status }: { status: PricingStatus }) {
  const cfg = CONFIG[status] ?? CONFIG.pending
  return (
    <span
      className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${cfg.className}`}
    >
      {cfg.label}
    </span>
  )
}
