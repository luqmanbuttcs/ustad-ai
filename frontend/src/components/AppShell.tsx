import { useEffect, useRef, useState } from 'react'
import { Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { AlertCircle, BarChart3, BriefcaseBusiness, ChevronDown, Check, ClipboardCheck, ClipboardList, Clock3, HardHat, Info, LayoutDashboard, Moon, Radio, Sparkles, Sun, Wrench } from 'lucide-react'
import { advanceSim, getSim } from '../api'
import { ROLE_HOME, useApp, type Role } from '../store'
import { cn, fmtTime } from '../lib/utils'
import { TourCard } from './TourCard'
import { BuilderPhoto, GITHUB, GitHubIcon, LINKEDIN, LinkedInIcon } from './BrandIcons'

const NAV: { to: string; label: string; short: string; icon: typeof LayoutDashboard; roles: Role[] }[] = [
  { to: '/', label: 'Dashboard', short: 'Home', icon: LayoutDashboard, roles: ['supervisor', 'manager', 'technician'] },
  { to: '/assistant', label: 'Assistant', short: 'Ustad', icon: Sparkles, roles: ['technician', 'supervisor'] },
  { to: '/work-orders', label: 'Work Orders', short: 'Orders', icon: ClipboardList, roles: ['technician', 'supervisor', 'manager'] },
  { to: '/reports', label: 'Reports', short: 'Reports', icon: BarChart3, roles: ['manager', 'supervisor'] },
  { to: '/live-test', label: 'Live Test', short: 'Live', icon: Radio, roles: ['supervisor'] },
]

const ROLES: { key: Role; label: string; hint: string; icon: typeof HardHat; tint: string }[] = [
  { key: 'technician', label: 'Technician', hint: 'Ask Ustad and my work orders', icon: HardHat, tint: 'bg-accent/25 text-[#7A4A00] dark:text-accent' },
  { key: 'supervisor', label: 'Supervisor', hint: 'Whole plant, every tool', icon: ClipboardCheck, tint: 'bg-brand-soft text-brand-dark' },
  { key: 'manager', label: 'Manager', hint: 'Reports, costs and orders', icon: BriefcaseBusiness, tint: 'bg-ink/10 text-ink' },
]

/** Role switcher: a pill that opens our own menu (the native select's list can't be styled). Arrow keys, Home/End, Escape and outside clicks work. */
function RolePicker({ role, onChange }: { role: Role; onChange: (r: Role) => void }) {
  const cur = ROLES.find((r) => r.key === role) ?? ROLES[1]
  const [open, setOpen] = useState(false)
  const wrap = useRef<HTMLDivElement>(null)
  const btn = useRef<HTMLButtonElement>(null)
  const items = useRef<(HTMLButtonElement | null)[]>([])

  useEffect(() => {
    if (!open) return
    items.current[ROLES.findIndex((r) => r.key === role)]?.focus()
    const away = (e: PointerEvent) => !wrap.current?.contains(e.target as Node) && setOpen(false)
    document.addEventListener('pointerdown', away)
    return () => document.removeEventListener('pointerdown', away)
  }, [open, role])

  const close = (refocus = true) => {
    setOpen(false)
    if (refocus) btn.current?.focus()
  }
  const onMenuKey = (e: React.KeyboardEvent) => {
    const i = items.current.findIndex((el) => el === document.activeElement)
    const go = (n: number) => items.current[(n + ROLES.length) % ROLES.length]?.focus()
    if (e.key === 'ArrowDown') go(i + 1)
    else if (e.key === 'ArrowUp') go(i - 1)
    else if (e.key === 'Home') go(0)
    else if (e.key === 'End') go(ROLES.length - 1)
    else if (e.key === 'Escape' || e.key === 'Tab') return e.key === 'Escape' ? close() : setOpen(false)
    else return
    e.preventDefault()
  }

  return (
    <div ref={wrap} className="relative">
      <button
        ref={btn}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Viewing as ${cur.label}. Change role`}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => e.key === 'ArrowDown' && (e.preventDefault(), setOpen(true))}
        className={cn(
          'group flex min-h-9 items-center gap-1.5 rounded-full border bg-card py-1 pr-2 pl-1 shadow-sm transition md:min-h-10 md:pr-2.5',
          open ? 'border-brand/50 ring-4 ring-brand/10' : 'border-line hover:border-brand/40',
        )}
      >
        <span className={cn('grid size-7 place-items-center rounded-full', cur.tint)} aria-hidden>
          <cur.icon size={15} />
        </span>
        <span className="flex flex-col items-start leading-none">
          <span className="hidden text-[9px] font-bold tracking-wider text-muted uppercase 2xl:block">Viewing as</span>
          <span className="text-[13px] font-semibold text-ink max-[419px]:sr-only">{cur.label}</span>
        </span>
        <ChevronDown size={14} className={cn('text-muted transition-transform duration-200 group-hover:text-ink', open && 'rotate-180')} aria-hidden />
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Viewing as"
          onKeyDown={onMenuKey}
          className="menu-in absolute top-[calc(100%+8px)] right-0 z-40 w-[min(17rem,calc(100vw-1.5rem))] origin-top-right rounded-2xl border border-line bg-card p-1.5 shadow-[0_1px_2px_rgb(16_35_31/0.06),0_18px_40px_-12px_rgb(16_35_31/0.28)]"
        >
          <p className="px-2.5 pt-1.5 pb-1 text-[10px] font-bold tracking-wider text-muted uppercase">Viewing as</p>
          {ROLES.map((r, i) => {
            const on = r.key === role
            return (
              <button
                key={r.key}
                ref={(el) => {
                  items.current[i] = el
                }}
                type="button"
                role="menuitemradio"
                aria-checked={on}
                onClick={() => {
                  close()
                  if (!on) onChange(r.key)
                }}
                className={cn(
                  'flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left outline-none transition-colors focus-visible:bg-surface-subtle',
                  on ? 'bg-brand-soft/60' : 'hover:bg-surface-subtle',
                )}
              >
                <span className={cn('grid size-8 shrink-0 place-items-center rounded-full', r.tint)} aria-hidden>
                  <r.icon size={16} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-ink">{r.label}</span>
                  <span className="block text-xs leading-snug text-muted">{r.hint}</span>
                </span>
                {on && <Check size={16} className="shrink-0 text-brand" aria-hidden />}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

/** Light / Dark segmented switch: both options visible, the active one raised. */
export function ThemeToggle({ onDark = false, labels = false }: { onDark?: boolean; labels?: boolean }) {
  const { theme, setTheme } = useApp()
  const opts = [
    { key: 'light' as const, label: 'Light', icon: Sun },
    { key: 'dark' as const, label: 'Dark', icon: Moon },
  ]
  return (
    <div role="radiogroup" aria-label="Theme" className={cn('flex shrink-0 items-center gap-0.5 rounded-full border p-0.5', onDark ? 'border-white/15 bg-white/5' : 'border-line bg-surface-subtle')}>
      {opts.map((o) => {
        const on = theme === o.key
        return (
          <button
            key={o.key}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={`${o.label} theme`}
            onClick={() => setTheme(o.key)}
            className={cn(
              'flex min-h-8 items-center gap-1.5 rounded-full px-2 text-[13px] font-semibold transition-all duration-200 md:min-h-9 md:px-2.5',
              onDark
                ? on ? 'bg-white text-[#10231F] shadow-sm' : 'text-white/70 hover:text-white'
                : on ? 'bg-card text-ink shadow-sm' : 'text-muted hover:text-ink',
            )}
          >
            <o.icon size={15} aria-hidden className={cn(on && (o.key === 'dark' ? 'text-brand-dark' : 'text-[#C27A00]'))} />
            <span className={labels ? 'hidden min-[360px]:inline' : 'hidden 2xl:inline'}>{o.label}</span>
          </button>
        )
      })}
    </div>
  )
}

function SimClock({ mobile = false }: { mobile?: boolean }) {
  const qc = useQueryClient()
  const setJustChanged = useApp((s) => s.setJustChanged)
  const setIncident = useApp((s) => s.setIncident)
  const markTour = useApp((s) => s.markTour)
  const sim = useQuery({ queryKey: ['sim'], queryFn: getSim })
  const adv = useMutation({
    mutationFn: advanceSim,
    onSuccess: (r) => {
      qc.setQueryData(['sim'], { sim_now: r.sim_now, start: r.start, end: r.end })
      qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'sim' && q.queryKey[0] !== 'report' })
      const reds = r.changed.filter((c) => c.current === 'red')
      markTour('clock')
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
      if (reds.length) toast.error(`${reds.map((c) => `M-${String(c.machine_id).padStart(3, '0')}`).join(', ')} turned critical`, { icon: <AlertCircle size={18} /> })
      if (r.work_orders_created.length)
        toast.info(`${r.work_orders_created.map((w) => `${w.code} → ${w.assignee ?? 'unassigned'}`).join(', ')}`, {
          icon: <ClipboardList size={18} />,
          description: r.alerts_sent.some((a) => a.channel === 'email' && a.delivered) ? 'Email alert sent' : 'Work order raised automatically',
        })
      if (!reds.length) toast.success(`Clock moved to ${fmtTime(r.sim_now)}. ${r.changed.length} status changes.`)
    },
    onError: (e: Error) => toast.error(e.message),
  })
  return (
    <div className={cn('items-center gap-1 rounded-full border border-line bg-surface-subtle p-1 text-xs', mobile ? 'flex w-full min-w-0 sm:hidden' : 'hidden sm:flex')}>
      <span className={cn('flex min-w-0 items-center gap-1.5 px-2 font-semibold text-ink tabular', mobile && 'flex-1 overflow-hidden px-1.5 max-[339px]:text-[11px]')} title="Simulated plant time: replaying the Azure predictive-maintenance dataset (2015). Use +1h/+6h/+24h to move time forward.">
        <Clock3 size={16} className={cn('shrink-0 text-brand', mobile && 'max-[339px]:hidden')} aria-hidden />
        <span className="flex min-w-0 flex-col overflow-hidden leading-tight whitespace-nowrap">
          <span className={cn('truncate text-[10px] font-bold tracking-wider text-muted uppercase', mobile && 'hidden min-[340px]:block')}>Simulated time</span>
          {sim.data ? new Date(sim.data.sim_now).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '…'}
        </span>
      </span>
      {[1, 6, 24].map((h) => (
        <button
          key={h}
          type="button"
          disabled={adv.isPending}
          onClick={() => adv.mutate(h)}
          className={cn('rounded-full bg-card font-semibold text-ink shadow-sm hover:bg-brand-soft active:scale-95 disabled:opacity-50', mobile ? 'min-h-9 shrink-0 px-2 text-[13px] min-[340px]:px-2.5 min-[360px]:px-3.5' : 'min-h-8 px-2.5')}
          aria-label={`Advance simulated clock by ${h} hours`}
        >
          +{h}h
        </button>
      ))}
    </div>
  )
}

export function AppShell() {
  const { role, setRole, seenIntro } = useApp()
  const navigate = useNavigate()
  const loc = useLocation()
  const items = NAV.filter((n) => n.roles.includes(role))

  useEffect(() => {
    document.title = 'UstadAI'
  }, [loc.pathname])

  if (!seenIntro && loc.pathname === '/') return <Navigate to="/welcome" replace />

  return (
    <div className="min-h-dvh pb-[calc(5rem+env(safe-area-inset-bottom))] lg:pb-0">
      <header className="sticky top-0 z-20 border-b border-line bg-paper/95 pt-[env(safe-area-inset-top)] backdrop-blur">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2 min-[360px]:px-4 md:px-6 md:py-2.5">
          <NavLink to={ROLE_HOME[role]} viewTransition className="flex items-center gap-2.5" aria-label="UstadAI home">
            <span className="btn-brand grid size-9 place-items-center rounded-xl text-white md:size-10">
              <Wrench size={19} aria-hidden />
            </span>
            <span className="font-display text-lg font-bold tracking-tight text-ink max-[329px]:sr-only">Ustad<span className="text-brand">AI</span></span>
            <span className="urdu hidden text-sm text-brand 2xl:inline" lang="ur">استاد</span>
          </NavLink>
          <nav aria-label="Main" className="hidden gap-0.5 lg:flex">
            {items.map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                end={n.to === '/'}
                viewTransition
                title={n.label}
                aria-label={n.label}
                className={({ isActive }) =>
                  cn('flex min-h-10 items-center gap-2 rounded-xl px-2.5 text-sm font-semibold transition-colors min-[1360px]:px-3', isActive ? 'bg-brand-soft text-brand-dark' : 'text-muted hover:bg-surface-subtle hover:text-ink')
                }
              >
                <n.icon size={18} aria-hidden /> <span className="hidden min-[1360px]:inline">{n.label}</span>
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex min-w-0 flex-wrap items-center gap-2">
            <SimClock />
            <NavLink to="/welcome" viewTransition title="About UstadAI and the guided demo" aria-label="About UstadAI and the guided demo" className="grid size-9 shrink-0 place-items-center rounded-full border border-line bg-surface-subtle text-muted hover:text-ink md:size-10">
              <Info size={18} aria-hidden />
            </NavLink>
            <ThemeToggle />
            <RolePicker
              role={role}
              onChange={(r) => {
                setRole(r)
                navigate(ROLE_HOME[r])
              }}
            />
          </div>
          {loc.pathname !== '/assistant' && <SimClock mobile />}
        </div>
      </header>
      <main className="mx-auto max-w-[1400px] px-3 py-4 min-[360px]:px-4 sm:py-6 md:px-6">
        <div className="page"><Outlet /></div>
      </main>
      {loc.pathname !== '/assistant' && (
        <footer className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-center gap-x-4 gap-y-1 border-t border-line px-4 pt-4 pb-6 text-xs text-muted md:justify-between md:px-6">
          <NavLink to="/welcome" viewTransition className="inline-flex min-h-10 items-center gap-1.5 font-semibold text-brand hover:underline">
            <Info size={14} aria-hidden /> About UstadAI &amp; guided demo
          </NavLink>
          <span className="flex items-center gap-1">
            <BuilderPhoto size={30} className="mr-1" />
            Built by <span className="font-semibold text-ink">Muhammad Luqman Butt</span>
            <a href={LINKEDIN} target="_blank" rel="noopener noreferrer" aria-label="Luqman Butt on LinkedIn (opens in a new tab)" className="ml-1 grid size-9 place-items-center rounded-lg hover:bg-surface-subtle hover:text-[#0A66C2]">
              <LinkedInIcon size={16} />
            </a>
            <a href={GITHUB} target="_blank" rel="noopener noreferrer" aria-label="Luqman Butt on GitHub (opens in a new tab)" className="grid size-9 place-items-center rounded-lg hover:bg-surface-subtle hover:text-ink">
              <GitHubIcon size={16} />
            </a>
          </span>
        </footer>
      )}
      <TourCard />
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-20 flex justify-around border-t border-line bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        {items.map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            end={n.to === '/'}
            viewTransition
            className={({ isActive }) =>
              cn('relative flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[11px] font-semibold', isActive ? 'text-brand-dark' : 'text-muted')
            }
          >
            {({ isActive }) => (
              <>
                <span className={cn('grid h-7 w-12 place-items-center rounded-full transition-colors', isActive && 'bg-brand-soft')}>
                  <n.icon size={19} aria-hidden />
                </span>
                <span className="max-w-full truncate px-0.5">{n.short}</span>
              </>
            )}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
