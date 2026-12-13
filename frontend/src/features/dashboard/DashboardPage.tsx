import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Search } from 'lucide-react'
import { listMachines } from '../../api'
import type { MachineSummary, Status } from '../../api/types'
import { EmptyState, ErrorState, Skeleton, StatusBadge } from '../../components/ui'
import { cn, pct, STATUS_META } from '../../lib/utils'
import { useApp } from '../../store'

const LINES = ['All', 'Spinning', 'Weaving', 'Dyeing', 'Utilities']

function MachineCard({ m, pulse }: { m: MachineSummary; pulse: boolean }) {
  const meta = STATUS_META[m.status]
  return (
    <Link
      to={`/machines/${m.id}`}
      className={cn(
        'flex flex-col gap-1 rounded-xl border-2 bg-white p-3 shadow-sm transition hover:-translate-y-0.5 hover:shadow focus-visible:outline-2 focus-visible:outline-brand',
        meta.ring,
        pulse && m.status === 'red' && 'pulse-once',
      )}
      aria-label={`${m.display_name}, ${meta.label}, risk ${pct(m.risk)}${m.component_name ? `, likely ${m.component_name}` : ''}`}
    >
      <div className="flex items-center justify-between">
        <span className="font-semibold">{m.display_name}</span>
        <span aria-hidden>{meta.emoji}</span>
      </div>
      <span className="text-2xl font-bold tabular">{pct(m.risk)}</span>
      <span className="truncate text-xs text-slate-600">{m.component_name ?? m.line}</span>
      {m.top_reason && m.status !== 'green' && <span className="line-clamp-2 text-[11px] text-slate-500">{m.top_reason}</span>}
      {m.open_work_order && <span className="text-[11px] font-medium text-brand">{m.open_work_order}</span>}
    </Link>
  )
}

export function DashboardPage() {
  const q = useQuery({ queryKey: ['machines'], queryFn: listMachines, refetchInterval: 30_000 })
  const justChanged = useApp((s) => s.justChanged)
  const [status, setStatus] = useState<Status | 'all'>('all')
  const [line, setLine] = useState('All')
  const [search, setSearch] = useState('')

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
          (line === 'All' || m.line === line) &&
          (!search || m.display_name.toLowerCase().includes(search.toLowerCase()) || String(m.id) === search.replace(/\D/g, '')),
      ),
    [q.data, status, line, search],
  )

  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {(['red', 'yellow', 'green'] as Status[]).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setStatus(status === s ? 'all' : s)}
            aria-pressed={status === s}
            className={cn('rounded-xl border bg-white p-3 text-left shadow-sm', status === s ? 'border-brand ring-2 ring-brand/30' : 'border-slate-200')}
          >
            <div className="text-xs text-slate-500">
              {STATUS_META[s].emoji} {STATUS_META[s].label}
            </div>
            <div className="text-2xl font-bold tabular">{q.isLoading ? '…' : counts[s]}</div>
          </button>
        ))}
        <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
          <div className="text-xs text-slate-500">Machines with open work orders</div>
          <div className="text-2xl font-bold tabular">{q.data ? q.data.filter((m) => m.open_work_order).length : '…'}</div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <label className="relative">
          <span className="sr-only">Search machine</span>
          <Search size={16} className="absolute top-1/2 left-2.5 -translate-y-1/2 text-slate-400" aria-hidden />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search M-017"
            className="min-h-10 rounded-lg border border-slate-300 bg-white pr-3 pl-8 text-sm"
          />
        </label>
        <label className="flex items-center gap-1.5 text-sm text-slate-600">
          Line
          <select value={line} onChange={(e) => setLine(e.target.value)} className="min-h-10 rounded-lg border border-slate-300 bg-white px-2 text-sm">
            {LINES.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
        </label>
        {status !== 'all' && (
          <button type="button" className="text-sm text-brand underline" onClick={() => setStatus('all')}>
            Clear filter: <StatusBadge status={status} />
          </button>
        )}
        <span className="ml-auto text-xs text-slate-500">Sorted by risk, worst first</span>
      </div>

      {q.isLoading ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8">
          {Array.from({ length: 24 }).map((_, i) => (
            <Skeleton key={i} className="h-32" />
          ))}
        </div>
      ) : shown.length === 0 ? (
        <EmptyState>No machines match these filters.</EmptyState>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8">
          {shown.map((m) => (
            <MachineCard key={m.id} m={m} pulse={justChanged.includes(m.id)} />
          ))}
        </div>
      )}
    </div>
  )
}
