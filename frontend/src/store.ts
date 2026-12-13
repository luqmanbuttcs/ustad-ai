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

export type TourStep = 'clock' | 'ask' | 'close'
export interface Tour { active: boolean; done: TourStep[]; minimized: boolean }

interface AppState {
  seenIntro: boolean
  setSeenIntro: (v: boolean) => void
  tour: Tour
  startTour: () => void
  endTour: () => void
  markTour: (s: TourStep) => void
  setTourMinimized: (v: boolean) => void
  theme: Theme
  setTheme: (t: Theme) => void
  role: Role
  setRole: (r: Role) => void
  justChanged: number[] // machine ids that changed status on the last clock advance
  setJustChanged: (ids: number[]) => void
  incident: Incident | null // the last clock advance that turned machines critical
  setIncident: (i: Incident | null) => void
}

// The intro shows once per browser tab session, so every new visitor (and every judge opening the link) starts on it.
const INTRO_KEY = 'ustad-intro-seen'
const introSeen = () => {
  try { return sessionStorage.getItem(INTRO_KEY) === '1' } catch { return false }
}
const rememberIntro = (seen: boolean) => {
  try { if (seen) sessionStorage.setItem(INTRO_KEY, '1'); else sessionStorage.removeItem(INTRO_KEY) } catch { /* private mode */ }
}

export const useApp = create<AppState>()(
  persist(
    (set) => ({
      seenIntro: introSeen(),
      setSeenIntro: (seenIntro) => {
        rememberIntro(seenIntro)
        set({ seenIntro })
      },
      tour: { active: false, done: [], minimized: false },
      startTour: () => {
        rememberIntro(true)
        set({ seenIntro: true, tour: { active: true, done: [], minimized: false } })
      },
      endTour: () => set((st) => ({ tour: { ...st.tour, active: false } })),
      markTour: (step) => set((st) => (st.tour.active && !st.tour.done.includes(step) ? { tour: { ...st.tour, done: [...st.tour.done, step], minimized: false } } : {})),
      setTourMinimized: (minimized) => set((st) => ({ tour: { ...st.tour, minimized } })),
      theme: typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
      setTheme: (theme) => set({ theme }),
      role: 'supervisor',
      setRole: (role) => set({ role }),
      justChanged: [],
      setJustChanged: (justChanged) => set({ justChanged }),
      incident: null,
      setIncident: (incident) => set({ incident }),
    }),
    { name: 'ustad-app', partialize: (s) => ({ role: s.role, theme: s.theme, tour: s.tour }),
      // Older builds saved seenIntro in localStorage; ignore it so the intro follows the per-session rule.
      merge: (saved, current) => ({ ...current, ...(saved as Partial<AppState>), seenIntro: current.seenIntro }),
    },
  ),
)
