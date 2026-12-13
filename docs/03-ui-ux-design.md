# 03 · UI / UX Design

Design principle: **"Shop-floor first."** Big targets, color + icon + text for every status (never color alone), Urdu-friendly, one obvious action per screen.

## 1. Information architecture

```mermaid
flowchart TD
    Root[App shell: header with logo, role switcher, sim clock, language hint] --> D[Dashboard /]
    Root --> A[Assistant /assistant]
    Root --> W[Work Orders /work-orders]
    Root --> R[Reports /reports]
    Root --> L[Live Test /live-test]
    D --> M[Machine Detail /machines/:id]
    M --> A
    M --> W
    W --> WD[Work Order drawer]
    R --> R1[Model accuracy tab]
    R --> R2[Plant KPIs tab]
    Root --> AL[Alerts bell: feed panel]
```

| Role | Landing | Nav items shown |
|---|---|---|
| Technician | Assistant | Assistant, My Work Orders, Machines |
| Supervisor | Dashboard | Dashboard, Work Orders, Assistant, Live Test, Alerts |
| Manager | Reports | Reports, Dashboard, Work Orders |

## 2. Key user flows

### Flow A: Technician asks in Roman Urdu (L1/L2)
```mermaid
sequenceDiagram
    actor T as Technician
    participant UI as Assistant screen
    participant API as /api/chat
    T->>UI: Picks machine M-004 (optional), taps 🎤 or types<br/>"motor bohat garam ho rahi hai aur awaaz aa rahi hai"
    UI->>API: message, machine_id
    API-->>UI: answer (Roman Urdu), steps[], citations[page], history_refs[], suggested WO
    UI-->>T: Steps card + "Manual p.42" chips + "Pehle bhi hua: 2015-06-12 comp4 replaced"
    T->>UI: Taps "Create work order"
    UI-->>T: Toast "WO-0012 created, assigned to Imran"
```

### Flow B: Supervisor reacts to a red machine (L1/L3)
1. Email/WhatsApp ping: "🔴 M-017 risk 86%: vibration +42% in 24 h. WO-0013 created."
2. Taps link → Machine Detail → sees chart + "Why" panel.
3. Reassigns technician in WO drawer → status `in_progress`.

### Flow C: Judge live test (L1)
1. Live Test → drop CSV (or paste rows / fill form) → **Score**.
2. Table of results: machine, risk, status chip, top reasons, `low_history` flag.
3. "Open on dashboard" link; if any 🔴 → alert + WO happen automatically.

### Flow D: Demo replay
Header sim clock `2015-12-01 06:00` → buttons **+1h / +6h / +24h / ▶ Play** → dashboard animates; machines flip colors; alerts fire.

## 3. Screen-by-screen wireframes

### 3.1 App shell (all screens)
```text
┌──────────────────────────────────────────────────────────────────────────┐
│ 🛠 UstadAI   [Dashboard] [Assistant] [Work Orders] [Reports] [Live Test]   │
│        Sim: 2015-12-01 06:00 [+1h][+6h][+24h][▶]   🔔3   Role: [Supervisor▾]│
└──────────────────────────────────────────────────────────────────────────┘
```
Mobile (< 768 px): bottom tab bar with 4 icons; sim controls collapse into a ⏱ menu.

### 3.2 Dashboard (Supervisor)
```text
┌ KPI strip ───────────────────────────────────────────────────────────────┐
│ 🔴 Critical 4 │ 🟡 Watch 11 │ 🟢 Healthy 85 │ Open WOs 6 │ Est. downtime saved PKR 18 lakh │
└──────────────────────────────────────────────────────────────────────────┘
[Filter: All | 🔴 | 🟡 | 🟢]  [Line: All ▾]  [Search M-0..]   Sort: Risk ▾
┌────────┐┌────────┐┌────────┐┌────────┐┌────────┐┌────────┐
│🔴 M-017 ││🔴 M-004 ││🟡 M-032 ││🟡 M-088 ││🟢 M-001 ││🟢 M-002 │
│ 86%    ││ 78%    ││ 52%    ││ 41%    ││ 4%     ││ 7%     │
│Bearings││Winding ││Seal    ││Coupling││—       ││—       │
│Vib +42%││Volt+18%││        ││        ││        ││        │
└────────┘└────────┘└────────┘└────────┘└────────┘└────────┘   (10 × 10 grid)
```
Card click → Machine Detail. Red cards pulse once on transition.

