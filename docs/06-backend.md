# 06 · Backend

Python 3.12 · FastAPI · SQLAlchemy 2 + SQLite · XGBoost · IsolationForest · SHAP · ChromaDB + BM25 · OpenAI SDK (Groq/Gemini).

## 1. System architecture

```mermaid
flowchart TB
    subgraph Client
      FE[React app]
      TGU[Supervisor: email / WhatsApp]
    end
    subgraph Container[Docker container on HF Spaces :7860]
      API[FastAPI routers]
      subgraph Services
        SC[scoring.py<br/>rescore + transitions]
        WO[work_orders.py<br/>create + assign]
        AL[alerts.py<br/>Email (Resend) / WhatsApp (CallMeBot) / log]
        CLK[sim_clock.py]
        VO[voice.py]
      end
      subgraph ML
        FEAT[features.py]
        XGB[XGBoost multiclass]
        IF[IsolationForest]
        SH[SHAP explain]
      end
      subgraph Assistant
        LANG[language.py]
        PLAN[Step 1 planner LLM:<br/>translate + extract]
        TOOLS[tools: search_manual · search_history ·<br/>get_machine_health · create_work_order · send_alert]
        COMP[Step 2 composer LLM:<br/>answer in user language]
        LLM[llm.py Groq → Gemini → fallback]
      end
      DB[(SQLite ustad.db)]
      VS[(Chroma + BM25 artifacts)]
      ART[(model.json, iforest.joblib, metrics.json)]
      STATIC[frontend/dist]
    end
    FE -->|/api| API
    API --> SC --> FEAT --> XGB & IF
    SC --> SH
    SC -->|🔴 transition| WO --> AL --> TGX[Resend / CallMeBot] --> TGU
    API --> CLK
    API --> VO --> GW[Groq Whisper]
    API --> LANG --> PLAN --> TOOLS --> COMP
    PLAN & COMP --> LLM --> GQ[Groq] & GM[Gemini]
    TOOLS --> VS & DB
    SC --> DB
    XGB & IF --> ART
    API --> STATIC
```

**Why a 2-step pipeline instead of a free-form agent loop:** a planner call + deterministic tool execution + a composer call = exactly 2 LLM calls per question. That's predictable latency, fewer rate-limit hits, and it never "forgets" to cite a page. The tools are the same ones the PDF names, so the architecture story is unchanged.

## 2. Startup sequence (`app/main.py` lifespan)

- [ ] Load settings → create SQLite tables.
- [ ] If DB empty: `seed.py` loads `artifacts/demo_slice.parquet` (telemetry), full `errors / maint / failures / machines` (small), seeds 6 technicians, sets `sim_now = SIM_START`.
- [ ] Load `model.json`, `iforest.joblib`, `metrics.json`, Chroma collection, BM25 pickle into an `AppState` singleton.
- [ ] Run initial `score_all(sim_now)` **without alerts** (baseline statuses).
- [ ] Mount `frontend/dist` at `/` with SPA fallback to `index.html`.

## 3. Database schema

```mermaid
erDiagram
    machines ||--o{ telemetry : has
    machines ||--o{ errors : has
    machines ||--o{ maintenance : has
    machines ||--o{ failures : has
    machines ||--o{ predictions : scored
    machines ||--o{ work_orders : for
    technicians ||--o{ work_orders : assigned
    predictions ||--o| work_orders : triggers
    work_orders ||--o{ alerts : notifies
    machines ||--o{ alerts : about

    machines {
        int id PK
        string model
        int age
        string line
        string display_name
    }
    telemetry {
        int id PK
        int machine_id FK
        datetime ts
        float volt
        float rotate
        float pressure
        float vibration
        string source
    }
    errors {
        int id PK
        int machine_id FK
        datetime ts
        string error_code
    }
    maintenance {
        int id PK
        int machine_id FK
        datetime ts
        string component
    }
    failures {
        int id PK
        int machine_id FK
        datetime ts
        string component
    }
    predictions {
        int id PK
        int machine_id FK
        datetime ts
        float risk
        string status
        string likely_component
        json probs
        json reasons
        float anomaly_score
        bool low_history
        datetime created_at
    }
    technicians {
        int id PK
        string name
        string skill
        string shift
        string phone
        bool active
    }
    work_orders {
        int id PK
        string code
        int machine_id FK
        string component
        string problem
        string priority
        string status
        json steps
        json citations
        int assignee_id FK
        string source
        int prediction_id FK
        datetime created_at
        datetime updated_at
        datetime closed_at
    }
    alerts {
        int id PK
        int machine_id FK
        int work_order_id FK
        string channel
        string message
        bool delivered
        string error
        datetime created_at
    }
    chat_logs {
        int id PK
        string session_id
        string role
        text message
        string language
        string provider
        int latency_ms
        datetime created_at
    }
    sim_state {
        int id PK
        datetime sim_now
    }
```

