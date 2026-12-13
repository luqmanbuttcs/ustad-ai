import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { AlertCircle, AlertTriangle, BellRing, CheckCircle2, ChevronDown, ClipboardList, Mail, PiggyBank, Search, Sparkles, X } from 'lucide-react'
import { getSim, getTelemetry, getWoKpis, listAlerts, listMachines } from '../../api'
import type { MachineSummary, Status, TelemetryPoint } from '../../api/types'
import { Card, EmptyState, ErrorState, Kpi, Skeleton, StatusBadge } from '../../components/ui'
import { cn, fmtTime, pct, SENSOR_LABELS, STATUS_META } from '../../lib/utils'
import { useApp } from '../../store'

const LINES = ['All lines', 'Spinning', 'Weaving', 'Dyeing', 'Utilities']
const FILTERS: { key: Status | 'all'; label: string; icon?: typeof AlertCircle; color?: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'red', label: 'Critical', icon: AlertCircle, color: 'text-crit' },
  { key: 'yellow', label: 'Watch', icon: AlertTriangle, color: 'text-warn' },
  { key: 'green', label: 'Healthy', icon: CheckCircle2, color: 'text-ok' },
]

type SensorKey = 'volt' | 'rotate' | 'pressure' | 'vibration'
const SENSOR_KEYS: SensorKey[] = ['volt', 'rotate', 'pressure', 'vibration']
const STROKE = { red: '#C2362B', yellow: '#9A5B00', green: '#2E7D32' } as const

