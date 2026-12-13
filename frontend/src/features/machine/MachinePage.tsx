import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Activity, AlertTriangle, ArrowLeft, ClipboardList, Cog, Gauge, Lightbulb, RotateCw, Sparkles, Zap } from 'lucide-react'
import { CartesianGrid, Line, LineChart, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { getHealth, getMachine, getRiskHistory, getTelemetry, listKnowledge, listWorkOrders } from '../../api'
import type { Reason, TelemetryPoint } from '../../api/types'
import { Card, EmptyState, ErrorState, Skeleton, StatusBadge } from '../../components/ui'
import { useApp } from '../../store'
import { cn, fmtDate, fmtTime, pct, SENSOR_LABELS, STATUS_META } from '../../lib/utils'

// Axis ticks on round hours: a date at midnight, the hour otherwise, so no label repeats.
function axisTicks(ts: string[]) {
  if (ts.length < 2) return { ticks: ts, label: (iso: string) => iso }
  const span = (new Date(ts[ts.length - 1]).getTime() - new Date(ts[0]).getTime()) / 3.6e6
  const step = span > 72 ? 24 : span > 24 ? 6 : 3
  const ticks = ts.filter((t) => { const d = new Date(t); return d.getMinutes() === 0 && d.getHours() % step === 0 })
  const label = (iso: string) => {
    const d = new Date(iso)
    return d.getHours() === 0 ? d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) : `${String(d.getHours()).padStart(2, '0')}:00`
  }
  return { ticks, label }
}
type SensorKey = 'volt' | 'rotate' | 'pressure' | 'vibration'
const SENSORS: SensorKey[] = ['volt', 'rotate', 'pressure', 'vibration']

function reasonIcon(feature: string) {
  if (feature.includes('volt')) return Zap
  if (feature.includes('vibration')) return Activity
  if (feature.includes('rotate')) return RotateCw
  if (feature.includes('pressure')) return Gauge
  if (feature.includes('error')) return AlertTriangle
  if (feature.includes('comp') || feature.includes('since')) return Cog
  return Lightbulb
}

