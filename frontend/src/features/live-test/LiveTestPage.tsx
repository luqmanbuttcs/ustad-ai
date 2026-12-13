import { useRef, useState, type DragEvent, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { AlertCircle, CloudUpload, FileSpreadsheet, FileText, FolderOpen, SlidersHorizontal, Wand2 } from 'lucide-react'
import { postRows, uploadCsv } from '../../api'
import type { TelemetryResult } from '../../api/types'
import { Button, Card, PageHeader, StatusBadge, Tabs } from '../../components/ui'
import { cn, pct, STATUS_META } from '../../lib/utils'

const SAMPLE = `datetime,machineID,volt,rotate,pressure,vibration
2015-12-01 01:00:00,10,170.2,448.1,101.3,62.5
2015-12-01 02:00:00,10,171.0,446.0,99.8,64.9
2015-12-01 03:00:00,10,169.5,450.2,100.6,67.1
2015-12-01 04:00:00,10,170.8,447.9,100.1,69.4
2015-12-01 05:00:00,10,170.1,449.0,99.5,71.2
2015-12-01 06:00:00,10,170.4,448.5,100.9,73.0
2015-12-01 06:00:00,20,171.3,452.0,99.4,40.1
`

const STATUS_NAME = { red: 'Critical', yellow: 'Watch', green: 'Healthy' } as const

function Results({ r }: { r: TelemetryResult }) {
  const notes = r.fixed.length + r.rejected.length
  return (
    <div className={cn('grid gap-5', notes > 0 && 'xl:grid-cols-[1fr_380px]')}>
      <section className="overflow-hidden rounded-xl border border-line bg-white">
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <h2 className="font-display text-lg font-semibold text-ink">Scored machines ({r.results.length})</h2>
          <span className="text-xs font-semibold text-muted">{r.accepted} row(s) accepted</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-paper text-xs font-semibold text-muted">
              <tr>
                <th className="px-5 py-3">Machine</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3 text-right">Risk</th>
                <th className="px-3 py-3">Before → After</th>
                <th className="px-3 py-3">Likely part</th>
                <th className="px-5 py-3">Top reason</th>
              </tr>
            </thead>
            <tbody>
              {r.results.map((x) => (
                <tr key={x.machine_id} className="border-t border-line align-top">
                  <td className="px-5 py-3.5">
                    <Link className="font-display font-semibold text-ink hover:text-brand" to={`/machines/${x.machine_id}`}>
                      {x.display_name}
                    </Link>
                    {x.low_history && <div className="text-[11px] text-warn-text">little history</div>}
                  </td>
                  <td className="px-3 py-3.5">
                    <StatusBadge status={x.status} />
                  </td>
                  <td className={cn('kpi px-3 py-3.5 text-right', STATUS_META[x.status].text)}>{pct(x.risk)}</td>
                  <td className="px-3 py-3.5 whitespace-nowrap text-ink">
                    {x.previous_status ? STATUS_NAME[x.previous_status] : 'New'} → <span className={cn('font-semibold', STATUS_META[x.status].text)}>{STATUS_NAME[x.status]}</span>
                  </td>
                  <td className="px-3 py-3.5 text-ink">{x.component_name ?? '—'}</td>
                  <td className="px-5 py-3.5 text-muted">{x.reasons[0]?.text ?? 'All sensors within normal range'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      {notes > 0 && (
        <Card title="Cleaned your data" action={`${r.fixed.length} auto-fix${r.fixed.length === 1 ? '' : 'es'}`}>
          <ul className="flex flex-col gap-2">
            {r.fixed.map((x, i) => (
              <li key={i} className="flex gap-2.5 rounded-xl border border-line bg-paper p-3 text-sm text-ink">
                <Wand2 size={18} className="shrink-0 text-brand" aria-hidden /> row {x.row + 1}: {x.field} {x.action.replaceAll('_', ' ')}
              </li>
            ))}
          </ul>
          {r.rejected.length > 0 && (
            <>
              <p className="mt-4 mb-2 text-xs font-semibold text-crit">Rejected rows ({r.rejected.length})</p>
              <ul className="flex flex-col gap-2">
                {r.rejected.map((x, i) => (
                  <li key={i} className="flex gap-2.5 rounded-xl border border-crit/25 bg-crit-bg p-3 text-sm text-crit-text">
                    <AlertCircle size={18} className="shrink-0" aria-hidden /> row {x.row + 1}: {x.reason}
                  </li>
                ))}
              </ul>
            </>
          )}
        </Card>
      )}
    </div>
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
      <PageHeader
        title="Live test: score new sensor rows"
        subtitle="Upload a CSV batch or test a single reading. Rows are scored at once; a critical machine triggers the same work order and alert flow as the live plant."
      />
      <section className="flex flex-col gap-5 rounded-xl border border-line bg-white p-5">
        <Tabs
          label="Input type"
          value={tab}
          onChange={setTab}
          tabs={[
            { key: 'csv', label: <><FileSpreadsheet size={16} aria-hidden /> Upload CSV</> },
            { key: 'form', label: <><SlidersHorizontal size={16} aria-hidden /> Single row</> },
          ]}
        />
      {tab === 'csv' ? (
          <div
            onDragOver={(e) => {
              e.preventDefault()
              setDrag(true)
            }}
            onDragLeave={() => setDrag(false)}
            onDrop={onDrop}
            className={cn('flex flex-col items-center gap-3 rounded-xl border-2 border-dashed px-6 py-10 text-center', drag ? 'border-brand bg-brand-soft/40' : 'border-line bg-paper/50')}
          >
            <span className="grid size-12 place-items-center rounded-full bg-brand-soft text-brand">
              <CloudUpload size={22} aria-hidden />
            </span>
            <p className="font-display text-lg font-semibold text-ink">Drop sensor CSV file here, or browse</p>
            <p className="text-sm text-muted">
              Accepted columns: <code className="font-mono text-ink">datetime, machineID, volt, rotate, pressure, vibration</code>
            </p>
            <input ref={fileRef} type="file" accept=".csv,text/csv" className="sr-only" id="csv" onChange={(e) => onFile(e.target.files?.[0])} />
            <div className="flex flex-wrap items-center justify-center gap-4">
              <Button onClick={() => fileRef.current?.click()} disabled={upload.isPending} className="min-h-11">
                <FolderOpen size={18} aria-hidden /> {upload.isPending ? 'Scoring…' : 'Choose CSV file'}
              </Button>
              <a href={sampleHref} download="ustad_sample_rows.csv" className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand underline underline-offset-2">
                <FileText size={16} aria-hidden /> Download a sample file (machine 10 with rising vibration)
              </a>
            </div>
          </div>
      ) : (
          <form onSubmit={onSubmit} className="grid gap-3 sm:grid-cols-3">
            {[
              { name: 'machineID', label: 'Machine ID', type: 'number', min: 1, max: 9999, def: '10' },
              { name: 'datetime', label: 'Date & time', type: 'datetime-local', def: '2015-12-01T07:00' },
              { name: 'volt', label: 'Voltage (V)', type: 'number', min: 0, max: 400, def: '170', step: '0.1' },
              { name: 'rotate', label: 'Rotation (rpm)', type: 'number', min: 0, max: 1000, def: '446', step: '0.1' },
              { name: 'pressure', label: 'Pressure (psi)', type: 'number', min: 0, max: 300, def: '100', step: '0.1' },
              { name: 'vibration', label: 'Vibration (mm/s)', type: 'number', min: 0, max: 150, def: '40', step: '0.1' },
            ].map((f) => (
              <label key={f.name} className="flex flex-col gap-1.5 text-sm font-semibold text-ink">
                {f.label}
                <input
                  name={f.name}
                  type={f.type}
                  min={f.min}
                  max={f.max}
                  step={f.step}
                  defaultValue={f.def}
                  required
                  className="min-h-11 rounded-lg border border-line bg-paper px-3 font-normal tabular focus:bg-white user-invalid:border-crit"
                />
              </label>
            ))}
            <div className="sm:col-span-3">
              <Button type="submit" disabled={rows.isPending}>
                {rows.isPending ? 'Scoring…' : 'Score this row'}
              </Button>
            </div>
          </form>
      )}
      </section>
      {result && <Results r={result} />}
    </div>
  )
}