| Table | Notes / enums | Indexes |
|---|---|---|
| `machines` | `model ∈ model1..4`, `line ∈ Spinning, Weaving, Dyeing, Utilities` `[Assumption: id % 4]`, `display_name = M-017` | PK |
| `telemetry` | `source ∈ dataset, judge, form` | **UNIQUE(machine_id, ts)** (upsert on judge rows) |
| `errors` | `error_code ∈ error1..5` (shown E1..E5) | (machine_id, ts) |
| `maintenance` | `component ∈ comp1..4` | (machine_id, component, ts) |
| `failures` | `component ∈ comp1..4` | (machine_id, ts) |
| `predictions` | `status ∈ green, yellow, red`; `reasons` = list of `{feature, text, shap, pct_change}` | (machine_id, ts DESC) |
| `technicians` | `skill ∈ electrical, mechanical, pump` | — |
| `work_orders` | `code = WO-0001`; `priority ∈ P1,P2,P3`; `status ∈ open, in_progress, done`; `source ∈ auto_alert, chat, manual` | (status), (machine_id, component, status) for dedupe |
| `alerts` | `channel ∈ email, whatsapp, log` | (machine_id, created_at) |

Seeded technicians `[Assumption]`: Imran (electrical, day), Bilal (mechanical, day), Asif (pump, day), Naveed (electrical, night), Usman (mechanical, night), Kashif (pump, night).

## 4. API endpoints

All under `/api`. JSON. Errors: `{"error":{"code","message","details"}}` with proper HTTP status. Times are ISO-8601 (sim time, naive, plant-local).

| Method | Route | Purpose | Level |
|---|---|---|---|
| GET | `/health` | `{status, sim_now, model_loaded, rag_loaded, llm_primary_ok}` | L1 |
| GET | `/machines?status=&line=&q=` | list with latest prediction | L1 |
| GET | `/machines/{id}` | detail + prediction + reasons + recent history | L1/L2 |
| GET | `/machines/{id}/telemetry?hours=48` | series | L1 |
| GET | `/machines/{id}/risk-history?days=7` | predictions series | L1 |
| POST | `/telemetry` | JSON rows → upsert → rescore affected machines | L1 |
| POST | `/telemetry/upload` | multipart CSV → same | L1 |
| GET | `/simulator` | `{sim_now, start, end}` | L1 |
| POST | `/simulator/advance` | `{hours: 1..72}` → rescore all, fire transitions | L1/L3 |
| POST | `/simulator/reset` | header `X-Admin-Token` → reseed DB | ops |
| POST | `/chat` | assistant | L1/L2 |
| POST | `/voice/transcribe` | multipart audio → text | L2 |
| GET | `/history?machine_id=&component=&error_code=&kind=&limit=` | history search (also a tool) | L2 |
| GET | `/work-orders?status=&assignee_id=&machine_id=` | list | L3 |
| POST | `/work-orders` | create (manual / from chat) | L3 |
| PATCH | `/work-orders/{id}` | status / assignee | L3 |
| GET | `/technicians` | list + open WO counts | L3 |
| GET | `/alerts?limit=50` | feed | L3 |
| POST | `/alerts/test` | send test email/WhatsApp | L3 |
| GET | `/reports/model` | metrics.json | L3 |
| GET | `/reports/kpis` | plant KPIs | L3 |

### Key payloads

`GET /machines` → 
```json
[{"id":17,"display_name":"M-017","model":"model3","age":14,"line":"Dyeing",
  "status":"red","risk":0.86,"likely_component":"comp4","component_name":"Bearings",
  "top_reason":"Vibration +42% vs previous 24 h","open_work_order":"WO-0013","updated_at":"2015-12-02T06:00:00"}]
```

`POST /telemetry` request (Azure schema; `machine_id` alias accepted):
```json
{"rows":[{"datetime":"2015-12-02T07:00:00","machineID":17,"volt":182.4,"rotate":401.2,"pressure":118.9,"vibration":61.7}]}
```
response:
```json
{"accepted":1,"rejected":[],"fixed":[{"row":0,"field":"pressure","action":"imputed_median"}],
 "results":[{"machine_id":17,"scored_at":"2015-12-02T07:00:00","risk":0.88,"status":"red",
   "previous_status":"red","likely_component":"comp4","low_history":false,
   "reasons":[{"text":"Vibration +45% vs previous 24 h","feature":"vibration_delta_24h_pct","shap":0.92}]}],
 "transitions":[],"work_orders_created":[],"alerts_sent":[]}
```