### 3.3 Machine Detail
```text
← Back   M-017 · model3 · age 14 y · Line: Dyeing        [Ask Ustad] [Create WO]
┌ Status ────────────┐ ┌ Why is it at risk? ──────────────────────────────────┐
│ 🔴 CRITICAL  86%    │ │ 1. Vibration up 42% vs previous 24 h (48.1 → 68.3)  │
│ Likely: Bearings    │ │ 2. 3× error E4 in last 24 h                        │
│ (comp4) in 24 h     │ │ 3. Bearings last replaced 141 days ago             │
└────────────────────┘ └────────────────────────────────────────────────────┘
┌ Sensors, last 48 h  [Volt][Rotate][Pressure][Vibration] ────────────────┐
│  line chart, shaded band = machine's normal range                       │
└─────────────────────────────────────────────────────────────────────────┘
┌ Risk trend 7 d ────────┐ ┌ History ──────────────────────────────────────┐
│ sparkline + thresholds │ │ 2015-09-12 Failure comp4 · 2015-09-12 Replaced │
└────────────────────────┘ │ comp4 · 2015-11-30 E4 …                        │
                           └────────────────────────────────────────────────┘
```

### 3.4 Assistant (Technician, mobile-first)
```text
┌ Machine: [M-017 ▾] (optional)                    Lang: auto (EN / اردو / Roman) ┐
│                                                                              │
│  🧑 motor bohat garam ho rahi hai aur awaaz aa rahi hai                        │
│  🤖 Ustad:                                                                    │
│   ⚠️ Pehle machine band karein aur lockout/tagout lagayein.                     │
│   1. Bearing ka temperature check karein…                                     │
│   2. Grease ki miqdaar manual ke mutabiq…                                     │
│   📘 Motor manual p.42   📘 p.43                                               │
│   🕘 Pehle bhi hua: M-017, 2015-09-12, comp4 (bearings) replace hua            │
│   [Create work order]  [👍] [👎]                                               │
│                                                                              │
├──────────────────────────────────────────────────────────────────────────────┤
│ [ Type your problem… / apna masla likhein…          ] [🎤 hold] [Send ➤]     │
└──────────────────────────────────────────────────────────────────────────────┘
Quick chips: "Motor garam hai" · "Pump se pani leak" · "Vibration zyada hai" · "E4 error"
```
- Urdu-script bubbles: `dir="rtl"`, Nastaliq font, larger line-height.
- 🎤: press-and-hold on mobile, click-toggle on desktop; shows waveform + "Sun raha hoon…".
- Citation chip opens a modal with the page text snippet (and page image if time permits).

### 3.5 Work Orders
Kanban (desktop) / list (mobile): **Open · In progress · Done**.
Card: `WO-0013 · P1 · M-017 · Bearings · Imran · 06:00`. Drawer: problem, steps (checklist), citations, assignee select, status buttons, source (`auto-alert` / `chat`).

### 3.6 Reports (Manager)
- Tab **Model accuracy:** precision, recall, F1, PR-AUC tiles; confusion matrix; per-component table; test-period note ("trained Jan–Aug, tested Nov–Dec 2015").
- Tab **Plant KPIs:** failures predicted vs missed, avg lead time (h), estimated downtime hours avoided × PKR/hour `[Assumption: PKR 5 lakh/h, editable]`, open vs closed WOs.

