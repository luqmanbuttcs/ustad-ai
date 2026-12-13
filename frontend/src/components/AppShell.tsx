import { useEffect } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { BarChart3, ClipboardList, Clock3, LayoutDashboard, Radio, Sparkles, Wrench } from 'lucide-react'
import { advanceSim, getSim } from '../api'
import { ROLE_HOME, useApp, type Role } from '../store'
import { cn, fmtTime } from '../lib/utils'

const NAV: { to: string; label: string; short: string; icon: typeof LayoutDashboard; roles: Role[] }[] = [
  { to: '/', label: 'Dashboard', short: 'Dashboard', icon: LayoutDashboard, roles: ['supervisor', 'manager', 'technician'] },
  { to: '/assistant', label: 'Assistant', short: 'Assistant', icon: Sparkles, roles: ['technician', 'supervisor'] },
  { to: '/work-orders', label: 'Work Orders', short: 'Orders', icon: ClipboardList, roles: ['technician', 'supervisor', 'manager'] },
  { to: '/reports', label: 'Reports', short: 'Reports', icon: BarChart3, roles: ['manager', 'supervisor'] },
  { to: '/live-test', label: 'Live Test', short: 'Live', icon: Radio, roles: ['supervisor'] },
]

function SimClock({ mobile = false }: { mobile?: boolean }) {
  const qc = useQueryClient()
  const setJustChanged = useApp((s) => s.setJustChanged)
  const setIncident = useApp((s) => s.setIncident)
  const sim = useQuery({ queryKey: ['sim'], queryFn: getSim })
  const adv = useMutation({
    mutationFn: advanceSim,
    onSuccess: (r) => {
      qc.setQueryData(['sim'], { sim_now: r.sim_now, start: r.start, end: r.end })
      qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'sim' && q.queryKey[0] !== 'report' })
      const reds = r.changed.filter((c) => c.current === 'red')
      setJustChanged(r.changed.map((c) => c.machine_id))
      if (reds.length)
        setIncident({
          at: r.sim_now,
          alerted: [...new Set(r.alerts_sent.filter((a) => a.delivered && a.channel !== 'log').map((a) => a.channel))],
          machines: reds.map((c) => {
            const wo = r.work_orders_created.find((w) => w.machine_id === c.machine_id)
            return { id: c.machine_id, wo: wo?.code ?? null, assignee: wo?.assignee ?? null }
          }),
        })
      if (reds.length) toast.error(`🔴 ${reds.map((c) => `M-${String(c.machine_id).padStart(3, '0')}`).join(', ')} turned critical`)
      if (r.work_orders_created.length)
        toast.info(`🛠 ${r.work_orders_created.map((w) => `${w.code} → ${w.assignee ?? 'unassigned'}`).join(', ')}`, {
          description: r.alerts_sent.some((a) => a.channel === 'email' && a.delivered) ? 'Email alert sent' : undefined,
        })
      if (!reds.length) toast.success(`Clock moved to ${fmtTime(r.sim_now)}. ${r.changed.length} status changes.`)
    },
    onError: (e: Error) => toast.error(e.message),
  })
  return (
    <div className={cn('items-center gap-1 rounded-full border border-line bg-surface-subtle p-1 text-xs', mobile ? 'flex w-full justify-between sm:hidden' : 'hidden sm:flex')}>
      <span className="flex items-center gap-1.5 px-2 font-semibold text-ink tabular" title="Simulated plant time: replaying the Azure predictive-maintenance dataset (2015). Use +1h/+6h/+24h to move time forward.">
        <Clock3 size={16} className="text-brand" aria-hidden />
        <span className="flex flex-col leading-tight">
          <span className="text-[10px] font-bold tracking-wider text-muted uppercase">Simulated time</span>
          {sim.data ? (mobile ? new Date(sim.data.sim_now).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : fmtTime(sim.data.sim_now)) : '…'}
        </span>
      </span>
      {[1, 6, 24].map((h) => (
        <button
          key={h}
          type="button"
          disabled={adv.isPending}
          onClick={() => adv.mutate(h)}
          className={cn('rounded-full bg-white font-semibold text-ink shadow-sm hover:bg-brand-soft active:scale-95 disabled:opacity-50', mobile ? 'min-h-10 px-3.5 text-sm' : 'min-h-8 px-2.5')}
          aria-label={`Advance simulated clock by ${h} hours`}
        >
          +{h}h
        </button>
      ))}
    </div>
  )
}

export function AppShell() {
  const { role, setRole } = useApp()
  const navigate = useNavigate()
  const loc = useLocation()
  const items = NAV.filter((n) => n.roles.includes(role))

  useEffect(() => {
    document.title = 'UstadAI'
  }, [loc.pathname])

  return (
    <div className="min-h-dvh pb-[calc(5rem+env(safe-area-inset-bottom))] lg:pb-0">
      <header className="sticky top-0 z-20 border-b border-line bg-paper/95 pt-[env(safe-area-inset-top)] backdrop-blur">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 md:px-6">
          <NavLink to={ROLE_HOME[role]} viewTransition className="flex items-center gap-2.5" aria-label="UstadAI home">
            <span className="grid size-10 place-items-center rounded-xl bg-brand text-white">
              <Wrench size={20} aria-hidden />
            </span>
            <span className="font-display text-lg font-bold text-ink">UstadAI</span>
            <span className="urdu hidden text-sm text-brand sm:inline" lang="ur">استاد</span>
          </NavLink>
          <nav aria-label="Main" className="hidden gap-1 lg:flex">
            {items.map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                end={n.to === '/'}
                viewTransition
                className={({ isActive }) =>
                  cn('flex min-h-10 items-center gap-2 rounded-xl px-3.5 text-sm font-semibold transition-colors', isActive ? 'bg-brand-soft text-brand-dark' : 'text-muted hover:bg-surface-subtle hover:text-ink')
                }
              >
                <n.icon size={18} aria-hidden /> {n.label}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <SimClock />
            <label className="flex items-center gap-1.5 text-xs text-muted">
              <span className="sr-only">Role</span>
              <select
                value={role}
                onChange={(e) => {
                  const r = e.target.value as Role
                  setRole(r)
                  navigate(ROLE_HOME[r])
                }}
                className="min-h-10 rounded-xl border border-line bg-white px-3 text-sm font-semibold text-ink"
              >
                <option value="technician">Technician</option>
                <option value="supervisor">Supervisor</option>
                <option value="manager">Manager</option>
              </select>
            </label>
          </div>
          {loc.pathname !== '/assistant' && <SimClock mobile />}
        </div>
      </header>
      <main className="mx-auto max-w-[1400px] px-4 py-6 md:px-6">
        <div className="page"><Outlet /></div>
      </main>
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-20 flex justify-around border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        {items.map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            end={n.to === '/'}
            viewTransition
            className={({ isActive }) =>
              cn('relative flex min-h-15 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold', isActive ? 'bg-brand-soft/60 text-brand-dark' : 'text-muted')
            }
          >
            {({ isActive }) => (
              <>
                {isActive && <span className="absolute inset-x-5 top-0 h-0.5 rounded-full bg-brand" aria-hidden />}
                <n.icon size={20} aria-hidden /> {n.short}
              </>
            )}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
