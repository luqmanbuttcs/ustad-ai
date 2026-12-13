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
