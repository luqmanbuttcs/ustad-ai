import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { BellRing, BookOpen, CheckCircle2, Lightbulb, Loader2, Mail, MessageCircle, Mic, Play, ScrollText, Search, Square } from 'lucide-react'
import { getWoKpis, listAlerts, listKnowledge, listTechnicians, listWorkOrders, updateWorkOrder } from '../../api'
import type { TeamFix, WorkOrder, WoStatus } from '../../api/types'
import { Button, Card, EmptyState, ErrorState, Skeleton } from '../../components/ui'
import { cn, fmtDate, fmtTime, isUrduScript } from '../../lib/utils'
import { useVoice } from '../../lib/useVoice'

const PRIORITY_STYLE: Record<WorkOrder['priority'], string> = {
  P1: 'bg-crit-bg text-red-800 border-red-200',
  P2: 'bg-warn-bg text-warn-text border-amber-200',
  P3: 'bg-slate-100 text-slate-700 border-slate-200',
}
const STATUS_LABEL: Record<WoStatus, string> = { open: 'Open', in_progress: 'In progress', done: 'Done' }
const SOURCE_LABEL: Record<WorkOrder['source'], string> = { auto_alert: 'Auto (AI alert)', chat: 'From assistant', manual: 'Manual', history: 'Past repair (register)' }
const TABS = [
  { key: 'active', label: 'Active' },
  { key: 'done', label: 'Done' },
  { key: 'all', label: 'All' },
  { key: 'know', label: 'Team know-how' },
] as const

function Kpi({ label, value, tone }: { label: string; value: string | number; tone?: 'crit' }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
      <p className="text-xs text-slate-500">{label}</p>
      <p className={cn('text-2xl font-bold tabular', tone === 'crit' && 'text-red-700')}>{value}</p>
    </div>
  )
}

type CloseBody = { status: 'done'; root_cause?: string; fix_notes?: string; parts_used?: string }

/** Closing asks what was wrong and what fixed it: that turns into searchable team know-how. */
function CloseDialog({ wo, open, onClose, onSave, saving }: { wo: WorkOrder; open: boolean; onClose: () => void; onSave: (b: CloseBody) => void; saving: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [notes, setNotes] = useState('')
  const voice = useVoice((t) => setNotes((n) => (n ? `${n} ${t}` : t)))
  useEffect(() => {
    if (open && !ref.current?.open) ref.current?.showModal()
    if (!open && ref.current?.open) ref.current.close()
  }, [open])
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    onSave({ status: 'done', root_cause: String(f.get('root_cause') || ''), fix_notes: notes, parts_used: String(f.get('parts_used') || '') })
  }
  return (
    <dialog ref={ref} onClose={onClose} closedby="any" aria-labelledby={`close-${wo.id}`} className="m-auto w-[min(560px,94vw)] rounded-xl p-0 shadow-xl">
      <form onSubmit={submit} className="flex flex-col gap-3 p-5 text-sm">
        <h1 id={`close-${wo.id}`} className="text-base font-semibold">
          Close {wo.code} · {wo.display_name}
        </h1>
        <p className="text-slate-600">
          What fixed it? Your note is saved to the team know-how, so the next technician (and Ustad) can learn from it. Urdu, Roman Urdu or English.
        </p>
        <label className="flex flex-col gap-1">
          <span className="font-medium">What was wrong? (root cause)</span>
          <input name="root_cause" maxLength={200} dir="auto" placeholder="e.g. Coupling spider phata hua tha" className="min-h-10 rounded-lg border border-slate-300 px-2" />
        </label>
        <div className="flex flex-col gap-1">
          <label htmlFor={`notes-${wo.id}`} className="font-medium">
            What did you do?
          </label>
          <div className="flex items-start gap-2">
            <textarea
              id={`notes-${wo.id}`}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              maxLength={2000}
              dir="auto"
              placeholder="Type, or tap the mic and speak / bol kar likhwayein"
              className={cn('flex-1 resize-none rounded-lg border border-slate-300 px-2 py-1.5', isUrduScript(notes) && 'urdu')}
            />
            {voice.supported && (
              <Button
                variant="secondary"
                onClick={voice.toggle}
                disabled={voice.state === 'transcribing'}
                className={cn('min-h-10 px-3', voice.state === 'recording' && 'animate-pulse border-red-300 text-red-700')}
                aria-label={voice.state === 'recording' ? 'Stop recording' : 'Dictate the fix notes'}
              >
                {voice.state === 'recording' ? <Square size={16} aria-hidden /> : voice.state === 'transcribing' ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Mic size={16} aria-hidden />}
              </Button>
            )}
          </div>
        </div>
        <label className="flex flex-col gap-1">
          <span className="font-medium">Parts used (optional)</span>
          <input name="parts_used" maxLength={200} dir="auto" placeholder="e.g. Bearing 6309" className="min-h-10 rounded-lg border border-slate-300 px-2" />
        </label>
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="ghost" onClick={() => ref.current?.close()}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving || !notes.trim()}>
            <CheckCircle2 size={15} aria-hidden /> Save and close
          </Button>
        </div>
      </form>
    </dialog>
  )
}