### 3.7 Live Test (Judges)
Three tabs: **Upload CSV** (drag-drop, sample file download) · **Paste rows** · **Single row form** (machineID, datetime, volt, rotate, pressure, vibration). Result table + "schema help" box showing expected columns.

### 3.8 Alerts panel
Bell dropdown: newest first; channel icons (email ✓ / WhatsApp ✓ / log only); link to machine + WO.

## 4. Component hierarchy

```mermaid
flowchart TD
    App --> AppShell
    AppShell --> Header --> RoleSwitcher & SimClockControls & AlertsBell
    AppShell --> Outlet
    Outlet --> DashboardPage --> KpiStrip & MachineFilters & MachineGrid --> MachineCard --> StatusBadge
    Outlet --> MachinePage --> StatusPanel & WhyPanel & SensorChart & RiskSparkline & HistoryTimeline
    Outlet --> AssistantPage --> MachinePicker & ChatThread --> ChatMessage --> StepsList & CitationChip & HistoryRef
    AssistantPage --> ChatComposer --> VoiceButton
    Outlet --> WorkOrdersPage --> WorkOrderBoard --> WorkOrderCard & WorkOrderDrawer
    Outlet --> ReportsPage --> MetricTiles & ConfusionMatrix & KpiCharts
    Outlet --> LiveTestPage --> CsvDropzone & RowsPaste & RowForm & ScoreResultsTable
```

## 5. Design tokens

| Token | Value | Use |
|---|---|---|
| `--brand` | `#0F766E` (teal-700) | Primary buttons, links |
| `--brand-fg` | `#FFFFFF` | Text on brand |
| `--bg` | `#F8FAFC` (slate-50) | Page |
| `--surface` | `#FFFFFF` | Cards |
| `--text` | `#0F172A` (slate-900) | Body |
| `--muted` | `#64748B` (slate-500) | Secondary text |
| `--ok` | `#16A34A` + bg `#DCFCE7` | 🟢 Healthy |
| `--warn` | `#CA8A04` + bg `#FEF9C3` | 🟡 Watch |
| `--crit` | `#DC2626` + bg `#FEE2E2` | 🔴 Critical |
| `--radius` | `12px` cards, `8px` inputs | |
| `--shadow` | `0 1px 3px rgb(0 0 0 / .08)` | Cards |
| Spacing | 4-px scale (Tailwind default) | |

**Typography**
- Latin: **Inter** (400/500/600/700). Sizes: 12 / 14 / 16 (body) / 20 / 24 / 32.
- Urdu: **Noto Nastaliq Urdu** (Google Fonts), `font-size: 1.125em`, `line-height: 2`.
- Numbers in KPIs: `tabular-nums`.

Dark mode: out of scope `[Assumption]`.

## 6. Copy & tone
- Plain, imperative steps: "Machine band karein", "Turn off and lock the isolator".
- Safety first line on any electrical/rotating task.
- Status labels: **Healthy / Watch / Critical** (EN) · **Theek / Nazar rakhein / Khatra** (Roman Urdu) · **ٹھیک / نظر رکھیں / خطرہ** (Urdu).

## 7. Responsive & accessibility checklist
- [ ] Works at 360 px, 768 px, 1280 px; grid 2 / 5 / 10 columns.
- [ ] Tap targets ≥ 44 × 44 px; mic button 56 px.
- [ ] Status never color-only: emoji/icon + text label.
- [ ] Contrast ≥ 4.5:1 for text (check `--warn` text on yellow bg; use `#854D0E` for text).
- [ ] `dir="auto"` on chat bubbles and inputs; Urdu font applied when Arabic script detected.
- [ ] Keyboard: all actions reachable; focus rings visible; `Enter` sends, `Shift+Enter` newline.
- [ ] `aria-live="polite"` for new chat replies and toasts; mic button has `aria-pressed`.
- [ ] Loading skeletons for grid/charts; never a blank screen.
- [ ] Charts have a text summary ("Vibration rising, now 68.3") for screen readers.
