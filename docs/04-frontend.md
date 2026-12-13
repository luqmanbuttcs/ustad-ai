# 04 · Frontend

Stack: **React 18 + Vite + TypeScript (strict) + Tailwind + shadcn/ui + TanStack Query + Zustand + React Router + Recharts + react-hook-form/zod + sonner (toasts)**.
Built to `frontend/dist`, served by FastAPI at `/` in production (same origin, no CORS).

## 1. Architecture

```mermaid
flowchart LR
    subgraph Browser
      Pages[features/* pages] --> Hooks[hooks: useMachines, useChat, ...]
      Hooks --> RQ[TanStack Query cache]
      RQ --> Client[api/client.ts axios]
      Pages --> Store[Zustand: role, simNow, chat sessions]
      Pages --> UI[components/ui shadcn]
      Voice[VoiceButton: MediaRecorder] --> Client
    end
    Client -->|/api/*| FastAPI[(FastAPI backend)]
```

Rules:
- Server data **only** via TanStack Query hooks. Never copy server data into Zustand.
- Zustand holds: `role`, `simNow` (mirrored from server after each advance), `selectedMachineId`, chat `sessionId`.
- Each feature folder owns its page, sub-components and hooks.

## 2. Routing (`src/routes.tsx`)

| Path | Page | Roles | Data |
|---|---|---|---|
| `/` | `DashboardPage` | Supervisor, Manager | `GET /api/machines` |
| `/machines/:id` | `MachinePage` | all | `GET /api/machines/:id`, `/telemetry?hours=48` |
| `/assistant` | `AssistantPage` | all (Technician landing) | `POST /api/chat`, `POST /api/voice/transcribe` |
| `/work-orders` | `WorkOrdersPage` | all (Technician sees own) | `GET/PATCH /api/work-orders` |
| `/reports` | `ReportsPage` | Manager, Supervisor | `GET /api/reports/model`, `/kpis` |
| `/live-test` | `LiveTestPage` | Supervisor | `POST /api/telemetry`, `/upload` |
| `*` | `NotFound` | — | — |

Role switch redirects to the role's landing page (doc 03 §1). Role is persisted in `localStorage`.

## 3. Folder detail

```text
src/
├── api/
│   ├── client.ts          # axios instance, baseURL "/api", 30 s timeout, error normalizer
│   ├── machines.ts        # listMachines, getMachine, getTelemetry
│   ├── telemetry.ts       # postRows, uploadCsv
│   ├── simulator.ts       # getState, advance
│   ├── chat.ts            # sendMessage
│   ├── voice.ts           # transcribe(blob)
│   ├── workOrders.ts      # list, create, update
│   ├── alerts.ts          # list, test
│   └── reports.ts         # model, kpis
├── types/api.ts           # mirrors backend pydantic schemas (doc 06 §4)
├── hooks/                 # useMachines, useMachine, useAdvanceClock, useChat, useWorkOrders, useReports, useAlerts
├── store/app.ts           # zustand
├── lib/                   # cn(), formatRisk(), statusMeta(), isUrduScript(), formatPKR()
├── components/
│   ├── ui/                # shadcn generated
│   ├── StatusBadge.tsx    # 🟢/🟡/🔴 + label, size sm|lg
│   ├── RiskBar.tsx
│   ├── EmptyState.tsx · ErrorState.tsx · PageSkeleton.tsx
│   └── layout/AppShell.tsx, Header.tsx, RoleSwitcher.tsx, SimClockControls.tsx, AlertsBell.tsx, MobileTabBar.tsx
└── features/
    ├── dashboard/   DashboardPage, KpiStrip, MachineFilters, MachineGrid, MachineCard
    ├── machine/     MachinePage, StatusPanel, WhyPanel, SensorChart, RiskSparkline, HistoryTimeline
    ├── assistant/   AssistantPage, MachinePicker, ChatThread, ChatMessage, StepsList, CitationChip, CitationModal, HistoryRef, ChatComposer, VoiceButton, QuickChips
    ├── work-orders/ WorkOrdersPage, WorkOrderBoard, WorkOrderCard, WorkOrderDrawer, CreateWorkOrderDialog
    ├── reports/     ReportsPage, MetricTiles, ConfusionMatrix, ComponentTable, KpiCharts
    └── live-test/   LiveTestPage, CsvDropzone, RowsPaste, RowForm, ScoreResultsTable
```

## 4. State management

```ts
// store/app.ts
type Role = 'technician' | 'supervisor' | 'manager';
interface AppState {
  role: Role; setRole(r: Role): void;
  simNow: string | null; setSimNow(t: string): void;
  selectedMachineId: number | null; selectMachine(id: number | null): void;
  chatSessionId: string;            // uuid, reset button in Assistant
}
```

