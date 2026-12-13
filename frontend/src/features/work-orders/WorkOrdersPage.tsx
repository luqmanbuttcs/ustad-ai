import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useApp } from '../../store'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { AlertCircle, BookOpen, CheckCircle2, CircleCheck, Lightbulb, Loader2, Mail, MessageCircle, Mic, PiggyBank, Play, ScrollText, Search, Square, Users } from 'lucide-react'
import { getWoKpis, listAlerts, listKnowledge, listTechnicians, listWorkOrders, updateWorkOrder } from '../../api'
import type { TeamFix, WorkOrder, WoStatus } from '../../api/types'
import { Button, Card, EmptyState, ErrorState, Kpi, PageHeader, Skeleton, Tabs } from '../../components/ui'
import { cn, fmtDate, fmtTime, isUrduScript } from '../../lib/utils'
import { useVoice } from '../../lib/useVoice'

const PRIORITY_STYLE: Record<WorkOrder['priority'], string> = {
  P1: 'bg-crit-bg text-crit-text',
  P2: 'bg-warn-bg text-warn-text',
  P3: 'bg-surface-subtle text-muted',
}
const STATUS_LABEL: Record<WoStatus, string> = { open: 'Open', in_progress: 'In progress', done: 'Done' }
const SOURCE_LABEL: Record<WorkOrder['source'], string> = { auto_alert: 'Auto (AI alert)', chat: 'From assistant', manual: 'Manual', history: 'Past repair (register)' }
const TABS = [
  { key: 'active', label: 'Active' },
  { key: 'done', label: 'Done' },
  { key: 'all', label: 'All' },
  { key: 'know', label: <><span className="sm:hidden">Know-how</span><span className="hidden sm:inline">Team know-how</span></> },
] as const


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
    <div className="flex items-start gap-2 rounded-xl border border-brand/25 bg-brand-soft/50 p-3 text-sm text-ink">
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
          <li key={f.code} className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-card px-4 py-3">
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
  const markTour = useApp((s) => s.markTour)
  const upd = useMutation({
    mutationFn: (body: { status?: WoStatus; assignee_id?: number } & Partial<Omit<CloseBody, 'status'>>) => updateWorkOrder(wo.id, body),
    onSuccess: (r) => {
      setClosing(false)
      if (r.status === 'done') markTour('close')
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
    <li className={cn('rounded-xl border border-line bg-card', wo.priority === 'P1' && wo.status !== 'done' && 'border-l-4 border-l-crit')}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 pt-4 sm:px-5">
        <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold', PRIORITY_STYLE[wo.priority])}>
          {wo.priority === 'P1' && <AlertCircle size={14} aria-hidden />} {wo.priority}
        </span>
        <span className="font-display text-lg font-semibold text-ink">{wo.code}</span>
        <Link to={`/machines/${wo.machine_id}`} className="rounded-md bg-ok-bg px-1.5 py-0.5 font-mono text-xs font-semibold text-brand-dark hover:underline">
          {wo.display_name}
        </Link>
        <span className="text-sm text-muted">{wo.component_name ?? 'Unknown part'}</span>
        <span
          className={cn(
            'ml-auto rounded-full px-2.5 py-0.5 text-xs font-semibold',
            wo.status === 'done' ? 'bg-ok-bg text-ok-text' : wo.status === 'in_progress' ? 'bg-warn-bg text-warn-text' : 'bg-surface-subtle text-ink',
          )}
        >
          {STATUS_LABEL[wo.status]}
        </span>
      </div>
      <p className="px-4 pt-2 pb-3 text-sm text-ink sm:px-5">{wo.problem}</p>
      <div className="mx-4 sm:mx-5 flex flex-col gap-3 border-t border-line py-3 text-sm md:flex-row md:items-center">
        <span className="flex-1" />
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <label className="flex w-full min-w-0 items-center gap-2 text-xs font-medium text-muted sm:w-auto">
            Assigned
            <select
              value={wo.assignee_id ?? ''}
              disabled={wo.status === 'done' || upd.isPending}
              onChange={(e) => upd.mutate({ assignee_id: Number(e.target.value) })}
              className="min-h-10 min-w-0 flex-1 rounded-lg border border-line bg-card px-3 text-sm text-ink"
            >
              {wo.assignee_id == null && <option value="">Unassigned</option>}
              {techs.data?.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.skill}){t.shift ? ` · ${t.shift}` : ''}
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
        <div className="px-5 pb-3">
          <FixNote f={{ ...wo, fix_notes: wo.fix_notes, technician: wo.assignee_name }} />
        </div>
      )}
      <CloseDialog wo={wo} open={closing} onClose={() => setClosing(false)} onSave={(b) => upd.mutate(b)} saving={upd.isPending} />
      <details className="mx-5 mb-4 rounded-xl border border-line bg-paper px-4 py-2 text-sm">
        <summary className="cursor-pointer py-1.5 text-xs font-semibold text-ink">
          Steps and manual pages · {SOURCE_LABEL[wo.source]} · created {fmtTime(wo.created_at)}
          {wo.closed_at ? ` · closed ${fmtTime(wo.closed_at)}` : ''}
        </summary>
        <ol className="mt-2 flex list-decimal flex-col gap-1.5 ps-5 text-ink">
          {wo.steps.map((s, i) =>
            s.startsWith('Team tip') ? (
              <li key={i} className="-ms-5 mt-1 flex list-none gap-2 rounded-xl border border-brand/30 bg-brand-soft/50 p-3">
                <Lightbulb size={18} className="shrink-0 text-brand" aria-hidden />
                <span>
                  <b>Team tip:</b> {s.replace(/^Team tip \([^)]*\):\s*/, '')}
                </span>
              </li>
            ) : (
              <li key={i}>{s}</li>
            ),
          )}
        </ol>
        {wo.citations.length > 0 && (
          <ul className="mt-3 flex flex-col gap-2 pb-2">
            {wo.citations.map((c) => (
              <li key={`${c.manual}-${c.page}`} className="rounded-xl border border-line bg-card p-3">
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
    <Card title="Alerts" action="Auto-dispatch">
      {ch && (
        <div className="mb-3 flex flex-wrap gap-1.5 text-xs">
          {(['email', 'whatsapp', 'log'] as const).map((c) => (
            <span key={c} className={cn('rounded-lg px-2.5 py-1 font-semibold', ch[c] ? 'bg-ok-bg text-ok-text' : 'bg-surface-subtle text-muted')}>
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
            <li key={a.id} className={cn('flex gap-2.5 rounded-lg p-2 text-[13px]', !a.delivered && 'bg-crit-bg')}>
              <Icon size={18} className={cn('mt-0.5 shrink-0', a.delivered ? 'text-ok' : 'text-crit')} aria-hidden />
              <div>
                <p className={cn('font-medium', a.delivered ? 'text-ink' : 'text-crit-text')}>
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
    <div className="flex flex-col gap-5">
      <PageHeader title="Work orders" subtitle="Assign technicians, track active repairs, and capture floor know-how" />
      {kpis.data && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Kpi label="Urgent (P1)" value={kpis.data.p1_open} tone={kpis.data.p1_open ? 'crit' : undefined} hint={`${kpis.data.auto_created} auto-raised from critical alerts`} badge={<span className="inline-flex items-center gap-1 rounded-full bg-crit-bg px-2 py-0.5 text-xs font-bold text-crit-text"><AlertCircle size={14} aria-hidden /> P1</span>} />
          <Kpi label="Active" value={kpis.data.open + kpis.data.in_progress} hint={`${kpis.data.open} open · ${kpis.data.in_progress} in progress`} icon={<Users size={20} aria-hidden />} />
          <Kpi label="Closed" value={kpis.data.done} hint={kpis.data.mean_hours_to_close != null ? `${kpis.data.mean_hours_to_close} h average to close` : 'None closed yet'} icon={<CircleCheck size={20} aria-hidden />} />
          <Kpi label="Downtime cost saved" value={`PKR ${(kpis.data.pkr_saved_est / 1_000_000).toFixed(1)}M`} hint="8 h stop avoided per AI-raised order" icon={<PiggyBank size={20} aria-hidden />} />
        </div>
      )}
      <div className="grid gap-5 lg:grid-cols-[1fr_380px] [&>*]:min-w-0">
        <section className="flex flex-col gap-4" aria-label="Work order list">
          <Tabs label="Work order view" value={tab} onChange={setTab} tabs={TABS.map((t) => ({ key: t.key, label: t.key === 'active' && wos.data ? `${t.label} (${wos.data.filter((w) => w.status !== 'done').length})` : t.label }))} />
          {know && <KnowHow />}
          {!know && wos.isLoading && <Skeleton className="h-40" />}
          {!know && wos.error && <ErrorState error={wos.error} onRetry={() => wos.refetch()} />}
          {!know && wos.data && shown.length === 0 && (
            <EmptyState>
              {tab === 'done' ? 'No closed work orders yet.' : 'No active work orders. They are created automatically when a machine turns red.'}
            </EmptyState>
          )}
          <ul className="flex flex-col gap-4" hidden={know}>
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
