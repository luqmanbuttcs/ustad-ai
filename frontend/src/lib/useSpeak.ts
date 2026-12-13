import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { speakText } from '../api'

type SpeakState = 'idle' | 'loading' | 'playing'

// Only one answer speaks at a time across the page.
let stopCurrent: (() => void) | null = null

function browserVoice(text: string, language: string, onEnd: () => void): boolean {
  if (!('speechSynthesis' in window)) return false
  const want = language === 'en' ? 'en' : 'ur'
  const voice = speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith(want))
  if (!voice) return false
  const u = new SpeechSynthesisUtterance(text)
  u.voice = voice
  u.lang = voice.lang
  u.onend = onEnd
  u.onerror = onEnd
  speechSynthesis.speak(u)
  stopCurrent = () => speechSynthesis.cancel()
  return true
}

/** Reads an answer aloud: server Urdu neural voice first, the browser's own Urdu voice as fallback. */
export function useSpeak() {
  const [state, setState] = useState<SpeakState>('idle')
  const audio = useRef<HTMLAudioElement | null>(null)
  const url = useRef<string | null>(null)

  const stop = () => {
    audio.current?.pause()
    if ('speechSynthesis' in window) speechSynthesis.cancel()
    setState('idle')
  }
  const speak = async (text: string, language: string) => {
    stopCurrent?.()
    stopCurrent = stop
    setState('loading')
    try {
      const blob = await speakText(text, language)
      if (url.current) URL.revokeObjectURL(url.current)
      url.current = URL.createObjectURL(blob)
      const a = new Audio(url.current)
      audio.current = a
      a.onended = () => setState('idle')
      await a.play()
      setState('playing')
    } catch {
      if (browserVoice(text, language, () => setState('idle'))) setState('playing')
      else {
        setState('idle')
        toast.error('Spoken reply is not available right now.')
      }
    }
  }
  useEffect(
    () => () => {
      audio.current?.pause()
      if (url.current) URL.revokeObjectURL(url.current)
    },
    [],
  )
  return { state, speak, stop, toggle: (text: string, language: string) => (state === 'idle' ? void speak(text, language) : stop()) }
}
