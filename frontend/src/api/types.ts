export type Status = 'green' | 'yellow' | 'red'

export interface Reason {
  feature: string
  text: string
  shap?: number | null
  pct_change?: number | null
  guardrail?: boolean | null
}

export interface MachineSummary {
  id: number
  display_name: string
  model: string
  age: number
  line: string
  status: Status
  risk: number
  likely_component: string | null
  component_name: string | null
  top_reason: string | null
  reasons: Reason[]
  low_history: boolean
  open_work_order: string | null
  updated_at: string | null
}

export interface HistoryRef {
  date: string
  machine_id: number
  kind: 'maintenance' | 'error' | 'failure'
  component?: string | null
  detail: string
}

export interface MachineDetail extends MachineSummary {
  normal_ranges: Record<string, { normal: number; low: number; high: number }>
  history: HistoryRef[]
}

export interface TelemetryPoint {
  ts: string
  volt: number
  rotate: number
  pressure: number
  vibration: number
  source: string
}

export interface RiskPoint { ts: string; risk: number; status: Status }

export interface SimState { sim_now: string; start: string; end: string }

export interface Transition { machine_id: number; previous: Status | null; current: Status; prediction_id: number }

export interface AdvanceResult extends SimState {
  changed: Transition[]
  work_orders_created: unknown[]
  alerts_sent: unknown[]
}

export interface ScoreResult {
  machine_id: number
  display_name: string
  scored_at: string
  risk: number
  status: Status
  previous_status: Status | null
  likely_component: string | null
  component_name: string | null
  low_history: boolean
  reasons: Reason[]
}

export interface TelemetryResult {
  accepted: number
  rejected: { row: number; reason: string }[]
  fixed: { row: number; field: string; action: string }[]
  results: ScoreResult[]
  transitions: Transition[]
  work_orders_created: unknown[]
  alerts_sent: unknown[]
}

export interface TelemetryRowIn {
  datetime: string
  machineID: number
  volt: number
  rotate: number
  pressure: number
  vibration: number
}

export interface BinaryMetrics {
  precision: number
  recall: number
  f1: number
  pr_auc: number
  confusion: number[][]
  support_pos: number
  support_total: number
}

export interface ModelReport {
  horizon_hours: number
  train_period: string
  val_period: string
  test_period: string
  thresholds: { yellow: number; red: number }
  binary: BinaryMetrics
  model_only: BinaryMetrics
  per_component: Record<string, { precision: number; recall: number; f1: number; support: number }>
  events: { failures: number; caught: number; event_recall: number; avg_lead_hours: number }
  baseline: { name: string; precision: number; recall: number; f1: number }
}

export interface Health {
  status: string
  sim_now: string
  llm: { groq_configured: boolean; gemini_configured: boolean }
  rag_loaded: boolean
  alerts_configured: boolean
}

export type Lang = 'en' | 'ur' | 'roman_ur'

export interface Citation {
  manual: string
  page: number
  printed_page?: string | null
  snippet: string
  score: number
}

export interface ChatHistoryRef {
  date: string
  machine_id: number
  kind: 'maintenance' | 'error' | 'failure'
  component: string | null
  detail: string
}

export interface ChatResponse {
  answer: string
  language: Lang
  safety_warning: string | null
  steps: string[]
  history_note: string | null
  citations: Citation[]
  found: boolean
  history_refs: ChatHistoryRef[]
  fleet: { component: string; component_name: string; failures: number; machines: number } | null
  health: { machine: string; status: Status | 'unknown'; risk?: number; component_name?: string | null; reasons?: string[] } | null
  suggested_work_order: { machine_id: number; component: string | null; priority: 'P1' | 'P2' | 'P3'; problem: string } | null
  provider: 'groq' | 'gemini' | 'fallback'
  latency_ms: number
}
