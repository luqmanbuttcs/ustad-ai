# 01 · Research & Product Understanding

> Source: *Infinity Hack '26 AI Track Problem Statement* (5 pages). Anything not in the PDF is marked `[Assumption]`.

## 1. Problem statement

Pakistan's textile, cement, pharma and food-processing plants run on motors, pumps and compressors that fail without warning.

| Pain (from PDF) | Consequence | UstadAI answer |
|---|---|---|
| Unplanned downtime | Lakhs of PKR per hour lost (production, material, overtime) | 24 h failure prediction + 🟢🟡🔴 dashboard + alerts |
| Knowledge in one head | Leaves when the senior technician leaves | Searchable repair history + manual RAG, answers in Urdu |
| Unread 200–500 page English manuals | Technicians guess | Ask in Urdu/Roman Urdu, get steps + page number |
| History in paper registers / WhatsApp | Nobody can search it | Structured history search ("Machine 4 had this before…") |
| Paperwork | Slow, skipped | Auto work order + auto alert |

**Product one-liner:** *UstadAI predicts which machine will fail in the next 24 hours, tells the technician how to fix it in their own language with the manual page, and writes the work order itself.*

## 2. User personas

| Persona | Profile `[Assumption]` | Goals | Frustrations | Primary screen |
|---|---|---|---|---|
| **Imran, floor technician** | 28, matric + DAE, phone-first, speaks Urdu/Punjabi, reads Roman Urdu on WhatsApp | Fix the machine fast, avoid blame | English manuals, senior not around on night shift | Assistant (chat + voice) |
| **Sadia, maintenance supervisor** | 35, B.E. Mechanical, desktop + phone | Know which machine is at risk, assign the right person | Surprise breakdowns, no history | Dashboard, Work Orders |
| **Mr. Khalid, plant manager** | 50, cares about cost and uptime | Less downtime, lower cost, retained knowledge | No visibility, staff turnover | Reports (KPIs + model accuracy) |

## 3. User stories

| ID | As a… | I want to… | So that… | Level |
|---|---|---|---|---|
| US-01 | Supervisor | see every machine as 🟢/🟡/🔴 | I know where to look first | L1 |
| US-02 | Supervisor | open a machine and see risk %, likely component and sensor trends | I can judge urgency | L1 |
| US-03 | Technician | type a problem in English and get repair steps with the manual page | I can fix it correctly | L1 |
| US-04 | Judge/Supervisor | upload new sensor rows and see the updated status | I trust the model works on new data | L1 |
| US-05 | Technician | type or speak in Urdu or Roman Urdu and get a reply in the same language | I don't need English | L2 |
| US-06 | Technician | be told what happened on this machine before ("comp2 replaced on …") | I reuse past fixes | L2 |
| US-07 | Supervisor | see *why* a machine is at risk ("vibration +40% in 24 h") | I trust and act on the alert | L2 |
| US-08 | Supervisor | get an auto-generated work order (machine, problem, priority, steps, technician) | no paperwork | L3 |
| US-09 | Supervisor | get an email (and optional WhatsApp) alert when a machine turns 🔴 | I react even off-site | L3 |
| US-10 | Manager | see precision, recall, F1 of the model and downtime KPIs | I can trust and justify it | L3 |
| US-11 | Anyone | open a public link | judges can test live | L3 |

## 4. Functional requirements

### Level 1 · Core
- [ ] **FR-1 Prediction:** model outputs, per machine per hour, `risk` = P(any component fails in next 24 h) and `likely_component`.
- [ ] **FR-2 Status bands:** thresholds tuned on the validation set and stored in `artifacts/metrics.json` (first run: 🟢 `< 0.22`, 🟡 `0.22–0.45`, 🔴 `≥ 0.45`). **Sensor guardrails:** any sensor's 3 h or 24 h mean ≥ 4 healthy-fleet std devs from normal raises 🟢 → 🟡, ≥ 8 std devs forces 🔴 with that sensor's component. Isolation Forest anomaly can raise 🟢 → 🟡. Nothing ever lowers a status.
- [ ] **FR-3 Dashboard:** grid of all 100 machines with status, risk %, model, age; filters by status; sorted by risk.
- [ ] **FR-4 Machine detail:** last 48 h telemetry chart (volt, rotate, pressure, vibration), risk trend, current prediction.
- [ ] **FR-5 New sensor rows:** accept CSV upload, JSON API and a manual form in Azure telemetry schema; rescore instantly.
- [ ] **FR-6 Manual Q&A (English):** answer with numbered steps, safety warning, and citations `{manual, page}`. Refuse to invent pages.

### Level 2 · Smart
- [ ] **FR-7 Language detection:** `en`, `ur` (Urdu script), `roman_ur` (Latin-script Urdu). Reply in the same language/script.
- [ ] **FR-8 Voice input:** record in browser, transcribe with Whisper, then follow FR-7.
- [ ] **FR-9 History search:** query maintenance, errors and failures by machine, component, error code and date; agent cites records.
- [ ] **FR-10 Explain why:** top 3 drivers from SHAP + human sentence with % change vs previous 24 h baseline.

### Level 3 · Production
- [ ] **FR-11 Auto work order:** on 🔴 transition (or from chat), create WO with machine, problem summary, priority (P1–P3), steps (from RAG), assigned technician (skill + workload rule), status `open → in_progress → done`.
- [ ] **FR-12 Alerts:** Email (+ optional WhatsApp) to supervisor on 🔴 transition, with risk, reason, WO id and link; 6 h cooldown per machine.
- [ ] **FR-13 Accuracy report:** precision, recall, F1, PR-AUC, confusion matrix on a held-out time-based test set; per-component breakdown.
- [ ] **FR-14 Live deployment:** public HTTPS URL, `/api/health` green.