/** 48 h trace of the sensor behind the top reason, drawn as a plain SVG path (cheap for a dozen cards). */
function Sparkline({ m }: { m: MachineSummary }) {
  const key = (SENSOR_KEYS.find((k) => m.reasons.some((r) => r.feature.includes(k))) ?? 'vibration') as SensorKey
  const tel = useQuery({ queryKey: ['telemetry', m.id], queryFn: () => getTelemetry(m.id, 48), staleTime: 60_000 })
  const pts = (tel.data ?? []) as TelemetryPoint[]
  if (pts.length < 2) return <div className="h-10" aria-hidden />
  const vals = pts.map((p) => p[key])
  const lo = Math.min(...vals), hi = Math.max(...vals), span = hi - lo || 1
  const W = 200, H = 40
  const xy = vals.map((v, i) => [(i / (vals.length - 1)) * W, H - 3 - ((v - lo) / span) * (H - 6)] as const)
  const d = xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ')
  const last = xy[xy.length - 1]
  const label = SENSOR_LABELS[key]?.label ?? key
  return (
    <div className="flex items-center gap-2" title={`${label}, last 48 h`}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-10 min-w-0 flex-1 overflow-visible" role="img" aria-label={`${label} trend, last 48 hours`}>
        <defs>
          <linearGradient id={`sg-${m.id}`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor={STROKE[m.status]} stopOpacity="0.18" />
            <stop offset="1" stopColor={STROKE[m.status]} stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={`${d} L${W} ${H} L0 ${H} Z`} fill={`url(#sg-${m.id})`} />
        <path d={d} fill="none" stroke={STROKE[m.status]} strokeWidth="1.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
        <circle cx={last[0]} cy={last[1]} r="3" fill={STROKE[m.status]} />
      </svg>
      <span className="hidden w-16 shrink-0 text-right text-[11px] leading-tight font-medium text-muted min-[340px]:block">{label}<br />48 h</span>
    </div>
  )
}

/** Dark control-room hero: a plant gauge and one tick per machine. */
function PlantHero({ machines, counts }: { machines: MachineSummary[]; counts: Record<Status, number> }) {
  const sim = useQuery({ queryKey: ['sim'], queryFn: getSim })
  const total = machines.length || 100
  const healthyPct = Math.round((counts.green / total) * 100)
  // semicircle gauge, segments in status order
  const R = 80, C = Math.PI * R
  const seg = [
    { n: counts.green, c: '#4CAF7A' },
    { n: counts.yellow, c: '#F2A93B' },
    { n: counts.red, c: '#E5533D' },
  ]
  let off = 0
  const sorted = [...machines].sort((a, b) => a.id - b.id)
  return (
    <section className="rise relative overflow-hidden rounded-2xl bg-[#0E1F1B] text-white ring-1 ring-white/5">
      <div className="pointer-events-none absolute inset-0 opacity-[0.07] [background-image:linear-gradient(#fff_1px,transparent_1px),linear-gradient(90deg,#fff_1px,transparent_1px)] [background-size:28px_28px]" aria-hidden />
      <div className="pointer-events-none absolute -top-24 -right-16 size-72 rounded-full bg-brand/40 blur-3xl" aria-hidden />
      <div className="relative grid grid-cols-[minmax(0,1fr)_auto] items-end gap-x-3 gap-y-4 p-4 sm:p-5 md:items-center md:gap-5 md:p-7">
        <div className="col-span-2 flex min-w-0 flex-col gap-2.5 md:col-span-1 md:gap-3">
          <p className="flex items-center gap-2 text-[10px] font-bold tracking-[0.14em] text-white/60 uppercase sm:text-[11px]">
            <span className="relative flex size-2"><span className="beacon absolute inset-0 rounded-full bg-[#4CAF7A]" /><span className="relative size-2 rounded-full bg-[#4CAF7A]" /></span>
            Live · simulated {sim.data ? fmtTime(sim.data.sim_now) : ''}
          </p>
          <h1 className="font-display text-[28px] leading-[1.05] font-bold tracking-tight md:text-[44px]" style={{ textWrap: 'balance' }}>
            Plant health
          </h1>
          <p className="max-w-xl text-[13px] text-white/70 sm:text-sm">
            {total} machines across 4 lines, risk of failure in the next 24 hours.<span className="hidden sm:inline"> Replaying the Azure predictive-maintenance dataset (2015).</span>
          </p>
          <div className="mt-1 grid grid-cols-[repeat(25,minmax(0,1fr))] gap-[3px] md:grid-cols-[repeat(50,minmax(0,1fr))]" role="img" aria-label={`${counts.red} critical, ${counts.yellow} watch, ${counts.green} healthy`}>
            {sorted.map((m) => (
              <Link
                key={m.id}
                to={`/machines/${m.id}`}
                viewTransition
                title={`${m.display_name} · ${pct(m.risk)}`}
                className={cn(
                  'block h-4 rounded-[2px] transition-transform hover:scale-y-125 min-[360px]:h-5 md:h-8',
                  m.status === 'red' ? 'bg-[#E5533D] shadow-[0_0_10px_#E5533D]' : m.status === 'yellow' ? 'bg-[#F2A93B]' : 'bg-white/20',
                )}
                aria-label={`${m.display_name}, ${STATUS_META[m.status].label}`}
              />
            ))}
          </div>
        </div>
        <div className="relative col-span-2 mx-auto w-40 sm:w-44 md:col-span-1 md:w-60">
          <svg viewBox="0 0 200 110" className="w-full" aria-hidden>
            <path d="M20 100 A80 80 0 0 1 180 100" fill="none" stroke="rgb(255 255 255 / .12)" strokeWidth="16" strokeLinecap="round" />
            {seg.map((g, i) => {
              const len = (g.n / total) * C
              const el = len > 0 && (
                <path key={i} d="M20 100 A80 80 0 0 1 180 100" fill="none" stroke={g.c} strokeWidth="16" strokeDasharray={`${len} ${C}`} strokeDashoffset={-off} />
              )
              off += len
              return el
            })}
          </svg>
          <div className="absolute inset-x-0 bottom-0 text-center">
            <p className="kpi text-3xl md:text-5xl">{healthyPct}%</p>
            <p className="text-xs text-white/60">machines healthy</p>
          </div>
        </div>
      </div>
    </section>
  )
}

function MachineCard({ m, pulse, i }: { m: MachineSummary; pulse: boolean; i: number }) {
  const meta = STATUS_META[m.status]
  return (
    <Link
      to={`/machines/${m.id}`}
      viewTransition
      className={cn(
        'rise lift flex min-w-0 flex-col gap-2.5 rounded-2xl border bg-card p-3.5 sm:gap-3 sm:p-4 transition duration-300 ease-[var(--ease-out)] hover:-translate-y-0.5 hover:shadow-[0_8px_24px_-4px_rgb(16_35_31/0.12)]',
        meta.ring,
        pulse && m.status === 'red' && 'pulse-once',
      )}
      style={{ '--i': Math.min(i, 12) } as React.CSSProperties}
      aria-label={`${m.display_name}, ${meta.label}, risk ${pct(m.risk)}${m.component_name ? `, likely ${m.component_name}` : ''}`}
    >
      <div className="flex min-w-0 items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-display text-lg leading-tight font-semibold text-ink">{m.display_name}</p>
          <p className="text-[13px] text-muted">
            {m.model} · {m.line}
          </p>
        </div>
        <StatusBadge status={m.status} />
      </div>
      <div>
        <p className="hidden text-xs font-medium text-muted sm:block">24h failure risk</p>
        <div className="flex min-w-0 items-center gap-3">
          <span className={cn('kpi text-2xl sm:text-3xl', meta.text)}>{pct(m.risk)}</span>
          <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-subtle" aria-hidden>
            <span className={cn('grow block h-full rounded-full', meta.bar)} style={{ width: `${Math.max(3, Math.round(m.risk * 100))}%`, '--i': Math.min(i, 12) } as React.CSSProperties} />
          </span>
        </div>
      </div>
      <div className="min-w-0 border-t border-line pt-2.5">
        <p className="truncate text-[13px] font-semibold text-ink">{m.component_name ?? 'All subsystems nominal'}</p>
        {m.top_reason && m.status !== 'green' && <p className="mt-0.5 line-clamp-1 text-[13px] text-muted sm:line-clamp-2">{m.top_reason}</p>}
      </div>
      {m.status !== 'green' && <Sparkline m={m} />}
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
      className="flex items-center justify-between gap-2 rounded-lg border border-line bg-card px-3 py-2 hover:border-brand"
      aria-label={`${m.display_name}, Healthy, risk ${pct(m.risk)}`}
    >
      <span className="font-display text-sm font-semibold text-ink">{m.display_name}</span>
      <span className="flex items-center gap-1 text-xs font-semibold text-ok tabular">
        <CheckCircle2 size={14} aria-hidden /> {m.risk < 0.01 ? 'Low' : pct(m.risk)}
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
            <li key={m.id} className="flex min-w-0 items-center gap-2 rounded-xl border border-line p-2.5">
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
                viewTransition
                aria-label={`Ask Ustad about ${m.display_name}`}
                className="btn-brand inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-white"
              >
                <Sparkles size={16} aria-hidden /> <span className="hidden min-[340px]:inline">Ask Ustad</span>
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
        <div className="flex flex-col items-center gap-2 py-3 text-center">
          <span className="grid size-11 place-items-center rounded-full bg-brand-soft text-brand"><BellRing size={20} aria-hidden /></span>
          <p className="font-medium text-ink">All quiet on the floor</p>
          <p className="max-w-60 text-[13px] text-muted">
            Press <span className="rounded-md bg-surface-subtle px-1.5 py-0.5 font-semibold text-ink">+24h</span> in the top bar. When a machine turns critical, Ustad raises a work order and the alert lands here.
          </p>
        </div>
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

function IncidentBanner({ machines }: { machines: MachineSummary[] }) {
  const incident = useApp((s) => s.incident)
  const setIncident = useApp((s) => s.setIncident)
  const byId = new Map(machines.map((m) => [m.id, m]))
  // Only machines that are still critical once the clock stops (a machine can flicker red mid-advance).
  const reds = incident?.machines.filter((x) => !byId.size || byId.get(x.id)?.status === 'red') ?? []
  if (!incident || !reds.length) return null
  const channels = incident.alerted.length ? incident.alerted.join(' + ') : 'in-app log'
  return (
    <section
      key={incident.at}
      role="alert"
      className="drop-in relative overflow-hidden rounded-2xl border border-crit/30 bg-card"
    >
      <div className="absolute inset-y-0 left-0 w-1.5 bg-crit" aria-hidden />
      <div className="flex flex-wrap items-center gap-3 p-4 pl-5 md:gap-4 md:p-5 md:pl-7">
        <span className="relative grid size-10 shrink-0 place-items-center rounded-full bg-crit text-white md:size-12">
          <span className="beacon absolute inset-0 rounded-full bg-crit" aria-hidden />
          <AlertCircle size={24} className="relative" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold tracking-wider text-crit uppercase">Caught {fmtTime(incident.at)} · about 24 h before failure</p>
          {reds.map((x) => {
            const m = byId.get(x.id)
            return (
              <p key={x.id} className="font-display text-base leading-snug font-semibold text-ink sm:text-lg md:text-xl">
                {m?.display_name ?? `M-${String(x.id).padStart(3, '0')}`} turned critical
                {m && <span className="text-crit"> · {pct(m.risk)} risk</span>}
                {m?.component_name && <span className="font-normal text-muted"> · {m.component_name}</span>}
              </p>
            )
          })}
          <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
            {reds.filter((x) => x.wo).map((x) => (
              <span key={x.id} className="inline-flex items-center gap-1.5">
                <ClipboardList size={15} className="text-brand" aria-hidden />
                <span className="font-mono font-semibold text-ink">{x.wo}</span> raised{x.assignee && <> for <b className="text-ink">{x.assignee}</b></>}
              </span>
            ))}
            <span className="inline-flex items-center gap-1.5"><Mail size={15} className="text-brand" aria-hidden /> Alert sent: {channels}</span>
          </p>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <Link to={`/assistant?machine=${reds[0].id}`} className="btn-brand inline-flex min-h-11 items-center gap-1.5 rounded-xl px-4 text-sm font-semibold text-white">
            <Sparkles size={16} aria-hidden /> Ask Ustad
          </Link>
          <Link to="/work-orders" className="inline-flex min-h-11 items-center rounded-xl border border-line px-4 text-sm font-semibold text-ink hover:bg-paper">
            Work order
          </Link>
          <button type="button" onClick={() => setIncident(null)} className="grid size-11 place-items-center rounded-xl text-muted hover:bg-paper" aria-label="Dismiss">
            <X size={18} aria-hidden />
          </button>
        </div>
      </div>
    </section>
  )
}

function HealthyGroup({ healthy, open: forced }: { healthy: MachineSummary[]; open: boolean }) {
  const [open, setOpen] = useState(false)
  const show = open || forced
  return (
    <section aria-label="Healthy machines" className="flex flex-col gap-2">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={show}
        className="flex items-center gap-3 rounded-xl border border-line bg-card px-4 py-3 text-left hover:border-brand"
      >
        <CheckCircle2 size={20} className="shrink-0 text-ok" aria-hidden />
        <span className="flex-1">
          <span className="font-display font-semibold text-ink">{healthy.length} healthy machines</span>
          <span className="block text-[13px] text-muted">All sensors within normal range, low 24 h risk</span>
        </span>
        <span className="hidden gap-1 sm:flex" aria-hidden>
          {healthy.slice(0, 24).map((m) => <span key={m.id} className="h-5 w-1.5 rounded-full bg-ok/70" />)}
        </span>
        <span className="inline-flex items-center gap-1 text-sm font-semibold text-brand">
          {show ? 'Hide' : 'Show all'} <ChevronDown size={16} className={cn('transition', show && 'rotate-180')} aria-hidden />
        </span>
      </button>
      {show && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6 2xl:grid-cols-8">
          {healthy.map((m) => (
            <HealthyTile key={m.id} m={m} />
          ))}
        </div>
      )}
    </section>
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
      <PlantHero machines={q.data ?? []} counts={counts} />

      <IncidentBanner machines={q.data ?? []} />

      <div className="grid grid-cols-6 gap-2 sm:gap-3 xl:grid-cols-5 [&>*]:col-span-2 xl:[&>*]:col-span-1 [&>*:nth-child(n+4)]:col-span-3 xl:[&>*:nth-child(n+4)]:col-span-1">
        <button type="button" onClick={() => setStatus(status === 'red' ? 'all' : 'red')} aria-pressed={status === 'red'} className={cn('rounded-xl text-left', status === 'red' && 'ring-2 ring-crit')}>
          <Kpi compact label="Critical" value={n(counts.red)} tone="crit" hint="High failure risk" badge={<StatusBadge status="red" label="Action" />} />
        </button>
        <button type="button" onClick={() => setStatus(status === 'yellow' ? 'all' : 'yellow')} aria-pressed={status === 'yellow'} className={cn('rounded-xl text-left', status === 'yellow' && 'ring-2 ring-warn')}>
          <Kpi compact label="Watch" value={n(counts.yellow)} tone="warn" hint="Early drift detected" badge={<StatusBadge status="yellow" label="Monitor" />} />
        </button>
        <button type="button" onClick={() => setStatus(status === 'green' ? 'all' : 'green')} aria-pressed={status === 'green'} className={cn('rounded-xl text-left', status === 'green' && 'ring-2 ring-ok')}>
          <Kpi compact label="Healthy" value={n(counts.green)} tone="ok" hint="Operating within baseline" badge={<StatusBadge status="green" label="Normal" />} />
        </button>
        <Kpi label="Urgent work orders" value={kpis.data?.p1_open ?? '…'} hint={`${kpis.data?.auto_created ?? 0} raised automatically`} icon={<ClipboardList size={20} aria-hidden />} />
        <Kpi
          label="Downtime cost saved"
          value={kpis.data ? `PKR ${(kpis.data.pkr_saved_est / 1_000_000).toFixed(1)}M` : '…'}
          hint="8 h stop avoided per AI-raised order"
          icon={<PiggyBank size={20} aria-hidden />}
        />
      </div>

      <div className="flex flex-col gap-2 rounded-xl border border-line bg-card p-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:p-3">
        <label className="relative min-w-0 flex-1 sm:min-w-52 md:max-w-64">
          <span className="sr-only">Search machine</span>
          <Search size={18} className="absolute top-1/2 left-3 -translate-y-1/2 text-outline" aria-hidden />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search machine" className="min-h-10 w-full rounded-lg border border-line bg-card pr-3 pl-10 text-sm" />
        </label>
        {/* Phones: status chips as an even 4-up grid, then line + open-WO toggle side by side. Nothing scrolls or clips. */}
        <div className="grid grid-cols-4 gap-1.5 sm:flex sm:flex-wrap" role="group" aria-label="Filter by status">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              aria-pressed={status === f.key}
              onClick={() => setStatus(f.key)}
              className={cn(
                'inline-flex min-h-10 min-w-0 items-center justify-center gap-1 rounded-full border px-1.5 text-[13px] font-medium whitespace-nowrap sm:gap-1.5 sm:px-3.5 sm:text-sm',
                status === f.key ? 'border-brand bg-brand-soft text-brand-dark' : 'border-line bg-card text-ink hover:bg-paper',
              )}
            >
              {f.icon && <f.icon size={15} className={cn('shrink-0 max-[379px]:hidden', f.color)} aria-hidden />}
              <span className="truncate">{f.label}</span>
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-1.5 sm:contents">
          <label className="min-w-0">
            <span className="sr-only">Production line</span>
            <select value={line} onChange={(e) => setLine(e.target.value)} className="min-h-10 w-full rounded-lg border border-line bg-card px-3 text-sm sm:w-auto">
              {LINES.map((l) => (
                <option key={l}>{l}</option>
              ))}
            </select>
          </label>
          <label className={cn('flex min-h-10 min-w-0 items-center gap-2 rounded-lg border px-3 text-[13px] text-ink sm:border-0 sm:px-1 sm:text-sm', withWo ? 'border-brand bg-brand-soft/60' : 'border-line')}>
            <input type="checkbox" checked={withWo} onChange={(e) => setWithWo(e.target.checked)} className="size-4 shrink-0 accent-brand" />
            <span className="truncate sm:hidden">Open orders</span><span className="hidden whitespace-nowrap sm:inline">Machines with open work orders</span>
          </label>
        </div>
        <span className="ml-auto hidden text-[13px] text-muted sm:inline">Sorted by risk, worst first</span>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_330px] [&>*]:min-w-0">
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
              <div className="grid content-start gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 [&>*]:min-w-0">
                {atRisk.map((m, idx) => (
                  <MachineCard key={m.id} m={m} i={idx} pulse={justChanged.includes(m.id)} />
                ))}
              </div>
            )}
            {healthy.length > 0 && <HealthyGroup healthy={healthy} open={!!search || line !== 'All lines' || withWo} />}
          </div>
        )}
        <aside className="order-first flex flex-col gap-4 xl:order-none">
          <NeedsAttention machines={q.data ?? []} />
          <LatestAlerts />
        </aside>
      </div>
    </div>
  )
}
