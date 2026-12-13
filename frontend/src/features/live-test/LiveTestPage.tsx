import { useRef, useState, type DragEvent, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Download, Upload } from 'lucide-react'
import { postRows, uploadCsv } from '../../api'
import type { TelemetryResult } from '../../api/types'
import { Button, Card, StatusBadge } from '../../components/ui'
import { cn, fmtTime, pct } from '../../lib/utils'

const SAMPLE = `datetime,machineID,volt,rotate,pressure,vibration
2015-12-01 01:00:00,10,170.2,448.1,101.3,62.5
2015-12-01 02:00:00,10,171.0,446.0,99.8,64.9
2015-12-01 03:00:00,10,169.5,450.2,100.6,67.1
2015-12-01 04:00:00,10,170.8,447.9,100.1,69.4
2015-12-01 05:00:00,10,170.1,449.0,99.5,71.2
2015-12-01 06:00:00,10,170.4,448.5,100.9,73.0
2015-12-01 06:00:00,20,171.3,452.0,99.4,40.1
`

function Results({ r }: { r: TelemetryResult }) {
  return (
    <Card title={`Scored ${r.results.length} machine(s) from ${r.accepted} row(s)`}>
      {(r.rejected.length > 0 || r.fixed.length > 0) && (
        <div className="mb-3 rounded-lg bg-warn-bg p-3 text-xs text-warn-text">
          {r.rejected.length > 0 && <p>Rejected rows: {r.rejected.map((x) => `#${x.row + 1} (${x.reason})`).join(', ')}</p>}
          {r.fixed.length > 0 && <p>Auto-fixed: {r.fixed.map((x) => `row ${x.row + 1} ${x.field}: ${x.action.replaceAll('_', ' ')}`).join('; ')}</p>}
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-slate-500">
            <tr>
              <th className="py-2 pr-3">Machine</th>
              <th className="py-2 pr-3">Status</th>
              <th className="py-2 pr-3">Risk (24 h)</th>
              <th className="py-2 pr-3">Likely part</th>
              <th className="py-2 pr-3">Why</th>
              <th className="py-2">Scored at</th>
            </tr>
          </thead>
          <tbody>
            {r.results.map((s) => (
              <tr key={s.machine_id} className="border-t border-slate-100 align-top">
                <td className="py-2 pr-3 font-medium">
                  <Link className="text-brand underline" to={`/machines/${s.machine_id}`}>
                    {s.display_name}
                  </Link>
                  {s.low_history && <div className="text-[11px] text-warn-text">little history</div>}
                </td>
                <td className="py-2 pr-3">
                  <StatusBadge status={s.status} />
                  {s.previous_status && s.previous_status !== s.status && <div className="text-[11px] text-slate-500">was {s.previous_status}</div>}
                </td>
                <td className="py-2 pr-3 tabular">{pct(s.risk)}</td>
                <td className="py-2 pr-3">{s.component_name ?? '—'}</td>
                <td className="py-2 pr-3 text-xs">{s.reasons.map((x) => x.text).join(' · ') || '—'}</td>
                <td className="py-2 text-xs text-slate-500">{fmtTime(s.scored_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  )
}

export function LiveTestPage() {
  const qc = useQueryClient()
  const fileRef = useRef<HTMLInputElement>(null)
  const [drag, setDrag] = useState(false)
  const [result, setResult] = useState<TelemetryResult | null>(null)
  const [tab, setTab] = useState<'csv' | 'form'>('csv')

  const done = (r: TelemetryResult) => {
    setResult(r)
    qc.invalidateQueries({ queryKey: ['machines'] })
    qc.invalidateQueries({ queryKey: ['machine'] })
    const reds = r.results.filter((s) => s.status === 'red').length
    toast.success(`Scored ${r.results.length} machine(s)${reds ? `, ${reds} critical` : ''}`)
  }
  const upload = useMutation({ mutationFn: uploadCsv, onSuccess: done, onError: (e: Error) => toast.error(e.message) })
  const rows = useMutation({ mutationFn: postRows, onSuccess: done, onError: (e: Error) => toast.error(e.message) })

  const onFile = (f: File | undefined) => {
    if (!f) return
    if (!f.name.toLowerCase().endsWith('.csv')) return toast.error('Please choose a .csv file')
    if (f.size > 5 * 1024 * 1024) return toast.error('File is larger than 5 MB')
    upload.mutate(f)
  }
  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setDrag(false)
    onFile(e.dataTransfer.files[0])
  }
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    rows.mutate([
      {
        datetime: String(f.get('datetime')),
        machineID: Number(f.get('machineID')),
        volt: Number(f.get('volt')),
        rotate: Number(f.get('rotate')),
        pressure: Number(f.get('pressure')),
        vibration: Number(f.get('vibration')),
      },
    ])
  }
  const sampleHref = `data:text/csv;charset=utf-8,${encodeURIComponent(SAMPLE)}`

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-xl font-bold">Live test: score new sensor rows</h1>
        <p className="text-sm text-slate-600">
          Columns: <code>datetime, machineID, volt, rotate, pressure, vibration</code> (Azure dataset format). Rows are scored straight away; a
          critical machine triggers the same work order and alert flow as the live plant.
        </p>
      </div>
      <div role="tablist" className="flex gap-1">
        {(['csv', 'form'] as const).map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            type="button"
            onClick={() => setTab(t)}
            className={cn('min-h-10 rounded-lg px-4 text-sm font-medium', tab === t ? 'bg-brand text-white' : 'bg-white text-slate-700 border border-slate-300')}
          >
            {t === 'csv' ? 'Upload CSV' : 'Single row'}
          </button>
        ))}
      </div>

      {tab === 'csv' ? (
        <Card>
          <div
            onDragOver={(e) => {
              e.preventDefault()
              setDrag(true)
            }}
            onDragLeave={() => setDrag(false)}
            onDrop={onDrop}
            className={cn('flex flex-col items-center gap-3 rounded-xl border-2 border-dashed p-8 text-center', drag ? 'border-brand bg-teal-50' : 'border-slate-300')}
          >
            <Upload aria-hidden className="text-slate-400" />
            <p className="text-sm text-slate-600">Drop a CSV here, or</p>
            <input ref={fileRef} type="file" accept=".csv,text/csv" className="sr-only" id="csv" onChange={(e) => onFile(e.target.files?.[0])} />
            <Button onClick={() => fileRef.current?.click()} disabled={upload.isPending}>
              {upload.isPending ? 'Scoring…' : 'Choose file'}
            </Button>
            <a href={sampleHref} download="ustad_sample_rows.csv" className="inline-flex items-center gap-1 text-xs text-brand underline">
              <Download size={14} aria-hidden /> Download a sample file (machine 10 with rising vibration)
            </a>
          </div>
        </Card>
      ) : (
        <Card>
          <form onSubmit={onSubmit} className="grid gap-3 sm:grid-cols-3">
            {[
              { name: 'machineID', label: 'Machine ID', type: 'number', min: 1, max: 9999, def: '10' },
              { name: 'datetime', label: 'Date & time', type: 'datetime-local', def: '2015-12-01T07:00' },
              { name: 'volt', label: 'Voltage (V)', type: 'number', min: 0, max: 400, def: '170', step: '0.1' },
              { name: 'rotate', label: 'Rotation (rpm)', type: 'number', min: 0, max: 1000, def: '446', step: '0.1' },
              { name: 'pressure', label: 'Pressure (psi)', type: 'number', min: 0, max: 300, def: '100', step: '0.1' },
              { name: 'vibration', label: 'Vibration (mm/s)', type: 'number', min: 0, max: 150, def: '40', step: '0.1' },
            ].map((f) => (
              <label key={f.name} className="flex flex-col gap-1 text-sm">
                {f.label}
                <input
                  name={f.name}
                  type={f.type}
                  min={f.min}
                  max={f.max}
                  step={f.step}
                  defaultValue={f.def}
                  required
                  className="min-h-10 rounded-lg border border-slate-300 px-3 user-invalid:border-red-500"
                />
              </label>
            ))}
            <div className="sm:col-span-3">
              <Button type="submit" disabled={rows.isPending}>
                {rows.isPending ? 'Scoring…' : 'Score this row'}
              </Button>
            </div>
          </form>
        </Card>
      )}
      {result && <Results r={result} />}
    </div>
  )
}
