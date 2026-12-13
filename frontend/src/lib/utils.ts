import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'
import type { Status } from '../api/types'

export const cn = (...v: ClassValue[]) => twMerge(clsx(v))

export const STATUS_META: Record<Status, { emoji: string; label: string; roman: string; urdu: string; chip: string; ring: string; text: string; bar: string }> = {
  green: { emoji: '🟢', label: 'Healthy', roman: 'Theek', urdu: 'ٹھیک', chip: 'bg-ok-bg text-ok-text', ring: 'border-line', text: 'text-ok', bar: 'bg-ok' },
  yellow: { emoji: '🟡', label: 'Watch', roman: 'Nazar rakhein', urdu: 'نظر رکھیں', chip: 'bg-warn-bg text-warn-text', ring: 'border-line', text: 'text-warn', bar: 'bg-warn' },
  red: { emoji: '🔴', label: 'Critical', roman: 'Khatra', urdu: 'خطرہ', chip: 'bg-crit-bg text-crit-text', ring: 'border-line border-l-4 border-l-crit', text: 'text-crit', bar: 'bg-crit' },
}

export const pct = (x: number) => `${Math.round(x * 100)}%`

export const fmtTime = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'

export const fmtDate = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })

export const isUrduScript = (s: string) => /[؀-ۿ]/.test(s)

export const SENSOR_LABELS: Record<string, { label: string; unit: string; color: string }> = {
  volt: { label: 'Voltage', unit: 'V', color: '#0F766E' },
  rotate: { label: 'Rotation', unit: 'rpm', color: '#B26A00' },
  pressure: { label: 'Pressure', unit: 'psi', color: '#3D5A80' },
  vibration: { label: 'Vibration', unit: 'mm/s', color: '#0E7490' },
}
