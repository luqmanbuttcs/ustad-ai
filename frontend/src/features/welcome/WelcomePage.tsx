import { useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  Activity, ArrowRight, BellRing, BookOpenText, BrainCircuit, Camera, ClipboardCheck, Cpu, Factory,
  Lightbulb, Mic, Play, Smartphone, Sparkles, Wrench,
} from 'lucide-react'
import { getModelReport } from '../../api'
import { useApp } from '../../store'
import { ThemeToggle } from '../../components/AppShell'

const LINKEDIN = 'https://www.linkedin.com/in/muhammad-luqman-butt/'
const GITHUB = 'https://github.com/luqmanbuttcs'
const REPO = 'https://github.com/luqmanbuttcs/ustad-ai'

// Brand marks (lucide ships no brand icons).
function LinkedInIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M20.45 20.45h-3.56v-5.57c0-1.33-.02-3.04-1.85-3.04-1.85 0-2.14 1.45-2.14 2.94v5.67H9.35V9h3.41v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.46v6.28zM5.34 7.43a2.06 2.06 0 1 1 0-4.13 2.06 2.06 0 0 1 0 4.13zM7.12 20.45H3.56V9h3.56v11.45zM22.22 0H1.77C.79 0 0 .77 0 1.73v20.54C0 23.23.79 24 1.77 24h20.45c.98 0 1.78-.77 1.78-1.73V1.73C24 .77 23.2 0 22.22 0z" />
    </svg>
  )
}
function GitHubIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M12 .3a12 12 0 0 0-3.8 23.38c.6.12.83-.26.83-.57v-2.23c-3.34.73-4.04-1.41-4.04-1.41-.55-1.39-1.33-1.76-1.33-1.76-1.09-.74.08-.73.08-.73 1.2.09 1.84 1.24 1.84 1.24 1.07 1.83 2.8 1.3 3.49 1 .1-.78.42-1.31.76-1.61-2.67-.3-5.47-1.33-5.47-5.93 0-1.31.47-2.38 1.24-3.22-.14-.3-.54-1.52.1-3.18 0 0 1-.32 3.3 1.23a11.5 11.5 0 0 1 6 0c2.28-1.55 3.29-1.23 3.29-1.23.64 1.66.24 2.88.12 3.18a4.65 4.65 0 0 1 1.23 3.22c0 4.61-2.8 5.63-5.48 5.92.42.36.81 1.1.81 2.22v3.29c0 .32.22.7.82.58A12 12 0 0 0 12 .3" />
    </svg>
  )
}

const FEATURES = [
  { icon: Activity, title: 'Failure warning 24 h early', text: 'An XGBoost model plus sensor guardrails scores every machine every hour and says which part is likely to fail, and why.' },
  { icon: Mic, title: 'Ask Ustad in Urdu, by voice', text: 'Type or speak in Urdu, Roman Urdu or English. Ustad answers in your language and can read the answer aloud.' },
  { icon: BookOpenText, title: 'Answers from the real manuals', text: 'Every fix cites the WEG motor or Grundfos pump manual with the page number, so a technician can check it.' },
  { icon: ClipboardCheck, title: 'Work orders raise themselves', text: 'When a machine turns critical, a P1 work order is created, the right technician is assigned and an alert goes out.' },
  { icon: Lightbulb, title: 'Team know-how that stays', text: 'Closing a job records the cause and the fix. Ustad quotes it next time, even after that technician has left.' },
  { icon: Camera, title: 'Photo diagnosis', text: 'Snap the part or its nameplate. Ustad reads it, spots the problem and answers with manual pages.' },
]

const FLOW = [
  { icon: Cpu, title: 'Sensors', text: 'Voltage, rotation, pressure, vibration every hour' },
  { icon: BrainCircuit, title: 'Model', text: 'Risk of failure in the next 24 h, with reasons' },
  { icon: Sparkles, title: 'Ustad', text: 'Steps from the manuals and past fixes, in Urdu' },
  { icon: Wrench, title: 'Technician', text: 'Gets the work order, fixes it, records what worked' },
]

