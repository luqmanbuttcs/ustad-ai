import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { transcribe } from '../api'

type RecState = 'idle' | 'recording' | 'transcribing'

export function useVoice(onText: (text: string) => void) {
  const [state, setState] = useState<RecState>('idle')
  const rec = useRef<MediaRecorder | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const supported = typeof window !== 'undefined' && 'MediaRecorder' in window && !!navigator.mediaDevices?.getUserMedia

  const stop = () => {
    window.clearTimeout(timer.current)
    if (rec.current?.state === 'recording') rec.current.stop()
  }
  const start = async () => {
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch {
      toast.error('Microphone permission was blocked. Allow it in the browser address bar, or type instead.')
      return
    }
    const r = new MediaRecorder(stream)
    const parts: Blob[] = []
    r.ondataavailable = (e) => e.data.size && parts.push(e.data)
    r.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop())
      const blob = new Blob(parts, { type: r.mimeType || 'audio/webm' })
      if (blob.size < 1500) {
        setState('idle')
        toast.error('Recording was too short. Tap the mic, speak, then tap again.')
        return
      }
      setState('transcribing')
      try {
        const { text } = await transcribe(blob)
        onText(text)
      } catch (e) {
        toast.error((e as Error).message)
      } finally {
        setState('idle')
      }
    }
    rec.current = r
    r.start()
    setState('recording')
    timer.current = window.setTimeout(stop, 30_000) // hard cap: 30 s
  }
  useEffect(() => () => stop(), [])
  return { state, supported, toggle: () => (state === 'recording' ? stop() : state === 'idle' ? void start() : undefined) }
}