TanStack Query keys and refresh:

| Key | Stale time | Refetch |
|---|---|---|
| `['machines']` | 10 s | after `advance`, after telemetry upload, interval 30 s |
| `['machine', id]` | 10 s | same invalidations |
| `['telemetry', id, hours]` | 30 s | on invalidation |
| `['workOrders', filters]` | 5 s | after create/update, after advance |
| `['alerts']` | 5 s | interval 15 s |
| `['reports','model']` | ∞ | static per deploy |
| `['sim']` | 0 | after advance |

`useAdvanceClock` mutation → on success: `setSimNow`, invalidate `machines`, `machine`, `workOrders`, `alerts`; show toast "3 machines changed status".

## 5. API integration layer

```ts
// api/client.ts (contract)
export const api = axios.create({ baseURL: '/api', timeout: 30_000 });
// response interceptor → throws ApiError { status, code, message, details }
// backend error shape: { "error": { "code": "VALIDATION_ERROR", "message": "...", "details": {...} } }
```

Chat contract used by the UI (full schema in doc 06 §4):
```ts
interface ChatRequest { message: string; machine_id?: number; session_id: string; input_mode: 'text' | 'voice'; }
interface Citation { manual: string; page: number; snippet: string; score: number; }
interface HistoryRef { date: string; machine_id: number; kind: 'maintenance'|'error'|'failure'; detail: string; }
interface ChatResponse {
  answer: string; language: 'en'|'ur'|'roman_ur';
  steps: string[]; safety_warning?: string;
  citations: Citation[]; history_refs: HistoryRef[];
  suggested_work_order?: { machine_id: number; component?: string; priority: 'P1'|'P2'|'P3'; problem: string };
  work_order_id?: number; provider: 'groq'|'gemini'|'fallback'; latency_ms: number;
}
```

Voice:
```ts
// VoiceButton: navigator.mediaDevices.getUserMedia({audio:true}) → MediaRecorder('audio/webm')
// stop → Blob → POST /api/voice/transcribe (multipart 'file') → {text, language}
// → put text in composer and auto-send with input_mode:'voice'
// fallback if mic/transcribe fails: window.SpeechRecognition with lang 'ur-PK' (Chrome), else toast "Voice not available, please type"
// max 30 s recording; show elapsed seconds
```

## 6. Forms & validation (zod)

| Form | Fields & rules |
|---|---|
| Telemetry row | `machineID` int 1–999; `datetime` ISO; `volt` 0–400; `rotate` 0–1000; `pressure` 0–300; `vibration` 0–150 `[Assumption: ranges ≈ dataset min/max with margin]` |
| CSV upload | `.csv`, ≤ 5 MB, required headers `datetime,machineID,volt,rotate,pressure,vibration` (case-insensitive; also accept `machine_id`) → client preview of first 5 rows before submit |
| Chat | message 1–1000 chars, trimmed |
| Work order create | machine required; priority P1–P3; problem 5–500 chars; assignee optional (auto if empty) |
| Work order update | status enum; assignee id |

Show field errors inline under inputs; disable submit while pending.

## 7. Loading, empty & error states

| Situation | UI |
|---|---|
| First load | `PageSkeleton` (grid of grey cards / chart placeholder) |
| Chat waiting | typing bubble "Ustad soch raha hai…", disable send, show elapsed s after 5 s |
| LLM fallback used | small grey tag "answered by backup model" (provider != groq) |
| Retrieval-only fallback | yellow banner: "AI is busy. Showing manual pages directly." |
| Empty WOs | `EmptyState` "No open work orders 🎉" |
| Network/API error | `ErrorState` with retry button; toast with `message` |
| 413 / 422 upload | inline list of row errors (row number + field) |
| Mic permission denied | toast + composer hint "Allow microphone or type" |
| Backend asleep (HF cold start) | global banner after 8 s: "Waking up server…" with retry |

## 8. Implementation checklist

**L1**
- [ ] Vite + Tailwind + shadcn init, `AppShell`, routes, role switcher
- [ ] `api/client.ts` + types
- [ ] Dashboard grid + filters + KPI strip
- [ ] Machine detail: status, sensor chart, risk sparkline
- [ ] Assistant text chat with citations (English)
- [ ] Live Test: CSV + form + results
- [ ] Sim clock controls
**L2**
- [ ] Urdu RTL rendering + Nastaliq font + quick chips
- [ ] VoiceButton + transcribe + Web Speech fallback
- [ ] HistoryRef rendering, WhyPanel
**L3**
- [ ] Work orders board + drawer + create from chat
- [ ] Alerts bell feed
- [ ] Reports: metric tiles, confusion matrix, KPIs
- [ ] Mobile tab bar polish, a11y pass (doc 03 §7)
