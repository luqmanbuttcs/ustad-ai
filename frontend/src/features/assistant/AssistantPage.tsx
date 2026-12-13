import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { AlertTriangle, BookOpen, ClipboardPlus, History, Lightbulb, Loader2, Mic, Send, ShieldAlert, Square, Volume2, Camera, ScanEye } from 'lucide-react'
import { createWorkOrder, diagnosePhoto, listMachines, sendChat } from '../../api'
import { shrinkPhoto } from '../../lib/image'
import { useVoice } from '../../lib/useVoice'
import { useSpeak } from '../../lib/useSpeak'
import { ApiError } from '../../api/client'
import type { ChatResponse, Citation, PhotoVision } from '../../api/types'
import { Button, StatusBadge } from '../../components/ui'
import { cn, fmtDate, isUrduScript } from '../../lib/utils'

type Msg =
  | { role: 'user'; text: string; image?: string }
  | { role: 'bot'; res: ChatResponse; autoplay?: boolean; vision?: PhotoVision }
  | { role: 'error'; text: string }

const CHIPS = ['Motor bohat garam ho rahi hai', 'Pump se pani leak ho raha hai', 'Vibration zyada hai, bearing ki awaaz', 'موٹر سے آواز آ رہی ہے', 'Motor is overheating, what should I check?']
const SESSION = crypto.randomUUID()

function Bubble({ text, mine }: { text: string; mine?: boolean }) {
  return (
    <p dir="auto" className={cn('whitespace-pre-wrap', isUrduScript(text) && 'urdu')}>
      {text}
      <span className="sr-only">{mine ? ' (you)' : ''}</span>
    </p>
  )
}

function CitationDialog({ c, onClose }: { c: Citation | null; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (c && !ref.current?.open) ref.current?.showModal()
  }, [c])
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      closedby="any"
      aria-labelledby="cite-title"
      className="m-auto w-[min(640px,92vw)] rounded-xl p-0 shadow-xl"
    >
      {c && (
        <div className="flex flex-col gap-3 p-5">
          <h1 id="cite-title" className="text-base font-semibold">
            {c.manual}, page {c.page}
            {c.printed_page && c.printed_page !== String(c.page) ? ` (printed page ${c.printed_page})` : ''}
          </h1>
          <pre className="max-h-[60vh] overflow-auto rounded-lg bg-slate-50 p-3 text-sm whitespace-pre-wrap">{c.snippet}</pre>
          <form method="dialog" className="flex justify-end">
            <Button type="submit" variant="secondary">
              Close
            </Button>
          </form>
        </div>
      )}
    </dialog>
  )
}

function CreateWorkOrder({ r }: { r: ChatResponse }) {
  const qc = useQueryClient()
  const [code, setCode] = useState<string | null>(null)
  const s = r.suggested_work_order
  const create = useMutation({
    mutationFn: () =>
      createWorkOrder({
        machine_id: s!.machine_id,
        component: s!.component,
        problem: s!.problem,
        priority: s!.priority,
        source: 'chat',
        steps: r.steps.length ? r.steps : undefined,
      }),
    onSuccess: (wo) => {
      setCode(wo.code)
      toast.success(`${wo.code} created${wo.assignee_name ? ` and assigned to ${wo.assignee_name}` : ''}`)
      qc.invalidateQueries({ queryKey: ['work-orders'] })
      qc.invalidateQueries({ queryKey: ['machines'] })
    },
    onError: (e: Error) => {
      if (e instanceof ApiError && e.code === 'ALREADY_OPEN') setCode(String(e.details.code ?? 'open'))
      toast.error(e.message)
    },
  })
  if (!s) return null
  if (code)
    return (
      <p className="text-xs text-slate-600" dir="ltr">
        Work order <span className="font-mono font-semibold">{code}</span> is open for M-{String(s.machine_id).padStart(3, '0')}.
      </p>
    )
  return (
    <div dir="ltr">
      <Button variant="secondary" disabled={create.isPending} onClick={() => create.mutate()} className="min-h-9 text-xs">
        <ClipboardPlus size={15} aria-hidden /> Create {s.priority} work order for M-{String(s.machine_id).padStart(3, '0')}
      </Button>
    </div>
  )
}

const LISTEN_LABEL: Record<string, string> = { ur: 'سنیں', roman_ur: 'Sunein', en: 'Listen' }