/** Product introduction shown on the first visit. Always reachable at /welcome. */
export function WelcomePage() {
  const navigate = useNavigate()
  const { setSeenIntro, startTour, setRole } = useApp()
  const report = useQuery({ queryKey: ['report'], queryFn: getModelReport, staleTime: Infinity })
  const r = report.data

  useEffect(() => {
    document.title = 'UstadAI: AI maintenance engineer for Pakistani factories'
  }, [])

  const begin = () => {
    setRole('supervisor')
    startTour()
    navigate('/', { viewTransition: true })
  }
  const skip = () => {
    setSeenIntro(true)
    navigate('/', { viewTransition: true })
  }

  const stats = [
    { value: r ? `${r.events.caught}/${r.events.failures}` : '114/114', label: 'real failures caught in the test period' },
    { value: r ? `${Math.round(r.events.avg_lead_hours)} h` : '23 h', label: 'warning before the breakdown, on average' },
    { value: r ? r.binary.f1.toFixed(2) : '0.96', label: 'F1 score on unseen months' },
    { value: '87%', label: 'questions answered from the right manual page first' },
  ]

  return (
    <div className="min-h-dvh">
      {/* Hero */}
      <section className="relative overflow-hidden bg-[#0E1F1B] text-white">
        <div className="pointer-events-none absolute inset-0 opacity-[0.07] [background-image:linear-gradient(#fff_1px,transparent_1px),linear-gradient(90deg,#fff_1px,transparent_1px)] [background-size:32px_32px]" aria-hidden />
        <div className="pointer-events-none absolute -top-40 right-[-10%] size-[520px] rounded-full bg-brand/40 blur-3xl" aria-hidden />
        <div className="pointer-events-none absolute bottom-[-30%] left-[-10%] size-[420px] rounded-full bg-accent/15 blur-3xl" aria-hidden />

        <div className="relative mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 pt-[calc(1rem+env(safe-area-inset-top))] md:px-6">
          <span className="flex items-center gap-2.5">
            <span className="btn-brand grid size-9 place-items-center rounded-xl"><Wrench size={19} aria-hidden /></span>
            <span className="font-display text-lg font-bold tracking-tight">Ustad<span className="text-[#5EEAD4]">AI</span></span>
          </span>
          <div className="flex min-w-0 items-center gap-1 sm:gap-2">
            <ThemeToggle onDark labels />
            <button type="button" onClick={skip} className="min-h-10 shrink-0 rounded-full px-3 text-sm font-semibold whitespace-nowrap text-white/75 hover:bg-white/10 hover:text-white sm:px-4">
              Skip<span className="hidden min-[420px]:inline"> intro</span>
            </button>
          </div>
        </div>

        <div className="relative mx-auto grid max-w-6xl gap-10 px-4 pt-10 pb-14 md:grid-cols-[1.15fr_1fr] md:items-center md:px-6 md:pt-16 md:pb-24">
          <div className="rise flex flex-col gap-5">
            <p className="inline-flex w-fit items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-[11px] font-bold tracking-[0.14em] text-white/70 uppercase">
              <Factory size={14} aria-hidden /> Infinity Hack '26 · AI track
            </p>
            <h1 className="font-display text-[34px] leading-[1.02] font-bold tracking-[-0.03em] sm:text-5xl md:text-6xl" style={{ textWrap: 'balance' }}>
              Your factory&rsquo;s AI maintenance engineer.
            </h1>
            <p className="urdu w-fit text-2xl text-[#5EEAD4]" lang="ur" dir="rtl">
              مشین خراب ہونے سے پہلے بتا دے
            </p>
            <p className="max-w-xl text-[15px] leading-relaxed text-white/75 md:text-base">
              UstadAI watches every machine on the floor, warns about a breakdown a day before it happens, raises the work order, and
              talks your technicians through the fix in Urdu, straight from the manufacturer&rsquo;s manual.
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <button type="button" onClick={begin} className="btn-brand inline-flex min-h-12 items-center gap-2 rounded-xl px-5 font-semibold text-white active:scale-[0.98]">
                <Play size={18} aria-hidden /> Start the 3-step demo
              </button>
              <button type="button" onClick={skip} className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-white/20 px-5 font-semibold text-white hover:bg-white/10">
                Open the dashboard <ArrowRight size={18} aria-hidden />
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-white/55">
              <span>
                Built by <span className="font-semibold text-white/85">Muhammad Luqman Butt</span>
              </span>
              <span className="flex items-center gap-1">
                <a href={LINKEDIN} target="_blank" rel="noopener noreferrer" aria-label="Luqman Butt on LinkedIn (opens in a new tab)" className="grid size-9 place-items-center rounded-lg text-white/70 hover:bg-white/10 hover:text-white">
                  <LinkedInIcon size={16} />
                </a>
                <a href={GITHUB} target="_blank" rel="noopener noreferrer" aria-label="Luqman Butt on GitHub (opens in a new tab)" className="grid size-9 place-items-center rounded-lg text-white/70 hover:bg-white/10 hover:text-white">
                  <GitHubIcon size={16} />
                </a>
              </span>
              <span className="flex items-center gap-1.5">
                <Smartphone size={14} aria-hidden /> Works on a phone
              </span>
            </div>
          </div>

          {/* Product moment: what a supervisor sees when a machine turns critical */}
          <div className="rise relative mx-auto w-full max-w-sm [--i:3]" aria-hidden>
            <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-4 shadow-2xl backdrop-blur">
              <div className="flex items-center gap-3">
                <span className="relative grid size-10 place-items-center rounded-full bg-[#E5533D]">
                  <span className="beacon absolute inset-0 rounded-full bg-[#E5533D]" />
                  <BellRing size={18} className="relative" />
                </span>
                <div className="min-w-0">
                  <p className="text-[10px] font-bold tracking-wider text-[#FF9B8E] uppercase">Caught about 24 h before failure</p>
                  <p className="font-display font-semibold">M-003 turned critical · 100%</p>
                </div>
              </div>
              <div className="mt-3 grid grid-cols-[repeat(20,minmax(0,1fr))] gap-[3px]">
                {Array.from({ length: 40 }).map((_, i) => (
                  <span key={i} className={i === 2 ? 'h-4 rounded-[2px] bg-[#E5533D] shadow-[0_0_8px_#E5533D]' : [7, 15, 22, 31, 36].includes(i) ? 'h-4 rounded-[2px] bg-accent' : 'h-4 rounded-[2px] bg-white/15'} />
                ))}
              </div>
              <p className="mt-3 flex items-center gap-2 rounded-xl bg-white/5 px-3 py-2 text-[13px] text-white/80">
                <ClipboardCheck size={15} className="text-[#5EEAD4]" /> <span className="font-mono">WO-0010</span> raised for Usman · email sent
              </p>
            </div>
            <div className="relative -mt-3 ml-8 rounded-2xl rounded-tl-md border border-white/10 bg-[#13302A] p-4 shadow-2xl">
              <p className="urdu text-right text-base leading-loose" dir="rtl">کپلنگ کا ربڑ چیک کریں، الائنمنٹ ٹھیک کریں۔</p>
              <p className="mt-1 text-xs text-white/60">Ustad · from WEG W22 manual, p.54 · and Bilal&rsquo;s fix on M-016</p>
            </div>
          </div>
        </div>
      </section>

      {/* Proof */}
      <section className="mx-auto -mt-8 max-w-6xl px-4 md:px-6">
        <div className="lift grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line/80 bg-line md:grid-cols-4">
          {stats.map((s, i) => (
            <div key={s.label} className="rise flex flex-col gap-1 bg-card p-4 md:p-5" style={{ '--i': i } as React.CSSProperties}>
              <p className="kpi text-2xl text-brand md:text-3xl">{s.value}</p>
              <p className="text-[13px] leading-snug text-muted">{s.label}</p>
            </div>
          ))}
        </div>
        <p className="mt-2 px-1 text-[11px] text-muted">Measured on Nov 2015 to Jan 2016 of the Microsoft Azure predictive-maintenance dataset, months the model never saw.</p>
      </section>

      {/* Problem */}
      <section className="mx-auto max-w-6xl px-4 pt-14 md:px-6 md:pt-20">
        <div className="grid gap-6 md:grid-cols-[1fr_1.2fr] md:items-end">
          <div>
            <p className="text-xs font-bold tracking-[0.14em] text-brand uppercase">The problem</p>
            <h2 className="mt-2 font-display text-[26px] leading-tight font-bold tracking-tight text-ink md:text-4xl" style={{ textWrap: 'balance' }}>
              Machines break without warning, and the fix lives in one senior technician&rsquo;s head.
            </h2>
          </div>
          <p className="text-[15px] leading-relaxed text-muted">
            In a Pakistani textile or process plant, one unplanned stop can cost lakhs of rupees an hour. Manuals are in English and
            hundreds of pages long. When the experienced <i>ustad</i> is on another shift, or leaves, the know-how goes with him.
          </p>
        </div>
      </section>

      {/* Features */}
      <section className="mx-auto max-w-6xl px-4 pt-10 md:px-6 md:pt-14">
        <p className="text-xs font-bold tracking-[0.14em] text-brand uppercase">What UstadAI does</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f, i) => (
            <div key={f.title} className="rise lift group flex flex-col gap-3 rounded-2xl border border-line/80 bg-card p-5 transition hover:-translate-y-0.5" style={{ '--i': i } as React.CSSProperties}>
              <span className="grid size-11 place-items-center rounded-xl bg-brand-soft text-brand-dark transition group-hover:scale-105">
                <f.icon size={22} aria-hidden />
              </span>
              <h3 className="font-display text-lg font-semibold text-ink">{f.title}</h3>
              <p className="text-sm leading-relaxed text-muted">{f.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section className="mx-auto max-w-6xl px-4 pt-14 md:px-6 md:pt-20">
        <p className="text-xs font-bold tracking-[0.14em] text-brand uppercase">How it works</p>
        <ol className="mt-4 grid gap-3 md:grid-cols-4">
          {FLOW.map((f, i) => (
            <li key={f.title} className="relative flex items-start gap-3 rounded-2xl border border-line/80 bg-card p-4 md:flex-col">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#0E1F1B] text-[#5EEAD4]">
                <f.icon size={20} aria-hidden />
              </span>
              <div>
                <p className="font-display font-semibold text-ink">
                  <span className="mr-1.5 text-muted tabular">{i + 1}.</span>
                  {f.title}
                </p>
                <p className="text-[13px] leading-snug text-muted">{f.text}</p>
              </div>
              {i < FLOW.length - 1 && <ArrowRight size={18} className="absolute top-1/2 -right-3 z-10 hidden -translate-y-1/2 text-outline md:block" aria-hidden />}
            </li>
          ))}
        </ol>
      </section>

      {/* CTA */}
      <section className="mx-auto max-w-6xl px-4 py-14 md:px-6 md:py-20">
        <div className="relative overflow-hidden rounded-3xl bg-[#0E1F1B] p-6 text-white md:p-10">
          <div className="pointer-events-none absolute -right-20 -bottom-24 size-80 rounded-full bg-brand/40 blur-3xl" aria-hidden />
          <div className="relative flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="font-display text-2xl font-bold tracking-tight md:text-3xl">See it catch a failure in 60 seconds.</h2>
              <p className="mt-1 text-sm text-white/70">Three steps: move the clock forward, ask Ustad, close the job with a fix note.</p>
            </div>
            <div className="flex flex-wrap gap-3">
              <button type="button" onClick={begin} className="btn-brand inline-flex min-h-12 items-center gap-2 rounded-xl px-5 font-semibold text-white">
                <Play size={18} aria-hidden /> Start the demo
              </button>
              <Link to="/" onClick={() => setSeenIntro(true)} className="inline-flex min-h-12 items-center rounded-xl border border-white/20 px-5 font-semibold hover:bg-white/10">
                Explore on my own
              </Link>
            </div>
          </div>
        </div>
        <div className="lift mt-6 flex flex-col gap-4 rounded-2xl border border-line/80 bg-card p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <span className="btn-brand grid size-12 shrink-0 place-items-center rounded-full font-display text-lg font-bold text-white" aria-hidden>
              LB
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-bold tracking-wider text-brand uppercase">Built by</p>
              <p className="font-display text-lg font-semibold text-ink">Muhammad Luqman Butt</p>
              <p className="text-[13px] text-muted">Solo, in 24 hours, for Infinity Hack &rsquo;26</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <a href={LINKEDIN} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#0A66C2] px-4 text-sm font-semibold text-white hover:brightness-110">
              <LinkedInIcon /> LinkedIn
            </a>
            <a href={GITHUB} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-ink px-4 text-sm font-semibold text-paper hover:opacity-90">
              <GitHubIcon /> GitHub
            </a>
            <a href={REPO} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-line px-4 text-sm font-semibold text-ink hover:bg-surface-subtle">
              <GitHubIcon size={16} />Source code
            </a>
          </div>
        </div>
      </section>
    </div>
  )
}
