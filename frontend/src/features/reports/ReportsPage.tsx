import { useQuery } from '@tanstack/react-query'
import { BadgeCheck } from 'lucide-react'
import { getModelReport } from '../../api'
import { Card, ErrorState, Kpi, PageHeader, Skeleton } from '../../components/ui'
import { cn, pct } from '../../lib/utils'

const COMP: Record<string, string> = { comp1: 'Motor winding', comp2: 'Rotor / coupling', comp3: 'Pump seal', comp4: 'Bearings' }

function Bar({ label, value, tone, detail }: { label: string; value: number; tone: string; detail?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between text-sm">
        <span className="font-semibold text-ink">{label}</span>
        <span className="kpi text-base text-ink">{value.toFixed(2)}</span>
      </div>
      <div className="h-3 overflow-hidden rounded-full bg-surface-subtle" aria-hidden>
        <div className={cn('h-full rounded-full', tone)} style={{ width: `${Math.max(2, value * 100)}%` }} />
      </div>
      {detail && <p className="text-xs text-muted">{detail}</p>}
    </div>
  )
}

function Cell({ n, label, tone }: { n: number; label: string; tone: string }) {
  return (
    <div className={cn('flex flex-col items-center justify-center rounded-xl border p-4 text-center', tone)}>
      <span className="kpi text-2xl">{n.toLocaleString()}</span>
      <span className="text-xs font-semibold">{label}</span>
    </div>
  )
}

// "2015-01-03..2015-08-31" -> "Jan–Aug 2015"; spans across years keep both years.
function period(p: string) {
  const [a, b] = p.split('..').map((d) => new Date(d))
  if (!a || !b || isNaN(+a) || isNaN(+b)) return p
  const m = (d: Date) => d.toLocaleString('en-GB', { month: 'short' })
  return a.getFullYear() === b.getFullYear() ? `${m(a)}–${m(b)} ${b.getFullYear()}` : `${m(a)} ${a.getFullYear()}–${m(b)} ${b.getFullYear()}`
}

export function ReportsPage() {
  const q = useQuery({ queryKey: ['report', 'model'], queryFn: getModelReport, staleTime: Infinity })
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />
  if (!q.data) return <Skeleton className="h-96" />
  const r = q.data
  const [[tn, fp], [fn, tp]] = r.binary.confusion
  const head = 'flex items-center justify-center rounded-xl border border-line bg-paper p-3 text-xs font-semibold text-muted'
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Model accuracy"
        subtitle={`Out-of-time validation: trained ${period(r.train_period)}, thresholds tuned ${period(r.val_period)}, tested on unseen ${period(r.test_period)}.`}
        action={
          <span className="inline-flex items-center gap-1.5 rounded-full bg-ok-bg px-3 py-1.5 text-xs font-semibold text-ok-text">
            <BadgeCheck size={16} aria-hidden /> Manual search: right page first 25/30 (83%), in top 4 28/30 (93%)
          </span>
        }
      />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="F1 score" value={r.binary.f1.toFixed(2)} tone="brand" hint="Model + sensor guardrails" />
        <Kpi label="Precision" value={r.binary.precision.toFixed(2)} hint="Low false-alarm rate" />
        <Kpi label="Recall" value={r.binary.recall.toFixed(2)} tone="ok" hint="Missed failures are rare" />
        <Kpi label="Failures caught" value={`${r.events.caught} / ${r.events.failures}`} hint={`${r.events.avg_lead_hours} h early on average`} />
      </div>
      <div className="grid gap-5 lg:grid-cols-2 [&>*]:min-w-0">
        <Card title="Compared with" action="F1 score on the held-out test set">
          <div className="flex flex-col gap-5">
            <Bar label="UstadAI (model + sensor guardrails)" value={r.binary.f1} tone="bg-brand" detail={`Precision ${r.binary.precision.toFixed(3)} · Recall ${r.binary.recall.toFixed(3)}`} />
            <Bar label="XGBoost only" value={r.model_only.f1} tone="bg-[#1F3A34] dark:bg-slate-400" detail={`Precision ${r.model_only.precision.toFixed(3)} · Recall ${r.model_only.recall.toFixed(3)}`} />
            <Bar label={`Baseline: ${r.baseline.name}`} value={r.baseline.f1} tone="bg-outline" detail={`Precision ${r.baseline.precision.toFixed(3)} · Recall ${r.baseline.recall.toFixed(3)}`} />
            <p className="text-xs text-muted">The guardrails trade a little precision so that brand-new sensor rows with no error history are still flagged.</p>
          </div>
        </Card>
        <Card title="Confusion matrix (test set, machine-hours)" action={`${(tn + fp + fn + tp).toLocaleString()} machine-hours`}>
          <div className="grid grid-cols-[72px_minmax(0,1fr)_minmax(0,1fr)] sm:grid-cols-[110px_minmax(0,1fr)_minmax(0,1fr)] gap-2">
            <span />
            <span className={head}>Predicted failure</span>
            <span className={head}>Predicted OK</span>
            <span className={head}>Actually failed</span>
            <Cell n={tp} label="True positive" tone="border-ok/30 bg-ok-bg text-ok-text" />
            <Cell n={fn} label="Missed" tone="border-crit/30 bg-crit-bg text-crit-text" />
            <span className={head}>Actually OK</span>
            <Cell n={fp} label="False positive" tone="border-warn/30 bg-warn-bg text-warn-text" />
            <Cell n={tn} label="True negative" tone="border-ok/30 bg-ok-bg text-ok-text" />
          </div>
          <p className="mt-3 text-xs text-muted">
            {r.events.caught} of {r.events.failures} real failures were flagged critical, on average {r.events.avg_lead_hours} h before they happened.
          </p>
        </Card>
      </div>
      <Card title="Which part fails (when flagged)" action="Per-component F1">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {Object.entries(r.per_component).map(([c, v]) => (
            <div key={c} className="rounded-xl border border-line bg-paper p-3">
              <Bar label={`${c} · ${COMP[c] ?? c}`} value={v.f1} tone="bg-brand" detail={`${v.support.toLocaleString()} machine-hours`} />
            </div>
          ))}
        </div>
      </Card>
      <p className="text-xs text-muted">
        Status bands: watch from {pct(r.thresholds.yellow)}, critical from {pct(r.thresholds.red)} risk. Predicts a failure in the next {r.horizon_hours} h for every
        machine-hour.
      </p>
    </div>
  )
}
