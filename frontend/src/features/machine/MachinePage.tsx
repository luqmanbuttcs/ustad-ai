import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, Bot, History, Lightbulb } from 'lucide-react'
import { CartesianGrid, Line, LineChart, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { getMachine, getRiskHistory, getTelemetry } from '../../api'
import { Button, Card, EmptyState, ErrorState, Skeleton, StatusBadge } from '../../components/ui'
import { fmtDate, fmtTime, pct, SENSOR_LABELS } from '../../lib/utils'

const hourLabel = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: '2-digit', hour: '2-digit', minute: '2-digit' })

export function MachinePage() {
  const id = Number(useParams().id)
  const [sensor, setSensor] = useState<'volt' | 'rotate' | 'pressure' | 'vibration'>('vibration')
  const m = useQuery({ queryKey: ['machine', id], queryFn: () => getMachine(id) })
  const tel = useQuery({ queryKey: ['telemetry', id], queryFn: () => getTelemetry(id, 48) })
  const risk = useQuery({ queryKey: ['risk', id], queryFn: () => getRiskHistory(id, 7) })

  if (m.isError) return <ErrorState error={m.error} onRetry={() => m.refetch()} />
  if (m.isLoading || !m.data) return <Skeleton className="h-96" />
  const d = m.data
  const range = d.normal_ranges[sensor]
  const meta = SENSOR_LABELS[sensor]
  const latest = tel.data?.at(-1)

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <Link to="/" className="inline-flex items-center gap-1 text-sm text-slate-600 hover:text-brand">
          <ArrowLeft size={16} aria-hidden /> Dashboard
        </Link>
        <h1 className="text-xl font-bold">{d.display_name}</h1>
        <span className="text-sm text-slate-500">
          {d.model} · age {d.age} y · Line: {d.line}
        </span>
        <div className="ml-auto flex gap-2">
          <Link to={`/assistant?machine=${d.id}`}>
            <Button variant="secondary">
              <Bot size={16} aria-hidden /> Ask Ustad
            </Button>
          </Link>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card title="Status">
          <div className="flex flex-col gap-2">
            <StatusBadge status={d.status} size="lg" />
            <div className="text-4xl font-bold tabular">{pct(d.risk)}</div>
            <div className="text-sm text-slate-600">chance of a failure in the next 24 h</div>
            {d.component_name && (
              <div className="text-sm">
                Likely part: <b>{d.component_name}</b> <span className="text-slate-400">({d.likely_component})</span>
              </div>
            )}
            {d.low_history && <div className="text-xs text-warn-text">Less than 24 h of data for this machine, so the score is less certain.</div>}
            <div className="text-xs text-slate-400">Scored at {fmtTime(d.updated_at)}</div>
          </div>
        </Card>
        <Card title={<span className="flex items-center gap-1.5"><Lightbulb size={16} aria-hidden /> Why is it at risk?</span>} className="md:col-span-2">
          {d.reasons.length === 0 ? (
            <p className="text-sm text-slate-500">Nothing unusual. All signals are within the normal range.</p>
          ) : (
            <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm">
              {d.reasons.map((r) => (
                <li key={r.feature}>
                  {r.text}
                  {r.guardrail && <span className="ml-2 rounded bg-crit-bg px-1.5 py-0.5 text-[11px] text-red-800">sensor alarm</span>}
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>

      <Card
        title="Sensors, last 48 h"
        action={
          <div role="tablist" aria-label="Sensor" className="flex flex-wrap gap-1">
            {Object.entries(SENSOR_LABELS).map(([k, v]) => (
              <button
                key={k}
                role="tab"
                aria-selected={sensor === k}
                type="button"
                onClick={() => setSensor(k as typeof sensor)}
                className={`min-h-8 rounded-md px-2.5 text-xs font-medium ${sensor === k ? 'bg-brand text-white' : 'bg-slate-100 text-slate-700'}`}
              >
                {v.label}
              </button>
            ))}
          </div>
        }
      >
        {tel.isLoading ? (
          <Skeleton className="h-64" />
        ) : !tel.data?.length ? (
          <EmptyState>No sensor data yet.</EmptyState>
        ) : (
          <>
            <p className="sr-only">
              {meta.label} now {latest?.[sensor].toFixed(1)} {meta.unit}; normal is about {range.normal.toFixed(1)}.
            </p>
            <div className="h-64" aria-hidden>
              <ResponsiveContainer>
                <LineChart data={tel.data} margin={{ left: 0, right: 12, top: 8 }}>
                  <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" />
                  <XAxis dataKey="ts" tickFormatter={hourLabel} minTickGap={40} fontSize={11} />
                  <YAxis fontSize={11} domain={['auto', 'auto']} width={44} />
                  <Tooltip labelFormatter={(v) => fmtTime(String(v))} formatter={(v) => [`${Number(v).toFixed(1)} ${meta.unit}`, meta.label]} />
                  <ReferenceArea y1={range.low} y2={range.high} fill="#16a34a" fillOpacity={0.06} />
                  <ReferenceLine y={range.normal} stroke="#16a34a" strokeDasharray="4 4" />
                  <Line type="monotone" dataKey={sensor} stroke={meta.color} dot={false} strokeWidth={2} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <p className="mt-1 text-xs text-slate-500">Dashed green line = normal level, shaded band = normal range.</p>
          </>
        )}
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Risk trend, last 7 days">
          {risk.data && risk.data.length > 1 ? (
            <div className="h-40" aria-label={`Risk now ${pct(d.risk)}`}>
              <ResponsiveContainer>
                <LineChart data={risk.data} margin={{ left: 0, right: 12, top: 8 }}>
                  <XAxis dataKey="ts" tickFormatter={hourLabel} minTickGap={40} fontSize={11} />
                  <YAxis domain={[0, 1]} tickFormatter={(v) => pct(v)} fontSize={11} width={40} />
                  <Tooltip labelFormatter={(v) => fmtTime(String(v))} formatter={(v) => [pct(Number(v)), 'Risk']} />
                  <Line type="stepAfter" dataKey="risk" stroke="#0f766e" dot={false} strokeWidth={2} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState>Not enough history yet.</EmptyState>
          )}
        </Card>
        <Card title={<span className="flex items-center gap-1.5"><History size={16} aria-hidden /> Repair history</span>}>
          {d.history.length === 0 ? (
            <EmptyState>No past records.</EmptyState>
          ) : (
            <ul className="flex flex-col gap-1.5 text-sm">
              {d.history.map((h, i) => (
                <li key={i} className="flex gap-3">
                  <span className="w-24 shrink-0 text-slate-500 tabular">{fmtDate(h.date)}</span>
                  <span className={h.kind === 'failure' ? 'font-medium text-red-700' : h.kind === 'maintenance' ? 'text-slate-800' : 'text-slate-500'}>
                    {h.detail}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  )
}