`POST /chat` request: `{"message":"motor bohat garam ho rahi hai aur awaaz aa rahi hai","machine_id":17,"session_id":"uuid","input_mode":"text"}`
response:
```json
{"answer":"…Roman Urdu…","language":"roman_ur",
 "safety_warning":"Kaam shuru karne se pehle machine band karke lockout/tagout lagayein.",
 "steps":["…","…"],
 "citations":[{"manual":"Motor IOM manual","page":42,"snippet":"…","score":0.81}],
 "history_refs":[{"date":"2015-09-12","machine_id":17,"kind":"maintenance","detail":"comp4 (Bearings) replaced"}],
 "health":{"status":"red","risk":0.86,"likely_component":"comp4"},
 "suggested_work_order":{"machine_id":17,"component":"comp4","priority":"P1","problem":"Overheating and noise, suspected bearings"},
 "provider":"groq","latency_ms":2810}
```

`POST /voice/transcribe` → `{"text":"موٹر بہت گرم ہو رہی ہے","language":"ur","duration_s":4.2}`

`POST /work-orders` → `{"machine_id":17,"component":"comp4","priority":"P1","problem":"…","assignee_id":null,"source":"chat","steps":[…],"citations":[…]}` → returns full WO (auto-assigned if `assignee_id` null).

`GET /reports/model` →
```json
{"horizon_hours":24,"train_period":"2015-01-01..2015-08-31","val_period":"2015-09-01..2015-10-31","test_period":"2015-11-01..2015-12-31",
 "binary":{"precision":0.0,"recall":0.0,"f1":0.0,"pr_auc":0.0,"confusion":[[0,0],[0,0]]},
 "per_component":{"comp1":{"precision":0.0,"recall":0.0,"f1":0.0,"support":0}},
 "thresholds":{"yellow":0.30,"red":0.70},"baseline":{"name":"vibration z-score rule","f1":0.0}}
```
(values filled by `train.py`)

## 5. ML pipeline

### 5.1 Labels (`ml/labels.py`)
- Unit = (machine, hour `t`).
- `y = comp_k` if a failure of `comp_k` occurs in `(t, t+24h]`; else `none`. If two components fail in the window, take the earliest (ties: higher-count component).
- Binary view for metrics: `fail = y != none`. `risk = 1 − P(none)`.

### 5.2 Features (`ml/features.py`), identical for train and serve
| Group | Features |
|---|---|
| Sensors (×4: volt, rotate, pressure, vibration) | `mean_3h, std_3h, mean_24h, std_24h, delta_24h_pct` (mean of last 24 h vs previous 24 h) |
| Errors (×5) | `error{k}_count_24h`, `errors_total_24h` |
| Maintenance (×4) | `hours_since_comp{k}_replaced` (strictly before `t`; cap 8760; dataset includes 2014 records) |
| Machine | `age`, one-hot `model1..4` |
| Meta (not a feature) | `history_hours` → `low_history = history_hours < 24` |

### 5.3 Split & training (`ml/train.py`)
- [ ] **Time-based** split: train Jan–Aug, validation Sep–Oct, test Nov–Dec 2015 (never random split; avoids leakage).
- [ ] Sample every 3rd hour for training to speed up (keep all positives).
- [ ] `XGBClassifier(objective="multi:softprob", n_estimators≈400, max_depth≈6, learning_rate≈0.05, subsample=0.8, colsample_bytree=0.8)` with class weights for imbalance; early stopping on validation.
- [ ] Tune `RISK_YELLOW/RISK_RED` on validation: red = threshold maximizing F1; yellow = threshold giving recall ≥ 0.95.
- [ ] Baseline: rule "any sensor 24 h mean z-score > 2" → report its F1 next to ours (shows the ML adds value).
- [ ] `IsolationForest(contamination=0.02)` on `mean_3h` sensors + `std_3h`, trained on rows with `y=none`.
- [ ] Save `model.json`, `iforest.joblib`, `feature_list.json`, `metrics.json`.
- [ ] EDA notebook confirms the comp → sensor mapping used in doc 01 §7.