function FixNote({ f }: { f: Pick<TeamFix, 'root_cause' | 'fix_notes' | 'parts_used'> & { technician?: string | null } }) {
  return (
    <div className="flex items-start gap-2 rounded-lg bg-teal-50 p-2.5 text-sm">
      <Lightbulb size={16} className="mt-0.5 shrink-0 text-brand" aria-hidden />
      <div className="flex flex-col gap-0.5" dir="auto">
        {f.root_cause && (
          <p>
            <span className="font-semibold">Cause:</span> {f.root_cause}
          </p>
        )}
        <p>
          <span className="font-semibold">Fix{f.technician ? ` by ${f.technician}` : ''}:</span> {f.fix_notes}
        </p>
        {f.parts_used && <p className="text-xs text-slate-600">Parts: {f.parts_used}</p>}
      </div>
    </div>
  )
}

function KnowHow() {
  const [q, setQ] = useState('')
  const [term, setTerm] = useState('')
  const fixes = useQuery({ queryKey: ['knowledge', term], queryFn: () => listKnowledge(term) })
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-slate-600">
        Every repair a technician closes with a note lands here, and Ustad quotes it in answers and new work orders. The knowledge stays in the factory, even when people leave.
      </p>
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault()
          setTerm(q.trim())
        }}
        className="flex gap-2"
      >
        <label className="flex-1">
          <span className="sr-only">Search past fixes</span>
          <input value={q} onChange={(e) => setQ(e.target.value)} dir="auto" placeholder="Search fixes: bearing, seal, garam, coupling…" className="min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm" />
        </label>
        <Button type="submit" variant="secondary">
          <Search size={15} aria-hidden /> Search
        </Button>
      </form>
      {fixes.isLoading && <Skeleton className="h-32" />}
      {fixes.error && <ErrorState error={fixes.error} onRetry={() => fixes.refetch()} />}
      {fixes.data && fixes.data.length === 0 && <EmptyState>No fixes match. Try another word.</EmptyState>}
      <ul className="flex flex-col gap-2">
        {fixes.data?.map((f) => (
          <li key={f.code} className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3">
            <p className="flex flex-wrap items-center gap-x-2 text-sm">
              <span className="font-mono font-semibold">{f.code}</span>
              <Link to={`/machines/${f.machine_id}`} className="font-semibold text-brand hover:underline">
                {f.display_name}
              </Link>
              <span className="text-slate-600">{f.component_name ?? 'Unknown part'}</span>
              <span className="ml-auto text-xs text-slate-500">
                {f.technician ?? 'Unknown'} · {fmtDate(f.date)}
              </span>
            </p>
            <FixNote f={f} />
          </li>
        ))}
      </ul>
    </div>
  )
}

function WorkOrderRow({ wo }: { wo: WorkOrder }) {
  const qc = useQueryClient()
  const techs = useQuery({ queryKey: ['technicians'], queryFn: listTechnicians })
  const [closing, setClosing] = useState(false)
  const upd = useMutation({
    mutationFn: (body: { status?: WoStatus; assignee_id?: number } & Partial<Omit<CloseBody, 'status'>>) => updateWorkOrder(wo.id, body),
    onSuccess: (r) => {
      setClosing(false)
      if (r.fix_notes && r.status === 'done') qc.invalidateQueries({ queryKey: ['knowledge'] })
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
            <Button disabled={upd.isPending} onClick={() => setClosing(true)}>
              <CheckCircle2 size={15} aria-hidden /> Mark done
            </Button>
          )}
        </div>
      </div>
      {wo.fix_notes && (
        <div className="border-t border-slate-100 px-4 py-2">
          <FixNote f={{ ...wo, fix_notes: wo.fix_notes, technician: wo.assignee_name }} />
        </div>
      )}
      <CloseDialog wo={wo} open={closing} onClose={() => setClosing(false)} onSave={(b) => upd.mutate(b)} saving={upd.isPending} />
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
  const know = tab === 'know'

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
          {know && <KnowHow />}
          {!know && wos.isLoading && <Skeleton className="h-40" />}
          {!know && wos.error && <ErrorState error={wos.error} onRetry={() => wos.refetch()} />}
          {!know && wos.data && shown.length === 0 && (
            <EmptyState>
              {tab === 'done' ? 'No closed work orders yet.' : 'No active work orders. They are created automatically when a machine turns red.'}
            </EmptyState>
          )}
          <ul className="flex flex-col gap-3" hidden={know}>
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
