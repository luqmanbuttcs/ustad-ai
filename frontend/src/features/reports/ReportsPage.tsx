import { useQuery } from '@tanstack/react-query'
import { getModelReport } from '../../api'
import { Card, ErrorState, Skeleton } from '../../components/ui'
import { pct } from '../../lib/utils'

const COMP: Record<string, string> = { comp1: 'Motor winding / electrical', comp2: 'Rotor / coupling', comp3: 'Pump impeller / seal', comp4: 'Bearings' }

export function ReportsPage() {
  const q = useQuery({ queryKey: ['report', 'model'], queryFn: getModelReport, staleTime: Infinity })
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />
  if (!q.data) return <Skeleton className="h-96" />
  const r = q.data
  const [[tn, fp], [fn, tp]] = r.binary.confusion
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-xl font-bold">Model accuracy</h1>
        <p className="text-sm text-slate-600">
          Predicts a failure in the next {r.horizon_hours} h for every machine-hour. Trained on {r.train_period}, thresholds tuned on {r.val_period}, tested on unseen{' '}
          {r.test_period}.
        </p>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          ['Precision', r.binary.precision],
          ['Recall', r.binary.recall],
          ['F1 score', r.binary.f1],
          ['Failures caught', r.events.event_recall],
        ].map(([k, v]) => (
          <Card key={k as string}>
            <div className="text-xs text-slate-500">{k}</div>
            <div className="text-3xl font-bold tabular">{(v as number).toFixed(k === 'Failures caught' ? 2 : 3)}</div>
          </Card>
        ))}
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Confusion matrix (test set, machine-hours)">
          <table className="w-full text-center text-sm tabular">
            <thead className="text-xs text-slate-500">
              <tr>
                <th />
                <th className="py-1">Predicted OK</th>
                <th className="py-1">Predicted failure</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th className="py-2 text-xs text-slate-500">Actually OK</th>
                <td className="bg-ok-bg py-2">{tn.toLocaleString()}</td>
                <td className="bg-warn-bg py-2">{fp.toLocaleString()}</td>
              </tr>
              <tr>
                <th className="py-2 text-xs text-slate-500">Actually failed</th>
                <td className="bg-crit-bg py-2">{fn.toLocaleString()}</td>
                <td className="bg-ok-bg py-2">{tp.toLocaleString()}</td>
              </tr>
            </tbody>
          </table>
          <p className="mt-2 text-xs text-slate-500">
            {r.events.caught} of {r.events.failures} real failures were flagged critical, on average {r.events.avg_lead_hours} h before they happened.
          </p>
        </Card>
        <Card title="Compared with">
          <table className="w-full text-sm tabular">
            <thead className="text-left text-xs text-slate-500">
              <tr>
                <th className="py-1">System</th>
                <th>Precision</th>
                <th>Recall</th>
                <th>F1</th>
              </tr>
            </thead>
            <tbody>
              <tr className="font-semibold">
                <td className="py-1">UstadAI (model + sensor guardrails)</td>
                <td>{r.binary.precision.toFixed(3)}</td>
                <td>{r.binary.recall.toFixed(3)}</td>
                <td>{r.binary.f1.toFixed(3)}</td>
              </tr>
              <tr>
                <td className="py-1">XGBoost only</td>
                <td>{r.model_only.precision.toFixed(3)}</td>
                <td>{r.model_only.recall.toFixed(3)}</td>
                <td>{r.model_only.f1.toFixed(3)}</td>
              </tr>
              <tr className="text-slate-500">
                <td className="py-1">Baseline: {r.baseline.name}</td>
                <td>{r.baseline.precision.toFixed(3)}</td>
                <td>{r.baseline.recall.toFixed(3)}</td>
                <td>{r.baseline.f1.toFixed(3)}</td>
              </tr>
            </tbody>
          </table>
          <h3 className="mt-4 mb-1 text-xs font-semibold text-slate-600">Which part fails (when flagged)</h3>
          <table className="w-full text-sm tabular">
            <tbody>
              {Object.entries(r.per_component).map(([c, v]) => (
                <tr key={c}>
                  <td className="py-0.5">{COMP[c] ?? c}</td>
                  <td>F1 {v.f1.toFixed(2)}</td>
                  <td className="text-slate-500">{v.support} hrs</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-slate-500">
            Status bands: watch from {pct(r.thresholds.yellow)}, critical from {pct(r.thresholds.red)} risk.
          </p>
        </Card>
      </div>
    </div>
  )
}
