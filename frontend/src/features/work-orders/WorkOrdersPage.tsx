import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { BellRing, BookOpen, CheckCircle2, Mail, MessageCircle, Play, ScrollText } from 'lucide-react'
import { getWoKpis, listAlerts, listTechnicians, listWorkOrders, updateWorkOrder } from '../../api'
import type { WorkOrder, WoStatus } from '../../api/types'
import { Button, Card, EmptyState, ErrorState, Skeleton } from '../../components/ui'
import { cn, fmtTime } from '../../lib/utils'

const PRIORITY_STYLE: Record<WorkOrder['priority'], string> = {
  P1: 'bg-crit-bg text-red-800 border-red-200',
  P2: 'bg-warn-bg text-warn-text border-amber-200',
  P3: 'bg-slate-100 text-slate-700 border-slate-200',
}
const STATUS_LABEL: Record<WoStatus, string> = { open: 'Open', in_progress: 'In progress', done: 'Done' }
const SOURCE_LABEL: Record<WorkOrder['source'], string> = { auto_alert: 'Auto (AI alert)', chat: 'From assistant', manual: 'Manual' }
const TABS = [
  { key: 'active', label: 'Active' },
  { key: 'done', label: 'Done' },
  { key: 'all', label: 'All' },
] as const

function Kpi({ label, value, tone }: { label: string; value: string | number; tone?: 'crit' }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
      <p className="text-xs text-slate-500">{label}</p>
      <p className={cn('text-2xl font-bold tabular', tone === 'crit' && 'text-red-700')}>{value}</p>
    </div>
  )
}

function WorkOrderRow({ wo }: { wo: WorkOrder }) {
  const qc = useQueryClient()
  const techs = useQuery({ queryKey: ['technicians'], queryFn: listTechnicians })
  const upd = useMutation({
    mutationFn: (body: { status?: WoStatus; assignee_id?: number }) => updateWorkOrder(wo.id, body),
    onSuccess: (r) => {
      toast.success(`${r.code}: ${STATUS_LABEL[r.status]}${r.assignee_name ? ` · ${r.assignee_name}` : ''}`)
      qc.invalidateQueries({ queryKey: ['work-orders'] })
      qc.invalidateQueries({ queryKey: ['wo-kpis'] })
      qc.invalidateQueries({ queryKey: ['technicians'] })
      qc.invalidateQueries({ queryKey: ['machines'] })
    },
    onError: (e: Error) => toast.error(e.message),
  })
  return (
    <li className="rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
        <span className={cn('rounded-md border px-1.5 py-0.5 text-xs font-bold', PRIORITY_STYLE[wo.priority])}>{wo.priority}</span>
        <span className="font-mono text-sm font-semibold">{wo.code}</span>
        <Link to={`/machines/${wo.machine_id}`} className="text-sm font-semibold text-brand underline-offset-2 hover:underline">
          {wo.display_name}
        </Link>
        <span className="text-sm text-slate-600">{wo.component_name ?? 'Unknown part'}</span>
        <span
          className={cn(
            'ml-auto rounded-full px-2 py-0.5 text-xs font-medium',
            wo.status === 'done' ? 'bg-ok-bg text-green-800' : wo.status === 'in_progress' ? 'bg-blue-50 text-blue-800' : 'bg-slate-100 text-slate-700',
          )}
        >
          {STATUS_LABEL[wo.status]}
        </span>
      </div>
      <div className="flex flex-col gap-3 border-t border-slate-100 px-4 py-3 text-sm md:flex-row md:items-center">
        <p className="flex-1 text-slate-700">{wo.problem}</p>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs text-slate-500">
            Assigned
            <select
              value={wo.assignee_id ?? ''}
              disabled={wo.status === 'done' || upd.isPending}
              onChange={(e) => upd.mutate({ assignee_id: Number(e.target.value) })}
              className="min-h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-800"
            >
              {wo.assignee_id == null && <option value="">Unassigned</option>}
              {techs.data?.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.skill}, {t.shift})
                </option>
              ))}
            </select>
          </label>
          {wo.status === 'open' && (
            <Button variant="secondary" disabled={upd.isPending} onClick={() => upd.mutate({ status: 'in_progress' })}>
              <Play size={15} aria-hidden /> Start
            </Button>
          )}
          {wo.status !== 'done' && (
            <Button disabled={upd.isPending} onClick={() => upd.mutate({ status: 'done' })}>
              <CheckCircle2 size={15} aria-hidden /> Mark done
            </Button>
          )}
        </div>
      </div>
      <details className="border-t border-slate-100 px-4 py-2 text-sm">
        <summary className="cursor-pointer py-1 text-slate-600">
          Steps and manual pages · {SOURCE_LABEL[wo.source]} · created {fmtTime(wo.created_at)}
          {wo.closed_at ? ` · closed ${fmtTime(wo.closed_at)}` : ''}
        </summary>
        <ol className="mt-2 flex list-decimal flex-col gap-1 ps-5">
          {wo.steps.map((s, i) => (
            <li key={i}>{s}</li>
          ))}
        </ol>
        {wo.citations.length > 0 && (
          <ul className="mt-3 flex flex-col gap-2 pb-2">
            {wo.citations.map((c) => (
              <li key={`${c.manual}-${c.page}`} className="rounded-lg bg-slate-50 p-2">
                <p className="flex items-center gap-1 text-xs font-semibold text-brand">
                  <BookOpen size={13} aria-hidden /> {c.manual} · page {c.page}
                </p>
                <p className="mt-1 line-clamp-3 text-xs text-slate-600">{c.snippet}</p>
              </li>
            ))}
          </ul>
        )}
      </details>
    </li>
  )
}

