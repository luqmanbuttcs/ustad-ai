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
  work_orders_created: CreatedWorkOrder[]
  alerts_sent: AlertSent[]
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
  work_orders_created: CreatedWorkOrder[]
  alerts_sent: AlertSent[]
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
  thresholds?: { yellow: number; red: number }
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
  spoken?: string | null
  citations: Citation[]
  found: boolean
  history_refs: ChatHistoryRef[]
  fleet: { component: string; component_name: string; failures: number; machines: number } | null
  health: { machine: string; status: Status | 'unknown'; risk?: number; component_name?: string | null; reasons?: string[] } | null
  team_fixes: TeamFix[]
  suggested_work_order: { machine_id: number; component: string | null; priority: 'P1' | 'P2' | 'P3'; problem: string } | null
  provider: 'groq' | 'gemini' | 'fallback'
  latency_ms: number
}

export interface CreatedWorkOrder { code: string; machine_id: number; component: string | null; assignee: string | null }
export interface AlertSent { channel: 'email' | 'whatsapp' | 'log'; delivered: boolean; machines: number[]; error: string | null }

export type WoStatus = 'open' | 'in_progress' | 'done'
export interface WorkOrder {
  id: number
  code: string
  machine_id: number
  display_name: string
  component: string | null
  component_name: string | null
  problem: string
  priority: 'P1' | 'P2' | 'P3'
  status: WoStatus
  steps: string[]
  citations: { manual: string; page: number; snippet: string }[]
  assignee_id: number | null
  assignee_name: string | null
  source: 'auto_alert' | 'chat' | 'manual' | 'history'
  created_at: string
  updated_at: string
  closed_at: string | null
  root_cause: string | null
  fix_notes: string | null
  parts_used: string | null
}
export interface TeamFix {
  code: string
  machine_id: number
  display_name: string
  component: string | null
  component_name: string | null
  technician: string | null
  date: string
  problem: string
  root_cause: string | null
  fix_notes: string
  parts_used: string | null
}
export interface Technician { id: number; name: string; skill: string; shift: string; open_work_orders: number }
export interface AlertItem {
  id: number
  machine_id: number
  work_order_id: number | null
  channel: 'email' | 'whatsapp' | 'log'
  delivered: boolean
  error: string | null
  message: string
  created_at: string
}
export interface AlertsResponse { channels: Record<'email' | 'whatsapp' | 'log', boolean>; items: AlertItem[] }
export interface WoKpis {
  open: number
  in_progress: number
  done: number
  p1_open: number
  auto_created: number
  mean_hours_to_close: number | null
  downtime_hours_avoided_est: number
  pkr_saved_est: number
}

export interface PhotoVision {
  what_i_see: string
  equipment: string | null
  nameplate: Record<string, string | number> | null
  issues: string[] | null
  component_guess: string | null
  confidence: 'high' | 'medium' | 'low' | null
  provider: string
}
export interface PhotoDiagnosis { vision: PhotoVision; answer: ChatResponse }