function spokenText(r: ChatResponse) {
  if (r.spoken) return { text: r.spoken, language: r.language === 'en' ? 'en' : 'ur' }
  const parts = [r.safety_warning, r.answer, ...r.steps].filter(Boolean)
  return { text: parts.join(r.language === 'en' ? '. ' : '۔ '), language: r.language }
}

function ListenButton({ r, autoplay }: { r: ChatResponse; autoplay?: boolean }) {
  const s = useSpeak()
  const started = useRef(false)
  const { text, language } = spokenText(r)
  useEffect(() => {
    // Asked by voice: answer by voice, the technician's hands are busy.
    if (autoplay && !started.current && text) {
      started.current = true
      void s.speak(text, language)
    }
  }, [autoplay]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!text) return null
  return (
    <div dir="ltr">
      <Button variant="secondary" onClick={() => s.toggle(text, language)} disabled={s.state === 'loading'} className="min-h-9 text-xs" aria-label={s.state === 'playing' ? 'Stop reading aloud' : 'Read the answer aloud'}>
        {s.state === 'loading' ? <Loader2 size={15} className="animate-spin" aria-hidden /> : s.state === 'playing' ? <Square size={15} aria-hidden /> : <Volume2 size={15} aria-hidden />}
        <span className={cn(r.language === 'ur' && 'urdu')}>{s.state === 'playing' ? 'Stop' : LISTEN_LABEL[r.language] ?? 'Listen'}</span>
      </Button>
    </div>
  )
}

