import { api } from './client'
import type {
  AdvanceResult, Health, MachineDetail, MachineSummary, ModelReport, RiskPoint, SimState,
  TelemetryPoint, TelemetryResult, TelemetryRowIn,
} from './types'

export const getHealth = async () => (await api.get<Health>('/health')).data
export const listMachines = async () => (await api.get<MachineSummary[]>('/machines')).data
export const getMachine = async (id: number) => (await api.get<MachineDetail>(`/machines/${id}`)).data
export const getTelemetry = async (id: number, hours = 48) =>
  (await api.get<TelemetryPoint[]>(`/machines/${id}/telemetry`, { params: { hours } })).data
export const getRiskHistory = async (id: number, days = 7) =>
  (await api.get<RiskPoint[]>(`/machines/${id}/risk-history`, { params: { days } })).data
export const getSim = async () => (await api.get<SimState>('/simulator')).data
export const advanceSim = async (hours: number) => (await api.post<AdvanceResult>('/simulator/advance', { hours })).data
export const postRows = async (rows: TelemetryRowIn[]) => (await api.post<TelemetryResult>('/telemetry', { rows })).data
export const uploadCsv = async (file: File) => {
  const form = new FormData()
  form.append('file', file)
  return (await api.post<TelemetryResult>('/telemetry/upload', form)).data
}
export const getModelReport = async () => (await api.get<ModelReport>('/reports/model')).data
export const sendChat = async (body: { message: string; machine_id?: number | null; session_id: string; input_mode?: 'text' | 'voice' }) =>
  (await api.post<import('./types').ChatResponse>('/chat', body, { timeout: 60_000 })).data

export const listWorkOrders = async (params: { status?: string; machine_id?: number } = {}) =>
  (await api.get<import('./types').WorkOrder[]>('/work-orders', { params })).data
export const createWorkOrder = async (body: { machine_id: number; component?: string | null; problem: string; priority: 'P1' | 'P2' | 'P3'; source: 'chat' | 'manual'; steps?: string[] }) =>
  (await api.post<import('./types').WorkOrder>('/work-orders', body)).data
export const updateWorkOrder = async (
  id: number,
  body: { status?: string; assignee_id?: number; root_cause?: string; fix_notes?: string; parts_used?: string },
) =>
  (await api.patch<import('./types').WorkOrder>(`/work-orders/${id}`, body)).data
export const listTechnicians = async () => (await api.get<import('./types').Technician[]>('/technicians')).data
export const listAlerts = async () => (await api.get<import('./types').AlertsResponse>('/alerts')).data
export const getWoKpis = async () => (await api.get<import('./types').WoKpis>('/work-orders/kpis')).data
export const transcribe = async (audio: Blob, language: 'auto' | 'ur' | 'en' = 'auto') => {
  const form = new FormData()
  const ext = audio.type.includes('mp4') ? 'mp4' : audio.type.includes('ogg') ? 'ogg' : 'webm'
  form.append('file', audio, `voice.${ext}`)
  form.append('language', language)
  return (await api.post<{ text: string; language: string }>('/voice/transcribe', form, { timeout: 45_000 })).data
}
export const listKnowledge = async (q = '') =>
  (await api.get<import('./types').TeamFix[]>('/knowledge', { params: q ? { q } : {} })).data
export const speakText = async (text: string, language: string) =>
  (await api.post<Blob>('/voice/speak', { text, language }, { responseType: 'blob', timeout: 30_000 })).data
export const diagnosePhoto = async (photo: Blob, note: string, machineId: number | null, sessionId: string) => {
  const form = new FormData()
  form.append('file', photo, 'photo.jpg')
  form.append('note', note)
  if (machineId != null) form.append('machine_id', String(machineId))
  form.append('session_id', sessionId)
  return (await api.post<import('./types').PhotoDiagnosis>('/vision/diagnose', form, { timeout: 90_000 })).data
}