function AlertsLog() {
  const alerts = useQuery({ queryKey: ['alerts'], queryFn: listAlerts })
  const ch = alerts.data?.channels
  const icon = { email: Mail, whatsapp: MessageCircle, log: ScrollText }
  return (
    <Card
      title={
        <span className="flex items-center gap-1.5">
          <BellRing size={16} aria-hidden /> Alerts
        </span>
      }
    >
      {ch && (
        <div className="mb-3 flex flex-wrap gap-1.5 text-xs">
          {(['email', 'whatsapp', 'log'] as const).map((c) => (
            <span key={c} className={cn('rounded-full px-2 py-0.5', ch[c] ? 'bg-ok-bg text-green-800' : 'bg-slate-100 text-slate-500')}>
              {c === 'log' ? 'In-app log' : c === 'email' ? 'Email' : 'WhatsApp'}: {ch[c] ? 'on' : 'off'}
            </span>
          ))}
        </div>
      )}
      {alerts.isLoading && <Skeleton className="h-24" />}
      {alerts.data && alerts.data.items.length === 0 && (
        <p className="text-sm text-slate-500">No alerts yet. Advance the clock: when a machine turns red, an alert is sent here.</p>
      )}
      <ul className="flex max-h-96 flex-col gap-2 overflow-y-auto">
        {alerts.data?.items.map((a) => {
          const Icon = icon[a.channel]
          return (
            <li key={a.id} className="flex gap-2 text-xs">
              <Icon size={14} className={cn('mt-0.5 shrink-0', a.delivered ? 'text-green-700' : 'text-red-600')} aria-hidden />
              <div>
                <p className="font-medium">
                  M-{String(a.machine_id).padStart(3, '0')} · {a.channel} · {fmtTime(a.created_at)}{' '}
                  {a.delivered ? '' : <span className="text-red-700">(failed)</span>}
                </p>
                {a.error && <p className="text-red-700">{a.error}</p>}
              </div>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}

export function WorkOrdersPage() {
  const [tab, setTab] = useState<(typeof TABS)[number]['key']>('active')
  const wos = useQuery({ queryKey: ['work-orders'], queryFn: () => listWorkOrders() })
  const kpis = useQuery({ queryKey: ['wo-kpis'], queryFn: getWoKpis })
  const shown = (wos.data ?? []).filter((w) => (tab === 'all' ? true : tab === 'done' ? w.status === 'done' : w.status !== 'done'))

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-lg font-bold">Work orders</h1>
      {kpis.data && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Kpi label="Open P1 (urgent)" value={kpis.data.p1_open} tone={kpis.data.p1_open ? 'crit' : undefined} />
          <Kpi label="Active" value={kpis.data.open + kpis.data.in_progress} />
          <Kpi label="Closed" value={kpis.data.done} />
          <Kpi label="Est. downtime cost avoided" value={`PKR ${(kpis.data.pkr_saved_est / 1_000_000).toFixed(1)}M`} />
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <section className="flex flex-col gap-3" aria-label="Work order list">
          <div role="tablist" className="flex gap-1 self-start rounded-lg bg-slate-100 p-1">
            {TABS.map((t) => (
              <button
                key={t.key}
                role="tab"
                type="button"
                aria-selected={tab === t.key}
                onClick={() => setTab(t.key)}
                className={cn('min-h-9 rounded-md px-3 text-sm font-medium', tab === t.key ? 'bg-white shadow-sm' : 'text-slate-600')}
              >
                {t.label}
              </button>
            ))}
          </div>
          {wos.isLoading && <Skeleton className="h-40" />}
          {wos.error && <ErrorState error={wos.error} onRetry={() => wos.refetch()} />}
          {wos.data && shown.length === 0 && (
            <EmptyState>
              {tab === 'done' ? 'No closed work orders yet.' : 'No active work orders. They are created automatically when a machine turns red.'}
            </EmptyState>
          )}
          <ul className="flex flex-col gap-3">
            {shown.map((w) => (
              <WorkOrderRow key={w.id} wo={w} />
            ))}
          </ul>
          {kpis.data && (
            <p className="text-xs text-slate-500">
              Savings estimate: each AI-raised work order assumed to prevent one 8-hour unplanned stop at PKR{' '}
              {(kpis.data.pkr_saved_est / Math.max(kpis.data.downtime_hours_avoided_est, 1)).toLocaleString()} per hour.
            </p>
          )}
        </section>
        <AlertsLog />
      </div>
    </div>
  )
}
