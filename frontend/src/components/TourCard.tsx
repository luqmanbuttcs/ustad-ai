import { Link, useLocation } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Check, ChevronDown, Flag, PartyPopper, X } from 'lucide-react'
import { listMachines } from '../api'
import { useApp, type TourStep } from '../store'
import { cn } from '../lib/utils'

/** Floating 3-step guide for first-time visitors. Each step ticks itself off when the real action happens. */
export function TourCard() {
  const { tour, endTour, setTourMinimized, incident } = useApp()
  const loc = useLocation()
  const machines = useQuery({ queryKey: ['machines'], queryFn: listMachines, enabled: tour.active })
  if (!tour.active) return null

  const red = incident?.machines[0]?.id ?? machines.data?.find((m) => m.status === 'red')?.id ?? 3
  const steps: { key: TourStep; title: string; hint: string; to: string }[] = [
    { key: 'clock', title: 'Move time forward', hint: 'Press +24h in the top bar. Watch a machine turn critical and a work order appear.', to: '/' },
    { key: 'ask', title: 'Ask Ustad about it', hint: 'Tap a suggestion or speak in Urdu. The answer cites manual pages.', to: `/assistant?machine=${red}` },
    { key: 'close', title: 'Close the job with a fix note', hint: 'Open the work order, Mark done, and record the cause. Ustad learns it.', to: '/work-orders' },
  ]
  const current = steps.find((s) => !tour.done.includes(s.key))
  const n = tour.done.length
  // The Assistant's composer sits at the bottom: on a phone the guide moves up under the header,
  // on wider screens it floats just above the composer so Send, mic and photo stay reachable.
  const top = loc.pathname === '/assistant'
  const place = top
    ? 'top-[calc(4.5rem+env(safe-area-inset-top))] sm:top-auto sm:bottom-[7.5rem]'
    : 'bottom-[calc(4.5rem+env(safe-area-inset-bottom))] lg:bottom-5'

  if (tour.minimized)
    return (
      <button
        type="button"
        onClick={() => setTourMinimized(false)}
        className={cn('btn-brand fixed right-3 z-30 inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold text-white sm:right-4', place)}
      >
        <Flag size={16} aria-hidden /> Demo {n}/3
      </button>
    )

  return (
    <aside
      aria-label="Guided demo"
      className={cn('rise fixed inset-x-3 z-30 rounded-2xl border border-line bg-card/95 p-3 shadow-[0_18px_40px_-12px_rgb(16_35_31/0.35)] backdrop-blur sm:right-4 sm:left-auto sm:w-[22rem] sm:p-4', place)}
    >
      <div className="flex items-center gap-2">
        <p className="flex-1 text-[11px] font-bold tracking-wider text-brand uppercase">Guided demo · {n}/3</p>
        <button type="button" onClick={() => setTourMinimized(true)} className="grid size-9 place-items-center rounded-lg text-muted hover:bg-surface-subtle" aria-label="Minimise guide">
          <ChevronDown size={18} aria-hidden />
        </button>
        <button type="button" onClick={endTour} className="grid size-9 place-items-center rounded-lg text-muted hover:bg-surface-subtle" aria-label="Close guide">
          <X size={18} aria-hidden />
        </button>
      </div>
      <div className="mt-2 h-1 overflow-hidden rounded-full bg-surface-subtle" aria-hidden>
        <div className="h-full rounded-full bg-brand transition-[width] duration-500" style={{ width: `${(n / 3) * 100}%` }} />
      </div>

      {current ? (
        <ol className="mt-2 flex sm:mt-3 flex-col gap-2">
          {steps.map((s, i) => {
            const done = tour.done.includes(s.key)
            const on = s === current
            return (
              <li key={s.key} className={cn('flex gap-3 rounded-xl p-2', on ? 'bg-brand-soft/50' : 'hidden sm:flex')}>
                <span
                  className={cn(
                    'mt-0.5 grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold',
                    done ? 'bg-ok text-white' : on ? 'bg-brand text-white' : 'bg-surface-subtle text-muted',
                  )}
                >
                  {done ? <Check size={14} aria-hidden /> : i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className={cn('text-sm font-semibold', done ? 'text-muted line-through' : 'text-ink')}>{s.title}</p>
                  {on && <p className="mt-0.5 text-[13px] leading-snug text-muted">{s.hint}</p>}
                  {on && loc.pathname + loc.search !== s.to && !(s.key === 'clock' && loc.pathname === '/') && (
                    <Link to={s.to} viewTransition className="mt-2 inline-flex min-h-9 items-center rounded-lg bg-brand px-3 text-[13px] font-semibold text-white">
                      Take me there
                    </Link>
                  )}
                </div>
              </li>
            )
          })}
        </ol>
      ) : (
        <div className="mt-3 flex flex-col items-start gap-2">
          <p className="flex items-center gap-2 font-display text-lg font-semibold text-ink">
            <PartyPopper size={20} className="text-accent" aria-hidden /> That&rsquo;s UstadAI.
          </p>
          <p className="text-[13px] text-muted">
            It predicted the failure, raised the job, guided the fix and kept the know-how. Try Live Test to score your own sensor rows.
          </p>
          <div className="flex gap-2">
            <Link to="/live-test" onClick={endTour} className="inline-flex min-h-10 items-center rounded-lg bg-brand px-3 text-sm font-semibold text-white">
              Open Live Test
            </Link>
            <button type="button" onClick={endTour} className="min-h-10 rounded-lg px-3 text-sm font-semibold text-muted hover:bg-surface-subtle">
              Done
            </button>
          </div>
        </div>
      )}
    </aside>
  )
}