function WhyCard({ reasons }: { reasons: Reason[] }) {
  const max = Math.max(...reasons.map((r) => Math.abs(r.shap ?? 0)), 0.0001)
  return (
    <Card title="Why" action="Top risk drivers">
      {reasons.length === 0 ? (
        <p className="text-sm text-muted">Nothing unusual. All signals are within the normal range.</p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {reasons.map((r, i) => {
            const Icon = reasonIcon(r.feature)
            const w = r.shap != null ? Math.max(8, Math.round((Math.abs(r.shap) / max) * 100)) : 60
            const tone = i === 0 ? 'bg-crit' : 'bg-warn'
            return (
              <li key={r.feature} className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-paper px-3 py-2.5">
                <span className={cn('grid size-9 shrink-0 place-items-center rounded-lg', i === 0 ? 'bg-crit-bg text-crit' : 'bg-warn-bg text-warn')}>
                  <Icon size={18} aria-hidden />
                </span>
                <p className="min-w-48 flex-1 text-sm text-ink">
                  {r.text}
                  {r.guardrail && <span className="ml-2 rounded-full bg-crit-bg px-2 py-0.5 text-[11px] font-semibold text-crit-text">sensor alarm</span>}
                </p>
                <span className="h-2 w-full overflow-hidden rounded-full bg-surface-subtle sm:w-48" aria-hidden>
                  <span className={cn('block h-full rounded-full', tone)} style={{ width: `${w}%` }} />
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}

function SensorTile({ data, k, range }: { data: TelemetryPoint[]; k: SensorKey; range: { normal: number; low: number; high: number } }) {
  const meta = SENSOR_LABELS[k]
  const last = data.at(-1)?.[k]
  const out = last != null && (last > range.high || last < range.low)
  return (
    <div className="flex flex-col gap-1 rounded-xl border border-line bg-paper p-3">
      <div className="flex items-baseline justify-between">
        <p className="text-[13px] font-semibold text-ink">
          {meta.label} ({meta.unit})
        </p>
        <p className={cn('kpi text-base', out ? 'text-crit' : 'text-ink')}>
          {last?.toFixed(1)} {meta.unit}
        </p>
      </div>
      <p className="sr-only">
        {meta.label} now {last?.toFixed(1)} {meta.unit}; normal is about {range.normal.toFixed(1)}.
      </p>
      <div className="h-28" aria-hidden>
        <ResponsiveContainer>
          <LineChart data={data} margin={{ left: 0, right: 4, top: 6, bottom: 0 }}>
            <XAxis dataKey="ts" hide />
            <YAxis hide domain={['auto', 'auto']} />
            <Tooltip labelFormatter={(v) => fmtTime(String(v))} formatter={(v) => [`${Number(v).toFixed(1)} ${meta.unit}`, meta.label]} />
            <ReferenceArea y1={range.low} y2={range.high} fill="#2E7D32" fillOpacity={0.09} />
            <ReferenceLine y={range.normal} stroke="#2E7D32" strokeDasharray="4 4" />
            <Line type="monotone" dataKey={k} stroke={out ? '#C2362B' : meta.color} dot={false} strokeWidth={2} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <p className="text-xs font-medium text-muted">
        Normal: {range.normal.toFixed(1)} {meta.unit} ({range.low.toFixed(0)}–{range.high.toFixed(0)})
      </p>
    </div>
  )
}

const DOT = { failure: 'bg-crit', maintenance: 'bg-outline', error: 'bg-warn' } as const

export function MachinePage() {
  const id = Number(useParams().id)
  const m = useQuery({ queryKey: ['machine', id], queryFn: () => getMachine(id) })
  const tel = useQuery({ queryKey: ['telemetry', id], queryFn: () => getTelemetry(id, 48) })
  const risk = useQuery({ queryKey: ['risk', id], queryFn: () => getRiskHistory(id, 7) })
  const health = useQuery({ queryKey: ['health'], queryFn: getHealth, staleTime: Infinity })
  // Bands come from the served model's tuned thresholds, so the chart matches the status badges.
  const ty = health.data?.thresholds?.yellow ?? 0.22
  const tr = health.data?.thresholds?.red ?? 0.45
  const dark = useApp((st) => st.theme) === 'dark'
  const C = dark ? { grid: '#243D37', axis: '#8AA39D', line: '#E6EFEC' } : { grid: '#E1DDD1', axis: '#586A66', line: '#10231F' }
  const axis = axisTicks(risk.data?.map((p) => p.ts) ?? [])
  const wos = useQuery({ queryKey: ['work-orders', 'machine', id], queryFn: () => listWorkOrders({ machine_id: id }) })
  const know = useQuery({ queryKey: ['knowledge', ''], queryFn: () => listKnowledge('') })

  if (m.isError) return <ErrorState error={m.error} onRetry={() => m.refetch()} />
  if (m.isLoading || !m.data) return <Skeleton className="h-96" />
  const d = m.data
  const meta = STATUS_META[d.status]
  const openWo = wos.data?.find((w) => w.status !== 'done')
  const fixes = (know.data ?? []).filter((f) => f.machine_id === d.id || (d.likely_component && f.component === d.likely_component)).slice(0, 3)

  return (
    <div className="flex flex-col gap-4 pb-16 sm:gap-5 sm:pb-0">
      {/* Phones: a sticky action bar above the bottom nav keeps risk and Ask Ustad in reach while scrolling. */}
      <div className="fixed inset-x-0 bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-10 flex items-center gap-3 border-t border-line bg-card/95 px-4 py-2 backdrop-blur sm:hidden">
        <span className={cn('size-2.5 shrink-0 rounded-full', meta.bar)} aria-hidden />
        <p className="min-w-0 flex-1 truncate text-sm">
          <b className="font-display text-ink">{d.display_name}</b> <span className={cn('kpi', meta.text)}>{pct(d.risk)}</span>
          <span className="text-muted"> · {d.component_name ?? meta.label}</span>
        </p>
        <Link to={`/assistant?machine=${d.id}`} viewTransition aria-label="Ask Ustad about this machine" className="btn-brand inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-white">
          <Sparkles size={16} aria-hidden /> <span className="hidden min-[340px]:inline">Ask Ustad</span>
        </Link>
      </div>
      <section className={cn('rise flex flex-wrap items-center gap-4 rounded-xl border bg-card p-4 sm:p-5', d.status === 'red' ? 'border-line border-l-4 border-l-crit' : 'border-line')}>
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <Link to="/" viewTransition className="inline-flex min-h-10 items-center gap-1.5 self-start text-sm font-semibold text-brand hover:underline">
            <ArrowLeft size={16} aria-hidden /> Back to Dashboard
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-display text-[26px] font-bold tracking-tight text-ink sm:text-3xl">{d.display_name}</h1>
            <StatusBadge status={d.status} size="lg" />
            <span className="text-sm text-muted">
              {d.model} · Age {d.age} years · {d.line} line
            </span>
          </div>
          <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
            <p className="flex items-baseline gap-2">
              <span className={cn('kpi text-4xl sm:text-5xl', meta.text)}>{pct(d.risk)}</span>
              <span className="text-base text-ink">failure risk within 24 h</span>
            </p>
            {d.component_name && (
              <p className="flex items-center gap-1.5 text-sm text-ink">
                <Cog size={16} className="text-muted" aria-hidden /> <b>Likely part:</b> {d.component_name}
              </p>
            )}
          </div>
          {d.low_history && <p className="text-xs text-warn-text">Less than 24 h of data for this machine, so the score is less certain.</p>}
        </div>
        <div className="flex w-full flex-col gap-3 sm:w-auto sm:items-end">
          <p className="text-xs font-medium text-muted">Scored at {fmtTime(d.updated_at)}</p>
          <Link to={`/assistant?machine=${d.id}`} viewTransition className="btn-brand hidden min-h-11 items-center gap-2 rounded-xl px-4 font-semibold text-white sm:inline-flex">
            <Sparkles size={18} aria-hidden /> Ask Ustad about this machine
          </Link>
        </div>
      </section>

      <div className="grid gap-5 xl:grid-cols-[1fr_380px]">
        <div className="flex flex-col gap-5">
          <WhyCard reasons={d.reasons} />

          <Card title="Risk trend, last 7 days" action={`Watch from ${pct(ty)}, critical from ${pct(tr)}`}>
            {risk.data && risk.data.length > 1 ? (
              <div className="h-56" aria-label={`Risk now ${pct(d.risk)}`}>
                <ResponsiveContainer>
                  <LineChart data={risk.data} margin={{ left: 0, right: 12, top: 8 }}>
                    <CartesianGrid stroke={C.grid} vertical={false} />
                    <ReferenceArea y1={0} y2={ty} fill="#2E7D32" fillOpacity={0.07} />
                    <ReferenceArea y1={ty} y2={tr} fill="#F2A93B" fillOpacity={0.1} />
                    <ReferenceArea y1={tr} y2={1} fill="#C2362B" fillOpacity={0.07} />
                    <ReferenceLine y={tr} stroke="#C2362B" strokeDasharray="5 5" />
                    <ReferenceLine y={ty} stroke="#9A5B00" strokeDasharray="5 5" />
                    <XAxis dataKey="ts" ticks={axis.ticks} tickFormatter={axis.label} interval="preserveStartEnd" minTickGap={24} fontSize={12} stroke={C.axis} />
                    <YAxis domain={[0, 1]} ticks={[0, ty, tr, 1]} tickFormatter={(v) => pct(v)} fontSize={12} width={44} stroke={C.axis} />
                    <Tooltip labelFormatter={(v) => fmtTime(String(v))} formatter={(v) => [pct(Number(v)), 'Risk']} />
                    <Line type="monotone" dataKey="risk" stroke={C.line} dot={false} strokeWidth={2.5} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <EmptyState>Not enough history yet.</EmptyState>
            )}
          </Card>

          <Card title="Sensors, last 48 h" action="Dashed green line = normal level, shaded band = normal range">
            {tel.isLoading ? (
              <Skeleton className="h-64" />
            ) : !tel.data?.length ? (
              <EmptyState>No sensor data yet.</EmptyState>
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {SENSORS.map((k) => (
                  <SensorTile key={k} data={tel.data!} k={k} range={d.normal_ranges[k]} />
                ))}
              </div>
            )}
          </Card>
        </div>

        <aside className="flex flex-col gap-5">
          <Card title="Open work order" action={openWo ? <span className="rounded-full bg-crit-bg px-2 py-0.5 text-crit-text">{openWo.priority}</span> : undefined}>
            {openWo ? (
              <Link to="/work-orders" className="flex flex-col gap-1.5 text-sm hover:opacity-80">
                <p className="flex items-center justify-between">
                  <span className="font-mono font-semibold text-ink">{openWo.code}</span>
                  <span className="text-xs font-semibold text-brand">{openWo.status === 'in_progress' ? 'In progress' : 'Open'}</span>
                </p>
                <p className="text-ink">{openWo.problem}</p>
                <p className="text-muted">
                  Assignee: <b className="text-ink">{openWo.assignee_name ?? 'Unassigned'}</b>
                </p>
              </Link>
            ) : (
              <p className="flex items-center gap-2 text-sm text-muted">
                <ClipboardList size={16} aria-hidden /> No open work order.
              </p>
            )}
          </Card>

          <Card title="Repair history">
            {d.history.length === 0 ? (
              <p className="text-sm text-muted">No past records.</p>
            ) : (
              <ul className="flex flex-col gap-3">
                {d.history.map((h, i) => (
                  <li key={i} className="flex gap-3 text-sm">
                    <span className={cn('mt-1.5 size-2.5 shrink-0 rounded-full', DOT[h.kind])} aria-hidden />
                    <div>
                      <p className={cn('text-ink', h.kind === 'failure' && 'font-semibold')}>
                        <span className="tabular">{fmtDate(h.date)}</span> · {h.kind === 'error' ? `${h.detail} alarm` : h.detail.replace(/comp\d \(([^)]+)\)/g, '$1')}
                      </p>
                      <p className="text-xs text-muted">{h.kind === 'failure' ? 'Unplanned failure' : h.kind === 'maintenance' ? 'Scheduled replacement' : 'From the machine alarm log'}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Team know-how" action={d.component_name ?? undefined}>
            {fixes.length === 0 ? (
              <p className="text-sm text-muted">No fixes recorded for this machine or part yet.</p>
            ) : (
              <ul className="flex flex-col gap-2.5">
                {fixes.map((f) => (
                  <li key={f.code} className="flex flex-col gap-1 rounded-xl border border-line bg-paper p-3 text-[13px]" dir="auto">
                    <p className="flex justify-between font-semibold text-ink">
                      <span>
                        {f.technician ?? 'Technician'} · {f.display_name}
                      </span>
                      <span className="font-medium text-muted">{fmtDate(f.date)}</span>
                    </p>
                    {f.root_cause && (
                      <p>
                        <b>Cause:</b> {f.root_cause}
                      </p>
                    )}
                    <p>
                      <b>Fix:</b> {f.fix_notes}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </aside>
      </div>
    </div>
  )
}