### 5.4 Scoring (`services/scoring.py`)
```text
score_machine(machine_id, at_ts):
  window = telemetry[machine_id, at_ts-48h .. at_ts]
  feats  = build_features(window, errors, maintenance, machine)
  probs  = xgb.predict_proba(feats); risk = 1 - probs[none]
  anomaly = iforest.score(feats_sensors)
  status = band(risk); if anomaly and status == green: status = yellow
  reasons = explain(feats, probs)       # top-3 SHAP for predicted class → sentences
  save prediction; return (prev_status, new_status)
score_all(sim_now) → for 100 machines, vectorized (< 2 s)
on transition to red → handle_red(machine, prediction)
```
- Judge rows: score each affected machine at `max(row.datetime)` for that machine (not sim_now).
- Unknown machine id → create machine (`model="unknown"` → all model one-hot 0, `age=median`).

### 5.4b Sensor guardrails (added after stress tests, 13 Dec)
The model leans heavily on error codes (top-6 features by gain are error counts). Judges' new rows carry no error codes, so a pure model kept an obviously overheating machine 🟢. Fix: per-sensor `z = |mean − healthy mean| / healthy std` on the 3 h and 24 h means. `z ≥ 4` → at least 🟡, `z ≥ 8` → 🔴 with component = that sensor's mapped part (comp1 volt, comp2 rotate, comp3 pressure, comp4 vibration). Displayed risk is lifted to 0.75+ for guardrail reds. `metrics.json` reports both `binary` (the served system, model + guardrails) and `model_only`.

### 5.5 Explain why (`ml/explain.py`)
- SHAP values from XGBoost's built-in `pred_contribs=True` (no `shap` package needed) for the predicted class; take top-3 positive contributions, skipping trivial ones (sensor change < 10 %, level < 5 % off normal).
- Templates: `vibration_delta_24h_pct` → "Vibration up 42% vs previous 24 h (48.1 → 68.3)"; `error4_count_24h` → "3× error E4 in last 24 h"; `hours_since_comp4_replaced` → "Bearings last replaced 141 days ago".
- Reasons stored in English with structured fields; the composer translates them in chat; UI uses templates per language for status labels.

## 6. Live-input robustness (judges' new sensor rows)
- [ ] Accept headers case-insensitively; aliases `machine_id/machineid`, `timestamp/datetime`.
- [ ] Parse many datetime formats (`pandas.to_datetime(dayfirst=False)`); reject unparsable rows with a reason.
- [ ] Range check (doc 04 §6); out-of-range → clip + report in `fixed`.
- [ ] Missing values → machine median → report in `fixed`.
- [ ] Duplicate (machine, ts) → upsert (last wins).
- [ ] ≤ 10,000 rows / 5 MB per request.
- [ ] Response always 200 with per-row `rejected` list unless the whole file is invalid (422).

## 7. RAG (`rag/ingest.py`, `rag/retriever.py`)
- [ ] PyMuPDF: per page `text = page.get_text("text")`; clean headers/footers (lines repeated on > 50 % pages).
- [ ] Chunk within a page: ~700 chars, 150 overlap; **never across pages** → metadata `{manual, pdf_page, printed_page?, section_title?, chunk_id}`.
- [ ] Detect troubleshooting tables (lines with "Cause"/"Remedy"); keep table rows together as one chunk.
- [ ] Index into Chroma (`collection="manuals"`) + BM25.
- [ ] Retrieve: Chroma top-10 + BM25 top-10 → RRF → top-4. Confidence = top fused score; if below threshold `[Assumption: tune on golden set]` → "not found in manual".
- [ ] Optional filter by manual when component → manual mapping is known (comp3 → pump manual).

## 8. Assistant pipeline (`agent/`)

```mermaid
sequenceDiagram
    participant U as User
    participant API as /api/chat
    participant L as language.py
    participant P as Planner LLM
    participant T as Tools
    participant C as Composer LLM
    U->>API: message (+machine_id)
    API->>L: detect → en | ur | roman_ur
    API->>P: JSON mode: {english_query, machine_id?, symptoms[], component_guess?, intent: troubleshoot|history|status|create_wo}
    P-->>API: plan
    API->>T: search_manual(english_query) ; search_history(machine_id, component) ; get_machine_health(machine_id)
    opt intent == create_wo
      API->>T: create_work_order(...)
    end
    API->>C: context (chunks with pages, history, health) + target language
    C-->>API: JSON {answer, safety_warning, steps[], cited_pages[]}
    API->>API: validate cited_pages ⊆ retrieved pages (drop others)
    API-->>U: ChatResponse
```

