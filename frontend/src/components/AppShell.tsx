import { useEffect } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Activity, Bot, ClipboardList, FlaskConical, Gauge, LineChart, Wrench } from 'lucide-react'
import { advanceSim, getSim } from '../api'
import { ROLE_HOME, useApp, type Role } from '../store'
import { cn, fmtTime } from '../lib/utils'

const NAV: { to: string; label: string; icon: typeof Gauge; roles: Role[] }[] = [
  { to: '/', label: 'Dashboard', icon: Gauge, roles: ['supervisor', 'manager', 'technician'] },
  { to: '/assistant', label: 'Assistant', icon: Bot, roles: ['technician', 'supervisor'] },
  { to: '/work-orders', label: 'Work Orders', icon: ClipboardList, roles: ['technician', 'supervisor', 'manager'] },
  { to: '/reports', label: 'Reports', icon: LineChart, roles: ['manager', 'supervisor'] },
  { to: '/live-test', label: 'Live Test', icon: FlaskConical, roles: ['supervisor'] },
]

function SimClock() {
  const qc = useQueryClient()
  const setJustChanged = useApp((s) => s.setJustChanged)
  const sim = useQuery({ queryKey: ['sim'], queryFn: getSim })
  const adv = useMutation({
    mutationFn: advanceSim,
    onSuccess: (r) => {
      qc.setQueryData(['sim'], { sim_now: r.sim_now, start: r.start, end: r.end })
      qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'sim' && q.queryKey[0] !== 'report' })
      const reds = r.changed.filter((c) => c.current === 'red')
      setJustChanged(r.changed.map((c) => c.machine_id))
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
    <div className="flex flex-wrap items-center gap-1.5 text-xs">
      <span className="flex items-center gap-1 rounded-md bg-slate-100 px-2 py-1.5 font-medium text-slate-700 tabular" title="Simulated plant time (replaying 2015 data)">
        <Activity size={14} aria-hidden /> {sim.data ? fmtTime(sim.data.sim_now) : '…'}
      </span>
      {[1, 6, 24].map((h) => (
        <button
          key={h}
          type="button"
          disabled={adv.isPending}
          onClick={() => adv.mutate(h)}
          className="min-h-8 rounded-md border border-slate-300 bg-white px-2 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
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
    <div className="min-h-dvh pb-20 md:pb-0">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3 px-4 py-2">
          <NavLink to={ROLE_HOME[role]} className="flex items-center gap-2 font-bold text-brand">
            <Wrench aria-hidden /> UstadAI <span className="urdu hidden text-sm font-normal text-slate-500 sm:inline">استاد</span>
          </NavLink>
          <nav aria-label="Main" className="hidden gap-1 md:flex">
            {items.map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                end={n.to === '/'}
                className={({ isActive }) =>
                  cn('flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium', isActive ? 'bg-teal-50 text-brand' : 'text-slate-600 hover:bg-slate-100')
                }
              >
                <n.icon size={16} aria-hidden /> {n.label}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex flex-wrap items-center gap-3">
            <SimClock />
            <label className="flex items-center gap-1.5 text-xs text-slate-600">
              Role
              <select
                value={role}
                onChange={(e) => {
                  const r = e.target.value as Role
                  setRole(r)
                  navigate(ROLE_HOME[r])
                }}
                className="min-h-8 rounded-md border border-slate-300 bg-white px-2 text-sm"
              >
                <option value="technician">Technician</option>
                <option value="supervisor">Supervisor</option>
                <option value="manager">Manager</option>
              </select>
            </label>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-5">
        <Outlet />
      </main>
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-20 flex justify-around border-t border-slate-200 bg-white md:hidden">
        {items.slice(0, 4).map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            end={n.to === '/'}
            className={({ isActive }) => cn('flex min-h-14 flex-1 flex-col items-center justify-center text-[11px]', isActive ? 'text-brand' : 'text-slate-500')}
          >
            <n.icon size={20} aria-hidden /> {n.label}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
