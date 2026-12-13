# 07 · Testing & Fixing

Goal: prove each **judging criterion** with a test or eval *before* judges do (they will send new questions and new sensor rows).

## 1. Strategy

```mermaid
flowchart LR
    U[Unit tests<br/>pytest, vitest] --> I[Integration tests<br/>FastAPI TestClient + SQLite tmp]
    I --> E[Evals<br/>RAG page-hit, Urdu set, model metrics]
    E --> S[E2E smoke<br/>manual script / optional Playwright]
    S --> Q[Pre-release QA checklist]
```

| Layer | Tool | Runs | Scope |
|---|---|---|---|
| Unit | `pytest`, `vitest` | every push (CI) | features, labels, bands, language detection, assignment, parsers, UI utils |
| Integration | `pytest` + `TestClient`, LLM **mocked** | every push (CI) | endpoints, scoring → WO → alert chain, CSV upload |
| Evals | `scripts/eval_rag.py`, `scripts/eval_language.py`, `train.py` metrics | manually before each level tag (needs keys) | quality numbers for README + Reports page |
| E2E smoke | checklist §5 (Playwright optional) | before each deploy | the demo path in a real browser |

LLM mocking: `llm.py` exposes `LLMClient` interface; tests inject `FakeLLM` returning canned JSON. No network in CI.

## 2. Critical test cases mapped to requirements

| ID | Req | Test | Type | Pass criteria |
|---|---|---|---|---|
| T-01 | FR-1 | Labels: failure at `t+10h` → label at `t` = comp; at `t+25h` → none | unit | exact |
| T-02 | FR-1 | No leakage: maintenance at exactly `t` not counted in `hours_since_*` at `t` | unit | exact |
| T-03 | FR-1 | Train/serve parity: `build_features` on same window gives identical vector in train and scoring code | unit | allclose |
| T-04 | FR-2 | Bands: 0.29→green, 0.30→yellow, 0.70→red; anomaly lifts green→yellow only | unit | exact |
| T-05 | FR-3 | `GET /machines` returns 100 items with status/risk | integ | 200, len 100 |
| T-06 | FR-5 | `POST /telemetry` with 24 rows of rising vibration for M-017 → risk increases | integ | risk_after > risk_before |
| T-07 | FR-5 | CSV with uppercase headers, `machine_id` alias, one NaN, one bad date | integ | accepted/fixed/rejected reported, 200 |
| T-08 | FR-5 | Unknown machine 101, 3 rows only → scored, `low_history=true` | integ | 200, no crash |
| T-09 | FR-6 | Chat (FakeLLM) cites only retrieved pages; hallucinated page dropped | integ | citations ⊆ retrieved |
| T-10 | FR-6 | Out-of-manual question → "not found" path | integ | no citations, flag set |
| T-11 | NFR-3 | Groq raises 429 → Gemini used; both fail → `provider="fallback"` with pages | unit | provider values |
| T-12 | FR-7 | Language detect: 10 EN, 10 UR, 10 Roman UR samples | unit | ≥ 28/30 |
| T-13 | FR-8 | `/voice/transcribe` with sample wav (mocked Whisper) → text + lang | integ | 200 |
| T-14 | FR-9 | `search_history(17, comp4)` returns Sep-12 replacement; excludes records after sim_now | unit | exact |
| T-15 | FR-10 | Reason text for `vibration_delta_24h_pct=0.42` → "Vibration up 42%…" | unit | string match |
| T-16 | FR-11 | Advance clock until M-X turns red → exactly 1 WO created, assigned to right skill | integ | 1 WO, skill ok |
| T-17 | FR-11 | Second red tick for same machine/component → no duplicate WO | integ | still 1 |
| T-18 | FR-12 | Red transition → alert row; email sender mocked, called once; cooldown blocks 2nd within 6 h | integ | 1 call |
| T-19 | FR-12 | No alert channel configured → `channel="log"`, `delivered=false` | integ | exact |
| T-20 | FR-13 | `/reports/model` has precision/recall/f1/pr_auc/confusion | integ | keys present |
| T-21 | FR-14 | `/health` all true on deployed URL | smoke | 200 |
| T-22 | NFR-4 | Upload > 5 MB → 413; non-CSV → 422 | integ | codes |
| T-23 | NFR-2 | `score_all` for 100 machines | perf | < 2 s locally |
| T-24 | UI | `StatusBadge` renders icon + label; `isUrduScript` | vitest | pass |