### Supporting
- [ ] **FR-15 Simulated clock:** "sim now" starts at a chosen 2015 timestamp; `Advance 1 h / 6 h / 24 h` buttons replay telemetry and rescore.
- [ ] **FR-16 Role switcher:** Technician / Supervisor / Manager changes navigation and landing page.

## 5. Non-functional requirements

| ID | Requirement | Target |
|---|---|---|
| NFR-1 | Chat latency (text) | p50 < 4 s, p95 < 10 s |
| NFR-2 | Scoring 100 machines | < 2 s |
| NFR-3 | Availability during judging | Space awake; LLM failover Groq → Gemini → canned "retrieval-only" answer |
| NFR-4 | Security | No keys in git; server-side keys only; upload size limit 5 MB; input validation |
| NFR-5 | Usability | Technician flow ≤ 2 taps to ask; works on 360 px phone width; Urdu rendered RTL with Nastaliq font |
| NFR-6 | Cost | 100 % free tiers |
| NFR-7 | Code quality | Typed Python (pydantic), ruff clean, README with architecture diagram |
| NFR-8 | Reproducibility | `make train` regenerates model + metrics from raw CSVs with fixed seed |

## 6. MVP scope vs out of scope

| In scope (MVP = L1+L2+L3) | Out of scope (roadmap) |
|---|---|
| Azure PdM dataset, 100 machines | Real PLC/SCADA/IoT ingestion (MQTT, OPC-UA) |
| 1–2 public manuals (motor + centrifugal pump) | Full manual library per OEM |
| Email alerts (+ optional WhatsApp via CallMeBot) | Official WhatsApp Business API (needs Meta approval), Telegram (access issues in Pakistan) |
| Role switcher, no login | Real auth, multi-plant tenancy |
| Text replies (Urdu/Roman Urdu/English) | Urdu text-to-speech (stretch only, browser voice if available) |
| SQLite reseeded on boot | Persistent cloud Postgres, audit trail |
| Rule-based technician assignment | Scheduling optimization, spare-parts inventory |

## 7. Domain mapping (confirmed in EDA, 13 Dec)

The Azure dataset uses generic components. We map them to real parts so the manual answers make sense:

| Dataset | Dominant signal: 24 h mean before failure vs fleet mean | Mapped real part | Manual section |
|---|---|---|---|
| `comp1` | voltage +12 % | Motor winding / electrical supply | Motor manual: electrical, insulation |
| `comp2` | rotation −17 % | Rotor / coupling / belt drive | Motor manual: alignment, coupling |
| `comp3` | pressure +24 % | Pump impeller / mechanical seal | Pump manual: seal, impeller, cavitation |
| `comp4` | vibration +25 % | Bearings | Motor + pump: bearing lubrication/replacement |
| `error1..5` | — | Shown as fault codes `E1..E5` | — |
| machines 1–100 | — | Mix of "Motor-Pump sets" across 4 lines (Spinning, Weaving, Dyeing, Utilities) `[Assumption]` | — |

## 8. Edge cases

- [ ] Judge sends rows for a machine with **no history** → features from available rows only, anomaly model, flag `low_history=true`, never crash.
- [ ] Rows with **missing/NaN/out-of-range** values → validate, impute with machine median, report which fields were fixed.
- [ ] Rows with **timestamps in the future/past** of sim clock → accept; recompute features on that machine's window.
- [ ] Unknown **machineID** (e.g. 101) → create machine with `model=unknown`, `age=median`.
- [ ] Question **not covered by manual** → say so, suggest history or escalation; no fake page.
- [ ] Mixed language ("motor ka bearing replace karna hai, which grease?") → treat as `roman_ur`.
- [ ] Whisper returns **Hindi (Devanagari)** for Urdu speech → force `language="ur"`; if Devanagari detected, transliterate via LLM.
- [ ] Both LLM providers **rate-limited** → return retrieval-only answer: top manual passages + page numbers.
- [ ] Repeated 🔴 → **no alert spam** (cooldown) and **no duplicate open WO** per machine/component.
- [ ] No alert channel configured → alerts logged and shown in UI "Alerts" feed.
- [ ] Safety questions (electrical isolation) → always prepend LOTO (lockout/tagout) warning.

## 9. Success metrics

| Judging criterion (marks) | Our measurable target |
|---|---|
| Failure prediction quality (20) | Test-set F1 ≥ 0.70, recall ≥ 0.80 for "fail in 24 h" `[Assumption: realistic for Azure PdM with rolling features]` |
| Manual Q&A accuracy (20) | ≥ 85 % of 20 golden questions retrieve the correct page in top-3; 100 % answers cite a page or say "not found" |
| Urdu / voice (10) | 10/10 golden Urdu/Roman Urdu queries answered in the right script; voice demo works end-to-end |
| Automation (15) | WO + email/WhatsApp alert within 5 s of 🔴 transition |
| Ease of use & live demo (15) | Live link up; technician asks in ≤ 2 taps; demo script runs in < 3 min |
| Code quality, README, architecture (10) | CI green, README complete, Mermaid architecture diagram |
| Business impact & pitch (10) | Quantified PKR savings story (doc 09) |

## 10. Level acceptance gates

- [ ] **Gate L1:** FR-1…FR-6 pass the tests in doc 07 and are live → tag `v1-core`
- [ ] **Gate L2:** FR-7…FR-10 pass → tag `v2-smart`
- [ ] **Gate L3:** FR-11…FR-14 pass → tag `v3-prod`
