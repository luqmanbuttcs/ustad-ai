import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type Role = 'technician' | 'supervisor' | 'manager'

export const ROLE_HOME: Record<Role, string> = {
  technician: '/assistant',
  supervisor: '/',
  manager: '/reports',
}

export interface Incident { at: string; machines: { id: number; wo: string | null; assignee: string | null }[]; alerted: string[] }

export type Theme = 'light' | 'dark'

interface AppState {
  theme: Theme
  setTheme: (t: Theme) => void
  role: Role
  setRole: (r: Role) => void
  justChanged: number[] // machine ids that changed status on the last clock advance
  setJustChanged: (ids: number[]) => void
  incident: Incident | null // the last clock advance that turned machines critical
  setIncident: (i: Incident | null) => void
}

export const useApp = create<AppState>()(
  persist(
    (set) => ({
      theme: typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
      setTheme: (theme) => set({ theme }),
      role: 'supervisor',
      setRole: (role) => set({ role }),
      justChanged: [],
      setJustChanged: (justChanged) => set({ justChanged }),
      incident: null,
      setIncident: (incident) => set({ incident }),
    }),
    { name: 'ustad-app', partialize: (s) => ({ role: s.role, theme: s.theme }) },
  ),
)
