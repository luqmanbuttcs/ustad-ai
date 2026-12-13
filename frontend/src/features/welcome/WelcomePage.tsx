import { useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  Activity, ArrowRight, BellRing, BookOpenText, BrainCircuit, Camera, ClipboardCheck, Cpu, Factory,
  Laptop, Lightbulb, Mic, Play, Smartphone, Sparkles, Wrench,
} from 'lucide-react'
import { getModelReport } from '../../api'
import { useApp } from '../../store'
import { ThemeToggle } from '../../components/AppShell'
import { BuilderPhoto, GITHUB, GitHubIcon, LINKEDIN, LinkedInIcon, REPO } from '../../components/BrandIcons'

const FEATURES = [
  { icon: Activity, title: 'Failure warning 24 h early', text: 'An XGBoost model plus sensor guardrails scores every machine every hour and says which part is likely to fail, and why.' },
  { icon: Mic, title: 'Ask Ustad in Urdu, by voice', text: 'Type or speak in Urdu, Roman Urdu or English. Ustad answers in your language and can read the answer aloud.' },
  { icon: BookOpenText, title: 'Answers from the real manuals', text: 'Every fix cites the motor, pump or compressor manual with the page number, so a technician can check it.' },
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
  const { setSeenIntro, startTour, setRole, theme } = useApp()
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
    { value: '83%', label: 'questions answered from the right manual page first' },
  ]

  return (
    <div className="min-h-dvh">
      {/* Hero */}
      <section className="relative overflow-hidden bg-[#E7F1EC] text-ink dark:bg-[#0E1F1B] dark:text-white">
        <div className="pointer-events-none absolute inset-0 opacity-[0.06] [background-image:linear-gradient(currentColor_1px,transparent_1px),linear-gradient(90deg,currentColor_1px,transparent_1px)] dark:opacity-[0.07] [background-size:32px_32px]" aria-hidden />
        <div className="pointer-events-none absolute -top-40 right-[-10%] size-[520px] rounded-full bg-brand/20 blur-3xl dark:bg-brand/40" aria-hidden />
        <div className="pointer-events-none absolute bottom-[-30%] left-[-10%] size-[420px] rounded-full bg-accent/20 blur-3xl dark:bg-accent/15" aria-hidden />

        <div className="relative mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 pt-[calc(1rem+env(safe-area-inset-top))] md:px-6">
          <span className="flex items-center gap-2.5">
            <span className="btn-brand grid size-9 place-items-center rounded-xl"><Wrench size={19} aria-hidden /></span>
            <span className="font-display text-lg font-bold tracking-tight">Ustad<span className="text-brand dark:text-[#5EEAD4]">AI</span></span>
          </span>
          <div className="flex min-w-0 items-center gap-1 sm:gap-2">
            <ThemeToggle onDark={theme === 'dark'} labels />
            <button type="button" onClick={skip} className="min-h-10 shrink-0 rounded-full px-3 text-sm font-semibold whitespace-nowrap text-muted hover:bg-ink/5 hover:text-ink dark:text-white/75 dark:hover:bg-white/10 dark:hover:text-white sm:px-4">
              Skip<span className="hidden min-[420px]:inline"> intro</span>
            </button>
          </div>
        </div>

        <div className="relative mx-auto grid max-w-6xl gap-10 px-4 pt-10 pb-14 md:grid-cols-[1.15fr_1fr] md:items-center md:px-6 md:pt-16 md:pb-24">
          <div className="rise flex flex-col gap-5">
            <p className="inline-flex w-fit items-center gap-2 rounded-full border border-ink/10 bg-white/60 px-3 py-1 text-[11px] font-bold tracking-[0.14em] text-muted uppercase dark:border-white/15 dark:bg-white/5 dark:text-white/70">
              <Factory size={14} aria-hidden /> Infinity Hack '26 · AI track
            </p>
            <h1 className="font-display text-[34px] leading-[1.02] font-bold tracking-[-0.03em] sm:text-5xl md:text-6xl" style={{ textWrap: 'balance' }}>
              Your factory&rsquo;s AI maintenance engineer.
            </h1>
            <p className="urdu w-fit text-2xl text-brand dark:text-[#5EEAD4]" lang="ur" dir="rtl">
              مشین خراب ہونے سے پہلے بتا دے
            </p>
            <p className="max-w-xl text-[15px] leading-relaxed text-ink/75 dark:text-white/75 md:text-base">
              UstadAI watches every machine on the floor, warns about a breakdown a day before it happens, raises the work order, and
              talks your technicians through the fix in Urdu, straight from the manufacturer&rsquo;s manual.
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <button type="button" onClick={begin} className="btn-brand inline-flex min-h-12 items-center gap-2 rounded-xl px-5 font-semibold text-white active:scale-[0.98]">
                <Play size={18} aria-hidden /> Start the 3-step demo
              </button>
              <button type="button" onClick={skip} className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-ink/15 bg-white/50 px-5 font-semibold text-ink hover:bg-white dark:border-white/20 dark:bg-transparent dark:text-white dark:hover:bg-white/10">
                Open the dashboard <ArrowRight size={18} aria-hidden />
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-3 text-xs text-muted dark:text-white/55">
              <div className="flex min-w-0 items-center gap-2.5">
                <BuilderPhoto size={40} />
                <span className="flex min-w-0 flex-col leading-tight">
                  <span className="text-[11px]">Built by</span>
                  <span className="text-[13px] font-semibold whitespace-nowrap text-ink dark:text-white/90">Muhammad Luqman Butt</span>
                </span>
                <span className="flex items-center">
                  <a href={LINKEDIN} target="_blank" rel="noopener noreferrer" aria-label="Luqman Butt on LinkedIn (opens in a new tab)" className="grid size-9 place-items-center rounded-lg text-ink/70 hover:bg-ink/5 hover:text-[#0A66C2] dark:text-white/70 dark:hover:bg-white/10 dark:hover:text-white">
                    <LinkedInIcon size={17} />
                  </a>
                  <a href={GITHUB} target="_blank" rel="noopener noreferrer" aria-label="Luqman Butt on GitHub (opens in a new tab)" className="grid size-9 place-items-center rounded-lg text-ink/70 hover:bg-ink/5 hover:text-ink dark:text-white/70 dark:hover:bg-white/10 dark:hover:text-white">
                    <GitHubIcon size={17} />
                  </a>
                </span>
              </div>
              <span
                title="Works on laptop and phone"
                className="flex items-center gap-1.5 rounded-full border border-ink/10 bg-white/60 px-2.5 py-1.5 text-ink/70 dark:border-white/15 dark:bg-white/5 dark:text-white/70"
              >
                <Laptop size={16} aria-hidden />
                <span className="h-3 w-px bg-current opacity-30" aria-hidden />
                <Smartphone size={15} aria-hidden />
                <span className="sr-only">Works on laptop and phone</span>
              </span>
            </div>
          </div>

          {/* Product moment: what a supervisor sees when a machine turns critical */}
          <div className="rise relative mx-auto w-full max-w-sm text-white [--i:3]" aria-hidden>
            <div className="rounded-2xl border border-white/10 bg-[#10231F] p-4 dark:bg-white/[0.06] shadow-2xl backdrop-blur">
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
      <section className="relative z-10 mx-auto -mt-8 max-w-6xl px-4 md:px-6">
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
        <div className="relative overflow-hidden rounded-3xl bg-brand-soft p-6 text-ink md:p-10 dark:bg-[#0E1F1B] dark:text-white">
          <div className="pointer-events-none absolute -right-20 -bottom-24 size-80 rounded-full bg-brand/20 blur-3xl dark:bg-brand/40" aria-hidden />
          <div className="relative flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="font-display text-2xl font-bold tracking-tight md:text-3xl">See it catch a failure in 60 seconds.</h2>
              <p className="mt-1 text-sm text-muted dark:text-white/70">Three steps: move the clock forward, ask Ustad, close the job with a fix note.</p>
            </div>
            <div className="flex flex-wrap gap-3">
              <button type="button" onClick={begin} className="btn-brand inline-flex min-h-12 items-center gap-2 rounded-xl px-5 font-semibold text-white">
                <Play size={18} aria-hidden /> Start the demo
              </button>
              <Link to="/" onClick={() => setSeenIntro(true)} className="inline-flex min-h-12 items-center rounded-xl border border-ink/15 px-5 font-semibold hover:bg-white/60 dark:border-white/20 dark:hover:bg-white/10">
                Explore on my own
              </Link>
            </div>
          </div>
        </div>
        <div className="lift mt-6 flex flex-col items-center gap-5 rounded-2xl border border-line/80 bg-card p-5 text-center sm:flex-row sm:justify-between sm:text-left">
          <div className="flex min-w-0 flex-col items-center gap-3 sm:flex-row sm:gap-4">
            <BuilderPhoto size={88} />
            <div className="min-w-0">
              <p className="text-[11px] font-bold tracking-wider text-brand uppercase">Built by</p>
              <p className="font-display text-xl font-semibold text-ink">Muhammad Luqman Butt</p>
              <p className="text-[13px] text-muted" style={{ textWrap: 'balance' }}>
                Solo, in 24 hours, for <span className="whitespace-nowrap">Infinity Hack &rsquo;26</span>
              </p>
            </div>
          </div>
          <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:justify-end">
            <a href={LINKEDIN} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#0A66C2] px-4 text-sm font-semibold text-white hover:brightness-110">
              <LinkedInIcon /> LinkedIn
            </a>
            <a href={GITHUB} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-ink px-4 text-sm font-semibold text-paper hover:opacity-90">
              <GitHubIcon /> GitHub
            </a>
            <a href={REPO} target="_blank" rel="noopener noreferrer" className="col-span-2 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-line px-4 text-sm font-semibold text-ink hover:bg-surface-subtle">
              <GitHubIcon size={16} /> Source code
            </a>
          </div>
        </div>
      </section>
    </div>
  )
}