## 3. Evaluation sets (`backend/data/eval/`)

### 3.1 `golden_questions.json` (20 items), Manual Q&A (20 marks)
```json
[{"id":"Q01","question":"Motor is overheating, what should I check?","manual":"motor","expected_pages":[42,43],"must_mention":["ventilation","load"]}]
```
- [ ] Write after ingest, from the manuals' troubleshooting tables (symptom → page).
- [ ] Metrics: **page hit@3 ≥ 85 %**, answer cites a page 100 %, `must_mention` coverage ≥ 70 %.
- [ ] Include 3 "not in manual" questions → expect "not found".

### 3.2 `urdu_queries.json` (10 items), Urdu/voice (10 marks)
- 4 Roman Urdu (e.g. "motor bohat garam ho rahi hai aur awaaz aa rahi hai", "pump se pani leak ho raha hai"), 4 Urdu script ("موٹر سے آواز آ رہی ہے"), 2 mixed.
- [ ] Pass if: reply language == input language, correct page in top-3, steps present.
- [ ] Record 3 short voice clips (team members) → run through `/voice/transcribe` → same checks.

### 3.3 Model report, prediction quality (20 marks)
- [ ] Test-set precision, recall, F1, PR-AUC, confusion; per-component F1; baseline F1.
- [ ] Targets: F1 ≥ 0.70, recall ≥ 0.80 `[Assumption]`. If below: add 48 h windows, tune class weights, check label window.
- [ ] `judge_rows_sample.csv`: 48 hand-made rows (healthy machine + degrading machine) used in the demo and T-06.

## 4. Bug-tracking workflow

```mermaid
flowchart LR
    F[Found bug] --> GI[GitHub Issue<br/>label: bug + P0/P1/P2 + area]
    GI --> R[Reproduce → failing test]
    R --> FX[Fix on branch fix/…]
    FX --> CI[CI green]
    CI --> M[Merge to main → auto deploy]
    M --> V[Verify on live URL → close issue]
```

| Priority | Meaning | SLA during hackathon |
|---|---|---|
| P0 | Demo path broken / live link down | drop everything, fix now |
| P1 | Judged feature wrong (wrong page, wrong language, no alert) | fix within current block |
| P2 | Cosmetic / edge | fix in 08:30–11:30 window or list as known issue |

Issue template: *Steps · Expected · Actual · Screenshot/log · Env (local/live) · Commit*.
Rule: no fix merged without a test (or an eval item) that would have caught it, except P2 cosmetics.

## 5. Pre-release QA checklist (run before each tag and before recording the video)

**Data & model**
- [ ] `metrics.json` regenerated from current code; numbers match Reports page and README
- [ ] Dashboard shows a realistic mix (not all green / all red) at `SIM_START`

**Core flows (live URL, Chrome desktop + Android phone)**
- [ ] Dashboard loads < 3 s after warm-up; filters work
- [ ] Machine detail chart + Why panel
- [ ] English question → steps + page chips; page modal opens
- [ ] Roman Urdu question → Roman Urdu reply; Urdu script → Urdu reply RTL
- [ ] Voice: record 5 s Urdu → transcribed → answered
- [ ] History reference shown for a machine with past replacement
- [ ] Live Test: upload `judge_rows_sample.csv` → results table; degrading machine turns 🔴
- [ ] 🔴 → WO created + alert email (and WhatsApp if set) received on phone (< 5 s)
- [ ] WO drawer: reassign + status change persists
- [ ] Reports: metrics + KPIs render

**Resilience**
- [ ] Remove `GROQ_API_KEY` locally → answers via Gemini; remove both → retrieval-only banner
- [ ] Bad CSV → friendly errors
- [ ] Refresh on deep link `/machines/17` works (SPA fallback)

**Hygiene**
- [ ] `git grep -nE "gsk_|AIza|bot[0-9]+:"` returns nothing (no keys)
- [ ] README: setup, architecture diagram, team, live link, dataset + manual credits
- [ ] CI green on `main`; tag pushed