function VisionCard({ v }: { v: PhotoVision }) {
  const plate = Object.entries(v.nameplate ?? {}).filter(([, val]) => val !== '' && val != null)
  return (
    <div className="flex flex-col gap-1 rounded-lg border border-slate-200 bg-white p-2 text-xs" dir="ltr">
      <p className="flex items-center gap-1 font-semibold text-slate-700">
        <ScanEye size={14} aria-hidden /> What Ustad sees{v.equipment ? `: ${v.equipment}` : ''}
        {v.confidence && <span className="ml-auto font-normal text-slate-500">confidence {v.confidence}</span>}
      </p>
      <p className="text-slate-700">{v.what_i_see}</p>
      {v.issues && v.issues.length > 0 && <p className="text-red-800">Visible: {v.issues.join(', ')}</p>}
      {plate.length > 0 && (
        <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
          {plate.map(([k, val]) => (
            <div key={k} className="contents">
              <dt className="text-slate-500">{k.replace(/_/g, ' ')}</dt>
              <dd className="font-medium">{String(val)}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  )
}

function BotAnswer({ r, onCite, autoplay }: { r: ChatResponse; onCite: (c: Citation) => void; autoplay?: boolean }) {
  const urdu = r.language === 'ur'
  return (
    <div className="flex flex-col gap-2" dir={urdu ? 'rtl' : 'ltr'}>
      {r.provider === 'fallback' && (
        <div className="flex items-center gap-1.5 rounded-lg bg-warn-bg px-2 py-1 text-xs text-warn-text" dir="ltr">
          <AlertTriangle size={14} aria-hidden /> AI is busy. Showing manual pages directly.
        </div>
      )}
      {r.safety_warning && (
        <p className={cn('flex items-start gap-1.5 rounded-lg bg-crit-bg px-2 py-1.5 text-sm text-red-800', urdu && 'urdu')}>
          <ShieldAlert size={16} className="mt-0.5 shrink-0" aria-hidden /> {r.safety_warning}
        </p>
      )}
      <Bubble text={r.answer} />
      <ListenButton r={r} autoplay={autoplay} />
      {r.steps.length > 0 && (
        <ol className={cn('flex list-decimal flex-col gap-1 ps-5 text-sm', urdu && 'urdu')}>
          {r.steps.map((s, i) => (
            <li key={i}>{s}</li>
          ))}
        </ol>
      )}
      {r.history_note && (
        <p className={cn('flex items-start gap-1.5 rounded-lg bg-slate-100 px-2 py-1.5 text-sm', urdu && 'urdu')}>
          <History size={16} className="mt-0.5 shrink-0" aria-hidden /> {r.history_note}
        </p>
      )}
      {r.team_fixes?.length > 0 && (
        <details className="rounded-lg border border-teal-200 bg-teal-50 px-2 py-1.5 text-xs" dir="ltr" open={!r.history_note}>
          <summary className="flex cursor-pointer items-center gap-1 font-semibold text-brand">
            <Lightbulb size={14} aria-hidden /> Team know-how ({r.team_fixes.length})
          </summary>
          <ul className="mt-1 flex flex-col gap-1.5">
            {r.team_fixes.map((f) => (
              <li key={f.code} dir="auto">
                <span className="font-medium">
                  {f.technician ?? 'Technician'} · {f.display_name} · {fmtDate(f.date)}:
                </span>{' '}
                {f.root_cause ? `${f.root_cause}. ` : ''}
                {f.fix_notes}
              </li>
            ))}
          </ul>
        </details>
      )}
      {r.citations.length > 0 && (
        <div className="flex flex-wrap gap-1.5" dir="ltr">
          {r.citations.map((c) => (
            <button
              key={`${c.manual}-${c.page}`}
              type="button"
              onClick={() => onCite(c)}
              className="inline-flex min-h-8 items-center gap-1 rounded-full border border-teal-200 bg-teal-50 px-2.5 text-xs font-medium text-brand hover:bg-teal-100"
            >
              <BookOpen size={13} aria-hidden /> {c.manual} · p.{c.page}
            </button>
          ))}
        </div>
      )}
      {r.history_refs.length > 0 && (
        <details className="text-xs text-slate-600" dir="ltr">
          <summary className="cursor-pointer">Repair history ({r.history_refs.length})</summary>
          <ul className="mt-1 flex flex-col gap-0.5">
            {r.history_refs.map((h, i) => (
              <li key={i}>
                {fmtDate(h.date)} · M-{String(h.machine_id).padStart(3, '0')} · {h.detail}
              </li>
            ))}
          </ul>
          {r.fleet && (
            <p className="mt-1">
              Across the plant, {r.fleet.component_name} failed {r.fleet.failures} times on {r.fleet.machines} machines.
            </p>
          )}
        </details>
      )}
      <CreateWorkOrder r={r} />
      <p className="text-[11px] text-slate-400" dir="ltr">
        {r.provider === 'fallback' ? 'manual search only' : `answered by ${r.provider}`} · {(r.latency_ms / 1000).toFixed(1)} s
      </p>
    </div>
  )
}

export function AssistantPage() {
  const [params] = useSearchParams()
  const [machineId, setMachineId] = useState<number | null>(params.get('machine') ? Number(params.get('machine')) : null)
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [text, setText] = useState('')
  const [cite, setCite] = useState<Citation | null>(null)
  const endRef = useRef<HTMLDivElement>(null)
  const machines = useQuery({ queryKey: ['machines'], queryFn: listMachines })
  const selected = machines.data?.find((m) => m.id === machineId)

  const chat = useMutation({
    mutationFn: sendChat,
    onSuccess: (res, vars) => setMsgs((m) => [...m, { role: 'bot', res, autoplay: vars.input_mode === 'voice' }]),
    onError: (e: Error) => setMsgs((m) => [...m, { role: 'error', text: e.message }]),
  })

  const fileRef = useRef<HTMLInputElement>(null)
  const photo = useMutation({
    mutationFn: async ({ file, note }: { file: File; note: string }) => diagnosePhoto(await shrinkPhoto(file), note, machineId, SESSION),
    onSuccess: (r) => setMsgs((m) => [...m, { role: 'bot', res: r.answer, vision: r.vision }]),
    onError: (e: Error) => setMsgs((m) => [...m, { role: 'error', text: e.message }]),
  })
  const busy = chat.isPending || photo.isPending
  useEffect(() => {
    // Braces matter: newer browsers return a Promise from scrollIntoView, and React treats an
    // effect's return value as its cleanup function.
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [msgs, chat.isPending, photo.isPending])
  const onPhoto = (file: File | undefined) => {
    if (!file || busy) return
    const note = text.trim()
    setMsgs((m) => [...m, { role: 'user', text: note, image: URL.createObjectURL(file) }])
    setText('')
    photo.mutate({ file, note })
  }

  const send = (message: string, mode: 'text' | 'voice' = 'text') => {
    const t = message.trim()
    if (!t || busy) return
    setMsgs((m) => [...m, { role: 'user', text: t }])
    setText('')
    chat.mutate({ message: t, machine_id: machineId, session_id: SESSION, input_mode: mode })
  }
  const voice = useVoice((t) => send(t, 'voice'))
  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    send(text)
  }
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      send(text)
    }
  }

  return (
    <div className="mx-auto flex h-[calc(100dvh-9rem)] max-w-3xl flex-col gap-3 md:h-[calc(100dvh-7rem)]">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-lg font-bold">Ask Ustad</h1>
        <label className="ml-auto flex items-center gap-1.5 text-sm text-slate-600">
          Machine
          <select
            value={machineId ?? ''}
            onChange={(e) => setMachineId(e.target.value ? Number(e.target.value) : null)}
            className="min-h-10 rounded-lg border border-slate-300 bg-white px-2 text-sm"
          >
            <option value="">Not sure / general</option>
            {machines.data?.map((m) => (
              <option key={m.id} value={m.id}>
                {m.display_name} {m.status === 'red' ? '🔴' : m.status === 'yellow' ? '🟡' : ''}
              </option>
            ))}
          </select>
        </label>
        {selected && <StatusBadge status={selected.status} />}
      </div>

      <div className="flex-1 overflow-y-auto rounded-xl border border-slate-200 bg-white p-4" aria-live="polite">
        {msgs.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-center text-sm text-slate-500">
            <p>
              Describe the problem in English, Urdu or Roman Urdu.
              <br />
              <span className="urdu">اپنا مسئلہ لکھیں</span>
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              {CHIPS.map((c) => (
                <button key={c} type="button" onClick={() => send(c)} dir="auto" className={cn('min-h-9 rounded-full border border-slate-300 px-3 text-xs hover:bg-slate-50', isUrduScript(c) && 'urdu text-sm')}>
                  {c}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="flex flex-col gap-3">
          {msgs.map((m, i) =>
            m.role === 'user' ? (
              <div key={i} className="ml-auto flex max-w-[85%] flex-col gap-1.5 rounded-2xl rounded-br-sm bg-brand px-3 py-2 text-sm text-white">
                {m.image && <img src={m.image} alt="Photo sent to Ustad" className="max-h-48 rounded-lg object-cover" />}
                {m.text && <Bubble text={m.text} mine />}
              </div>
            ) : m.role === 'bot' ? (
              <div key={i} className="flex max-w-[92%] flex-col gap-2 rounded-2xl rounded-bl-sm bg-slate-50 px-3 py-2 text-sm">
                {m.vision && <VisionCard v={m.vision} />}
                <BotAnswer r={m.res} onCite={setCite} autoplay={m.autoplay} />
              </div>
            ) : (
              <div key={i} role="alert" className="max-w-[92%] rounded-2xl bg-red-50 px-3 py-2 text-sm text-red-800">
                {m.text}
              </div>
            ),
          )}
          {busy && (
            <div className="w-fit animate-pulse rounded-2xl bg-slate-100 px-3 py-2 text-sm text-slate-500">
              {photo.isPending ? 'Ustad photo dekh raha hai…' : 'Ustad soch raha hai…'}
            </div>
          )}
          <div ref={endRef} />
        </div>
      </div>

      <form onSubmit={onSubmit} className="flex items-end gap-2">
        <label className="flex-1">
          <span className="sr-only">Your question</span>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKey}
            rows={2}
            maxLength={1000}
            dir="auto"
            placeholder={voice.state === 'recording' ? 'Listening… tap ■ when done / bolain…' : 'Type or tap the mic… / likhein ya bolain…'}
            className={cn('w-full resize-none rounded-xl border border-slate-300 px-3 py-2 text-sm', isUrduScript(text) && 'urdu')}
          />
        </label>
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" hidden onChange={(e) => { onPhoto(e.target.files?.[0]); e.target.value = '' }} />
        <Button
          variant="secondary"
          onClick={() => fileRef.current?.click()}
          disabled={busy}
          className="min-h-12 px-4"
          aria-label="Send a photo of the machine, part or nameplate"
        >
          <Camera size={18} aria-hidden />
        </Button>
        {voice.supported && (
          <Button
            variant={voice.state === 'recording' ? 'primary' : 'secondary'}
            onClick={voice.toggle}
            disabled={voice.state === 'transcribing' || busy}
            className={cn('min-h-12 px-4', voice.state === 'recording' && 'animate-pulse bg-red-600 hover:bg-red-700')}
            aria-label={voice.state === 'recording' ? 'Stop recording' : 'Speak your question (Urdu or English)'}
          >
            {voice.state === 'recording' ? <Square size={18} aria-hidden /> : voice.state === 'transcribing' ? <Loader2 size={18} className="animate-spin" aria-hidden /> : <Mic size={18} aria-hidden />}
          </Button>
        )}
        <Button type="submit" disabled={!text.trim() || busy} className="min-h-12 px-4" aria-label="Send">
          <Send size={18} aria-hidden />
        </Button>
      </form>
      <CitationDialog c={cite} onClose={() => setCite(null)} />
    </div>
  )
}
