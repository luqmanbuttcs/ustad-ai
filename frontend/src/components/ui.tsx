import type { ReactNode } from 'react'
import { useEffect, useRef, useState } from 'react'
import { AlertCircle, AlertTriangle, CheckCircle2, RefreshCw } from 'lucide-react'
import type { Status } from '../api/types'
import { cn, STATUS_META } from '../lib/utils'

const STATUS_ICON = { red: AlertCircle, yellow: AlertTriangle, green: CheckCircle2 }

/** Status is always icon + text, never colour alone. */
export function StatusBadge({ status, size = 'sm', label }: { status: Status; size?: 'sm' | 'lg'; label?: string }) {
  const m = STATUS_META[status]
  const Icon = STATUS_ICON[status]
  return (
    <span className={cn('inline-flex shrink-0 items-center gap-1 rounded-full font-semibold', m.chip, size === 'lg' ? 'px-3 py-1 text-sm' : 'px-2 py-0.5 text-xs')}>
      <Icon size={size === 'lg' ? 16 : 14} aria-hidden />
      {label ?? m.label}
    </span>
  )
}

export function Card({ children, className, title, action }: { children: ReactNode; className?: string; title?: ReactNode; action?: ReactNode }) {
  return (
    <section className={cn('rise lift min-w-0 rounded-2xl border border-line/80 bg-card p-4 sm:p-5', className)}>
      {(title || action) && (
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-b border-line pb-3">
          {title && <h2 className="font-display text-lg font-semibold text-ink">{title}</h2>}
          {action && <div className="min-w-0 text-xs font-semibold text-muted">{action}</div>}
        </div>
      )}
      {children}
    </section>
  )
}

// Counts a number up from its last value with an expo-out ease; instant when reduced motion is on.
// k is clamped to 0..1: a frame timestamp can be older than performance.now(), and a negative k
// made the ease overshoot to huge or negative numbers. An interrupted count starts from where it is.
function useCountUp(target: number, ms = 800) {
  const reduce = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const [v, setV] = useState(0)
  const shown = useRef(0)
  useEffect(() => {
    if (reduce) return
    const start = performance.now(), a = shown.current
    let raf = 0
    const tick = (t: number) => {
      const k = Math.max(0, Math.min(1, (t - start) / ms))
      const next = k >= 1 ? target : a + (target - a) * (1 - Math.pow(2, -10 * k))
      shown.current = next
      setV(next)
      if (k < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [target, ms, reduce])
  return reduce ? target : v
}

function CountUp({ value }: { value: number }) {
  const v = useCountUp(value)
  return <>{Number.isInteger(value) ? Math.round(v) : v.toFixed(1)}</>
}

export function Kpi({
  label, value, hint, tone, badge, icon, prefix, suffix, compact,
}: {
  label: string
  value: ReactNode
  hint?: ReactNode
  tone?: 'crit' | 'warn' | 'ok' | 'brand'
  badge?: ReactNode
  icon?: ReactNode
  prefix?: string
  suffix?: string
  compact?: boolean
}) {
  const color = { crit: 'text-crit', warn: 'text-warn', ok: 'text-ok', brand: 'text-brand' }[tone ?? 'brand']
  return (
    <div className="rise lift flex h-full min-w-0 flex-col gap-1.5 rounded-2xl border border-line/80 bg-card p-3 sm:gap-2 sm:p-4">
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 text-[13px] leading-tight font-medium text-muted sm:text-sm">{label}</p>
        <span className={cn(compact && 'hidden sm:inline-flex')}>{badge ?? (icon && <span className="text-brand">{icon}</span>)}</span>
      </div>
      <p className={cn('kpi text-[clamp(1.125rem,6.2vw,1.375rem)] leading-none whitespace-nowrap sm:text-3xl', tone ? color : 'text-ink')}>
        {prefix}{typeof value === 'number' ? <CountUp value={value} /> : value}{suffix}
      </p>
      {hint && <p className={cn('text-xs text-muted sm:text-[13px]', compact && 'hidden sm:block')}>{hint}</p>}
    </div>
  )
}

export function PageHeader({ title, subtitle, action }: { title: ReactNode; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    <div className="rise flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 style={{ textWrap: 'balance' }} className="font-display text-[22px] leading-tight font-bold tracking-tight text-ink sm:text-2xl md:text-[30px]">{title}</h1>
        {subtitle && <p className="mt-1 text-[13px] text-muted sm:text-sm">{subtitle}</p>}
      </div>
      {action}
    </div>
  )
}

export function Button({
  children, onClick, variant = 'primary', disabled, type = 'button', className, ...rest
}: {
  children: ReactNode
  onClick?: () => void
  variant?: 'primary' | 'secondary' | 'ghost'
  disabled?: boolean
  type?: 'button' | 'submit'
  className?: string
  'aria-label'?: string
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl px-4 text-sm font-semibold transition duration-150 disabled:cursor-not-allowed disabled:opacity-50',
        variant === 'primary' && 'btn-brand text-white active:scale-[0.98]',
        variant === 'secondary' && 'border border-line bg-card text-ink hover:bg-paper',
        variant === 'ghost' && 'text-muted hover:bg-surface-subtle',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  )
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-xl bg-surface-subtle', className)} aria-hidden />
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const msg = error instanceof Error ? error.message : 'Something went wrong'
  return (
    <div role="alert" className="flex flex-col items-center gap-3 rounded-xl border border-crit/30 bg-crit-bg p-6 text-center text-crit-text">
      <AlertTriangle aria-hidden />
      <p className="text-sm">{msg}</p>
      {onRetry && (
        <Button variant="secondary" onClick={onRetry}>
          <RefreshCw size={16} aria-hidden /> Try again
        </Button>
      )}
    </div>
  )
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <div className="rounded-xl border border-dashed border-slate-300 bg-card/60 p-8 text-center text-sm text-muted">{children}</div>
}

/** Segmented tabs (pill group). */
export function Tabs<T extends string>({ tabs, value, onChange, label }: { tabs: { key: T; label: ReactNode }[]; value: T; onChange: (k: T) => void; label: string }) {
  return (
    <div role="tablist" aria-label={label} className="grid w-full auto-cols-fr grid-flow-col gap-1 rounded-xl border border-line bg-surface-subtle p-1 sm:flex sm:w-auto sm:max-w-full sm:self-start">
      {tabs.map((t) => (
        <button
          key={t.key}
          role="tab"
          type="button"
          aria-selected={value === t.key}
          onClick={() => onChange(t.key)}
          className={cn('flex min-h-10 min-w-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg px-1.5 text-[13px] font-semibold transition-colors sm:shrink-0 sm:gap-1.5 sm:px-4 sm:text-sm', value === t.key ? 'bg-card text-ink shadow-sm' : 'text-muted hover:text-ink')}
        >
          {t.label}
        </button>
      ))}
    </div>
  )
}