- **Language detection:** Arabic-script ratio > 30 % → `ur`; else Roman-Urdu wordlist hit-rate (hai, ho, rahi, bohat, nahi, kya, kaise, garam, awaaz, …) ≥ 2 tokens → `roman_ur`; else `en`. Planner may override when confident.
- **Composer rules (system prompt):** answer only from context; numbered steps (≤ 8); first line safety warning if electrical/rotating parts; cite pages as `[p.N]`; reply strictly in `{target_language}` (Roman Urdu = Latin script); if context lacks the answer, say so and suggest escalation.
- **Tools** (also callable directly by services):
  | Tool | Signature | Source |
  |---|---|---|
  | `search_manual` | `(query, manual?=None, k=4) → [Citation]` | Chroma+BM25 |
  | `search_history` | `(machine_id?, component?, error_code?, kind?, before=sim_now, limit=5) → [HistoryRef]` | SQLite; also finds **other machines** with same error/component (fleet learning) |
  | `get_machine_health` | `(machine_id) → {status, risk, likely_component, reasons}` | predictions |
  | `create_work_order` | `(machine_id, component?, problem, priority?) → WorkOrder` | services |
  | `send_alert` | `(machine_id, work_order_id?, text) → Alert` | services |

## 9. Business logic

### 9.1 Red transition handler
```text
handle_red(machine, pred):
  if open WO exists for (machine, likely_component): attach pred, skip create
  else: wo = create_work_order(source="auto_alert", priority=P1 if risk≥0.85 else P2,
                               problem = "Predicted {component_name} failure in 24 h: {top_reason}",
                               steps = top RAG steps for component (composer in English, cached per component))
  if last alert for machine < ALERT_COOLDOWN_HOURS ago (sim time): skip
  send_alert(email → whatsapp (if configured) → log)
```
### 9.2 Technician assignment
`skill_for(component)`: comp1 → electrical, comp2/comp4 → mechanical, comp3 → pump. Pick active technician with that skill on the shift matching sim hour (day 08–20) with the fewest open WOs; ties → lowest id. No match → any technician with fewest open WOs.

### 9.3 KPIs (`/reports/kpis`)
- Predicted-and-caught failures (red ≥ 1 h before actual failure in replay window), missed failures, avg lead time.
- Downtime avoided (h) = caught × `AVG_REPAIR_HOURS_UNPLANNED − AVG_REPAIR_HOURS_PLANNED` `[Assumption: 8 h vs 3 h]`; PKR saved = hours × `PKR_PER_DOWNTIME_HOUR` `[Assumption: 500,000]`. Values configurable and labeled as estimates in UI.

## 10. Security & RBAC
- [ ] **No authentication** (demo). Role is a UI preference sent as `X-Role` for filtering only; **not** a security boundary (documented in README).
- [ ] `POST /simulator/reset` requires `X-Admin-Token == ADMIN_TOKEN` env.
- [ ] All keys server-side; never returned by any endpoint; `/health` shows booleans only.
- [ ] Input validation with pydantic; upload size limit; CSV parsed with pandas (no eval).
- [ ] Simple in-memory rate limit: `/chat` 20/min/IP, `/voice` 10/min/IP, `/telemetry*` 30/min/IP.
- [ ] LLM output treated as data: JSON-parse with schema; cited pages validated; HTML escaped in alert emails.
- [ ] CORS only in dev (`localhost:5173`); prod is same-origin.
- [ ] Logs exclude API keys and full audio.

| Action | Technician | Supervisor | Manager |
|---|---|---|---|
| View dashboard/machines | ✓ | ✓ | ✓ |
| Chat / voice | ✓ | ✓ | ✓ |
| Create WO | ✓ (from chat) | ✓ | — |
| Reassign / close WO | own only (UI) | ✓ | — |
| Live test upload / sim clock | — | ✓ | — |
| Reports | — | ✓ | ✓ |

## 11. Implementation checklist
**L1**
- [ ] config, db models, seed, health
- [ ] labels + features + train + metrics.json (+ baseline)
- [ ] scoring service + `/machines*` + `/telemetry*` + `/simulator*`
- [ ] RAG ingest + retriever + `/chat` (English, planner+composer, citations)
- [ ] LLM failover + retrieval-only fallback
**L2**
- [ ] language detection + Roman Urdu/Urdu prompts
- [ ] `/voice/transcribe`
- [ ] `search_history` + `/history`
- [ ] SHAP reasons + % change sentences
**L3**
- [ ] work order service + endpoints + assignment
- [ ] red-transition handler + alerts (Resend email, CallMeBot WhatsApp, log) + cooldown
- [ ] `/reports/model`, `/reports/kpis`
- [ ] rate limits + admin token
