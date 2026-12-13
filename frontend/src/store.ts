import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type Role = 'technician' | 'supervisor' | 'manager'

export const ROLE_HOME: Record<Role, string> = {
  technician: '/assistant',
  supervisor: '/',
  manager: '/reports',
}

interface AppState {
  role: Role
  setRole: (r: Role) => void
  justChanged: number[] // machine ids that changed status on the last clock advance
  setJustChanged: (ids: number[]) => void
}

export const useApp = create<AppState>()(
  persist(
    (set) => ({
      role: 'supervisor',
      setRole: (role) => set({ role }),
      justChanged: [],
      setJustChanged: (justChanged) => set({ justChanged }),
    }),
    { name: 'ustad-app', partialize: (s) => ({ role: s.role }) },
  ),
)
