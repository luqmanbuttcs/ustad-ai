import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { AlertCircle, AlertTriangle, CheckCircle2, ClipboardList, PiggyBank, Search, Sparkles } from 'lucide-react'
import { getWoKpis, listAlerts, listMachines } from '../../api'
import type { MachineSummary, Status } from '../../api/types'
import { Card, EmptyState, ErrorState, Kpi, PageHeader, Skeleton, StatusBadge } from '../../components/ui'
import { cn, fmtTime, pct, STATUS_META } from '../../lib/utils'
import { useApp } from '../../store'

const LINES = ['All lines', 'Spinning', 'Weaving', 'Dyeing', 'Utilities']
const FILTERS: { key: Status | 'all'; label: string; icon?: typeof AlertCircle; color?: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'red', label: 'Critical', icon: AlertCircle, color: 'text-crit' },
  { key: 'yellow', label: 'Watch', icon: AlertTriangle, color: 'text-warn' },
  { key: 'green', label: 'Healthy', icon: CheckCircle2, color: 'text-ok' },
]

function MachineCard({ m, pulse }: { m: MachineSummary; pulse: boolean }) {
  const meta = STATUS_META[m.status]
  return (
    <Link
      to={`/machines/${m.id}`}
      className={cn(
        'flex flex-col gap-3 rounded-xl border bg-white p-4 transition hover:-translate-y-0.5 hover:shadow-[0_8px_24px_-4px_rgb(16_35_31/0.12)]',
        meta.ring,
        pulse && m.status === 'red' && 'pulse-once',
      )}
      aria-label={`${m.display_name}, ${meta.label}, risk ${pct(m.risk)}${m.component_name ? `, likely ${m.component_name}` : ''}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-display text-lg leading-tight font-semibold text-ink">{m.display_name}</p>
          <p className="text-[13px] text-muted">
            {m.model} · {m.line}
          </p>
        </div>
        <StatusBadge status={m.status} />
      </div>
      <div>
        <p className="text-xs font-medium text-muted">24h failure risk</p>
        <div className="flex items-center gap-3">
          <span className={cn('kpi text-3xl', meta.text)}>{pct(m.risk)}</span>
          <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-subtle" aria-hidden>
            <span className={cn('block h-full rounded-full', meta.bar)} style={{ width: `${Math.max(3, Math.round(m.risk * 100))}%` }} />
          </span>
        </div>
      </div>
      <div className="border-t border-line pt-2.5">
        <p className="text-[13px] font-semibold text-ink">{m.component_name ?? 'All subsystems nominal'}</p>
        {m.top_reason && m.status !== 'green' && <p className="mt-0.5 line-clamp-2 text-[13px] text-muted">{m.top_reason}</p>}
      </div>
      {m.open_work_order && (
        <span className="inline-flex items-center gap-1.5 self-start rounded-lg bg-surface-subtle px-2 py-1 font-mono text-xs font-semibold text-ink">
          <ClipboardList size={14} aria-hidden /> {m.open_work_order} open
        </span>
      )}
    </Link>
  )
}

function HealthyTile({ m }: { m: MachineSummary }) {
  return (
    <Link
      to={`/machines/${m.id}`}
      className="flex items-center justify-between gap-2 rounded-lg border border-line bg-white px-3 py-2 hover:border-brand"
      aria-label={`${m.display_name}, Healthy, risk ${pct(m.risk)}`}
    >
      <span className="font-display text-sm font-semibold text-ink">{m.display_name}</span>
      <span className="flex items-center gap-1 text-xs font-semibold text-ok tabular">
        <CheckCircle2 size={14} aria-hidden /> {pct(m.risk)}
      </span>
    </Link>
  )
}

function NeedsAttention({ machines }: { machines: MachineSummary[] }) {
  const reds = machines.filter((m) => m.status === 'red').slice(0, 6)
  return (
    <Card title="Needs attention now" action={<span className="rounded-full bg-crit-bg px-2 py-0.5 text-crit-text">{reds.length}</span>}>
      {reds.length === 0 ? (
        <p className="text-sm text-muted">No critical machines right now.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {reds.map((m) => (
            <li key={m.id} className="flex items-center gap-2 rounded-xl border border-line p-2.5">
              <Link to={`/machines/${m.id}`} className="min-w-0 flex-1">
                <p className="font-display font-semibold text-ink">
                  {m.display_name} <span className="text-sm text-crit">{pct(m.risk)}</span>
                </p>
                <p className="truncate text-[13px] text-muted">
                  {m.line} · {m.component_name ?? 'Unknown part'}
                </p>
              </Link>
              <Link
                to={`/assistant?machine=${m.id}`}
                className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg bg-brand px-3 text-sm font-semibold text-white hover:bg-brand-dark"
              >
                <Sparkles size={16} aria-hidden /> Ask Ustad
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

function LatestAlerts() {
  const alerts = useQuery({ queryKey: ['alerts'], queryFn: listAlerts })
  const items = (alerts.data?.items ?? []).filter((a) => a.channel !== 'log' || alerts.data?.items.every((x) => x.channel === 'log')).slice(0, 5)
  return (
    <Card title="Latest alerts">
      {items.length === 0 ? (
        <p className="text-sm text-muted">No alerts yet. Move the clock forward: when a machine turns critical, the alert shows here.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-line">
          {items.map((a) => (
            <li key={a.id} className="flex gap-2.5 py-2.5 first:pt-0">
              {a.delivered ? <AlertCircle size={18} className="mt-0.5 shrink-0 text-crit" aria-hidden /> : <AlertTriangle size={18} className="mt-0.5 shrink-0 text-warn" aria-hidden />}
              <div className="text-sm">
                <p className="font-medium text-ink">
                  M-{String(a.machine_id).padStart(3, '0')} turned critical · {a.channel}
                </p>
                <p className="text-[13px] text-muted">
                  {fmtTime(a.created_at)} {a.delivered ? '' : '· not delivered'}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

export function DashboardPage() {
  const q = useQuery({ queryKey: ['machines'], queryFn: listMachines, refetchInterval: 30_000 })
  const kpis = useQuery({ queryKey: ['wo-kpis'], queryFn: getWoKpis })
  const justChanged = useApp((s) => s.justChanged)
  const [status, setStatus] = useState<Status | 'all'>('all')
  const [line, setLine] = useState('All lines')
  const [search, setSearch] = useState('')
  const [withWo, setWithWo] = useState(false)

  const counts = useMemo(() => {
    const c = { red: 0, yellow: 0, green: 0 }
    q.data?.forEach((m) => c[m.status]++)
    return c
  }, [q.data])

  const shown = useMemo(
    () =>
      (q.data ?? []).filter(
        (m) =>
          (status === 'all' || m.status === status) &&
          (line === 'All lines' || m.line === line) &&
          (!withWo || m.open_work_order) &&
          (!search || m.display_name.toLowerCase().includes(search.toLowerCase()) || String(m.id) === search.replace(/\D/g, '')),
      ),
    [q.data, status, line, search, withWo],
  )

  // Only machines that need a look get a full card; healthy ones are compact tiles (or full cards when filtered).
  const atRisk = status === 'green' ? shown : shown.filter((m) => m.status !== 'green')
  const healthy = status === 'green' ? [] : shown.filter((m) => m.status === 'green')

  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />
  const n = (v: number) => (q.isLoading ? '…' : v)

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Plant health" subtitle={`${q.data?.length ?? 100} machines, next 24 hours`} />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <button type="button" onClick={() => setStatus(status === 'red' ? 'all' : 'red')} aria-pressed={status === 'red'} className={cn('rounded-xl text-left', status === 'red' && 'ring-2 ring-crit')}>
          <Kpi label="Critical" value={n(counts.red)} tone="crit" hint="High failure risk" badge={<StatusBadge status="red" label="Action" />} />
        </button>
        <button type="button" onClick={() => setStatus(status === 'yellow' ? 'all' : 'yellow')} aria-pressed={status === 'yellow'} className={cn('rounded-xl text-left', status === 'yellow' && 'ring-2 ring-warn')}>
          <Kpi label="Watch" value={n(counts.yellow)} tone="warn" hint="Early drift detected" badge={<StatusBadge status="yellow" label="Monitor" />} />
        </button>
        <button type="button" onClick={() => setStatus(status === 'green' ? 'all' : 'green')} aria-pressed={status === 'green'} className={cn('rounded-xl text-left', status === 'green' && 'ring-2 ring-ok')}>
          <Kpi label="Healthy" value={n(counts.green)} tone="ok" hint="Operating within baseline" badge={<StatusBadge status="green" label="Normal" />} />
        </button>
        <Kpi label="Open urgent work orders" value={kpis.data?.p1_open ?? '…'} hint={`${kpis.data?.auto_created ?? 0} raised automatically`} icon={<ClipboardList size={20} aria-hidden />} />
        <Kpi
          label="Est. downtime cost avoided"
          value={kpis.data ? `PKR ${(kpis.data.pkr_saved_est / 1_000_000).toFixed(1)}M` : '…'}
          hint="8 h stop avoided per AI-raised order"
          icon={<PiggyBank size={20} aria-hidden />}
        />
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-white p-3">
        <label className="relative min-w-52 flex-1 md:max-w-64">
          <span className="sr-only">Search machine</span>
          <Search size={18} className="absolute top-1/2 left-3 -translate-y-1/2 text-outline" aria-hidden />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search machine" className="min-h-10 w-full rounded-lg border border-line bg-white pr-3 pl-10 text-sm" />
        </label>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by status">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              aria-pressed={status === f.key}
              onClick={() => setStatus(f.key)}
              className={cn(
                'inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium',
                status === f.key ? 'border-brand bg-brand-soft text-brand-dark' : 'border-line bg-white text-ink hover:bg-paper',
              )}
            >
              {f.icon && <f.icon size={16} className={f.color} aria-hidden />} {f.label}
            </button>
          ))}
        </div>
        <label>
          <span className="sr-only">Production line</span>
          <select value={line} onChange={(e) => setLine(e.target.value)} className="min-h-10 rounded-lg border border-line bg-white px-3 text-sm">
            {LINES.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
        </label>
        <label className="flex min-h-10 items-center gap-2 px-1 text-sm text-ink">
          <input type="checkbox" checked={withWo} onChange={(e) => setWithWo(e.target.checked)} className="size-4 accent-brand" />
          Machines with open work orders
        </label>
        <span className="ml-auto text-[13px] text-muted">Sorted by risk, worst first</span>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_330px]">
        {q.isLoading ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {Array.from({ length: 12 }).map((_, i) => (
              <Skeleton key={i} className="h-52" />
            ))}
          </div>
        ) : shown.length === 0 ? (
          <EmptyState>No machines match these filters.</EmptyState>
        ) : (
          <div className="flex flex-col gap-4">
            {atRisk.length > 0 && (
              <div className="grid content-start gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                {atRisk.map((m) => (
                  <MachineCard key={m.id} m={m} pulse={justChanged.includes(m.id)} />
                ))}
              </div>
            )}
            {healthy.length > 0 && (
              <section aria-label="Healthy machines" className="flex flex-col gap-2">
                <h2 className="flex items-center gap-2 font-display text-base font-semibold text-ink">
                  <CheckCircle2 size={18} className="text-ok" aria-hidden /> Healthy machines ({healthy.length})
                </h2>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6 2xl:grid-cols-8">
                  {healthy.map((m) => (
                    <HealthyTile key={m.id} m={m} />
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
        <aside className="flex flex-col gap-4">
          <NeedsAttention machines={q.data ?? []} />
          <LatestAlerts />
        </aside>
      </div>
    </div>
  )
}
