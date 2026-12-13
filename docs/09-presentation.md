# 09 · Presentation

Required (PDF §08): **5-slide deck** (Problem → Solution → Demo → Tech → Impact), **3-minute demo video** with voice-over, **live link or live demo**, README.
Judged here: *Business impact & pitch (10)* + *Ease of use & live demo (15)*, and it frames every other score.

## 1. Narrative

**Hook (10 s):** "It's 2 AM in a Faisalabad textile mill. A dyeing-line pump starts vibrating. The only technician who knows this machine left last month. By morning the line is down and the plant has lost lakhs of rupees."

**Problem:** machines fail without warning; knowledge sits in one head; manuals are 300-page English PDFs; history lives in registers and WhatsApp.

**Solution:** *UstadAI, the senior technician that never leaves.*
1. **Predicts** which machine fails in the next 24 h (🟢🟡🔴) and **explains why**.
2. **Guides** the technician in **Urdu, Roman Urdu or English, by voice**, with the exact manual page and what fixed it last time.
3. **Does the paperwork**: auto work order, right technician, email/WhatsApp alert to the supervisor.

**Why now:** "AI employees" for industrial maintenance are being funded globally in 2026 (PDF), and no one serves Urdu-speaking shop floors.

**Impact (labelled as estimates):** in our replay of Nov–Dec 2015 data, UstadAI flagged **X of Y** failures on average **Z h** early → **N downtime hours avoided ≈ PKR M lakh** at an assumed PKR 5 lakh/hour (fill from `/reports/kpis`).

## 2. Slide-by-slide outline (5 slides)

| # | Title | Content | Visual |
|---|---|---|---|
| 1 | **Problem**: "Every unplanned hour costs lakhs" | 4 pains from PDF as icons; 1 hook line | Photo/illustration of factory floor + 4 icon tiles |
| 2 | **Solution**: "UstadAI: Predict · Guide · Automate" | 3 columns matching the 3 levels; users: technician, supervisor, manager | Product screenshots: dashboard, chat in Roman Urdu, WhatsApp/email alert |
| 3 | **Demo** | QR code + live URL; 3 screenshots in flow order; "try it: upload new sensor rows" | Big QR |
| 4 | **Tech** | Architecture diagram (simplified §4); metrics tiles: F1, recall, page hit@3, Urdu pass rate; "100% free stack" | Mermaid export / clean diagram |
| 5 | **Impact & roadmap** | PKR saved estimate, knowledge retention, lead time; roadmap (§6); team names + roles | Bar: failures caught vs missed; roadmap timeline |

Design: use tokens from doc 03 (teal brand, status colors), Inter + Noto Nastaliq for one Urdu line ("آپ کا ڈیجیٹل استاد"). Max ~25 words per slide.

## 3. Live demo script (target 2:45, rehearse 3×)

Pre-demo setup:
- [ ] Space warmed up (open `/api/health` 5 min before)
- [ ] `POST /simulator/reset` with admin token → sim at `SIM_START`
- [ ] Email inbox (and WhatsApp, if set up) open on a phone (screen-mirrored or held to camera)
- [ ] `judge_rows_sample.csv` on desktop; mic permission already granted
- [ ] Pick the "hero machine" (one that turns 🔴 within +24 h replay) and note its id `[fill after training]`

| Time | Role view | Action | Say |
|---|---|---|---|
| 0:00 | — | Title slide → live URL | Hook line |
| 0:15 | Supervisor | Dashboard: point at KPI strip and grid | "100 machines, live health from sensor data." |
| 0:30 | Supervisor | Click **+24h** | "Watch the next day replay… M-0XX just turned red." |
| 0:40 | Phone | Alert email / WhatsApp appears | "The supervisor is alerted instantly, with a work order already created." |
| 0:50 | Supervisor | Open M-0XX → Why panel + chart | "Not a black box: vibration up 42 % in 24 h, 3 E4 errors, bearings 141 days old." |
| 1:10 | Technician | Switch role → Assistant, **hold mic**, say: *"motor bohat garam ho rahi hai aur awaaz aa rahi hai"* | "Imran asks in his own language." |
| 1:30 | Technician | Reply in Roman Urdu: safety line, steps, `p.42` chip, history ref | "Steps from the actual manual, with the page, and what fixed it last time on this machine." |
| 1:50 | Technician | Click page chip → snippet modal | "Every answer is traceable." |
| 2:00 | Supervisor | Work Orders board → WO drawer (assigned by skill + shift) | "Paperwork done: priority, steps, the right technician." |
| 2:15 | Supervisor | Live Test → drop CSV → results → a machine flips 🔴 | "Bring your own sensor rows, it scores them live." |
| 2:30 | Manager | Reports → F1/recall tiles + KPIs | "Tested on unseen months: F1 0.XX, recall 0.XX. Estimated PKR X lakh saved." |
| 2:45 | — | Close: "UstadAI, the senior technician that never leaves." | |

Backup if something fails live: switch to English text question; if LLM down, show retrieval-only banner ("it still gives the manual pages"); if host down, play the recorded video.

**Judge Q&A prep** (each member explains their part, a hackathon rule):
- How do you avoid leakage? → time-based split, features strictly before `t`.
- Why XGBoost multiclass? → risk + which component in one model; SHAP for explanations.
- How is Roman Urdu handled? → detect → translate to English for retrieval → answer in Roman Urdu.
- What if the page is wrong? → citations validated against retrieved pages; "not found" path.
- What about new machines without history? → `low_history` flag + Isolation Forest anomaly.
- Data privacy / cost? → free stack, keys server-side; on-prem Ollama option on roadmap.

## 4. Architecture highlights to showcase

```mermaid
flowchart LR
    S[Sensor rows] --> F[Features 3h/24h] --> X[XGBoost + IsolationForest] --> D[🟢🟡🔴 + Why SHAP]
    D -->|🔴| W[Auto work order] --> A[Email / WhatsApp alert]
    V[Voice / text<br/>Urdu · Roman Urdu · EN] --> WH[Whisper] --> P[Planner LLM]
    P --> M[Manual RAG<br/>page-cited] & H[History search] & D
    M & H --> C[Composer LLM<br/>same language] --> T[Technician]
    subgraph Resilience
      G[Groq] -.fallback.-> GM[Gemini] -.fallback.-> R[Retrieval-only]
    end
```
- Same feature code for training and live scoring (no train/serve skew).
- Hybrid retrieval (vector + BM25) with page-level chunks, so citations are exact.
- Two-provider LLM failover plus a no-LLM fallback (PDF's own tip).
- One container, one URL, CI/CD from GitHub.

## 5. Challenges solved (fill in real ones as you go)
- [ ] Roman Urdu has no standard spelling → translation-first retrieval
- [ ] Whisper writing Urdu speech in Hindi script → forced language + transliteration
- [ ] Extreme class imbalance (failures are rare) → class weights + threshold tuning on validation
- [ ] Dataset is from 2015 → simulated clock replay
- [ ] Free-tier rate limits → 2 calls per question, failover, circuit breaker
- [ ] _add yours_

## 6. Future roadmap
1. Real IoT ingest (MQTT/OPC-UA gateways, low-cost vibration sensors on ESP32)
2. WhatsApp Business alerts + technician replies (`/ack`, photos of the fault)
3. Urdu text-to-speech replies; Punjabi/Sindhi/Pashto support
4. On-prem mode with Ollama for plants that can't send data out
5. Spare-parts inventory + auto purchase requests; technician skill profiles
6. Capture every completed WO as new knowledge → the model and RAG improve per plant
7. Multi-plant SaaS with auth, Postgres, audit trail

## 7. 3-minute video plan
- [ ] Record the §3 script in one take with OBS (1080p), voice-over in English with the Urdu query spoken naturally
- [ ] Add captions for the Urdu part (Urdu + English translation)
- [ ] Final 10 s: architecture slide + live URL + GitHub URL
- [ ] Upload (YouTube unlisted / Drive), link in README and submission form
- [ ] Record by **14 Dec 12:00–13:30 PKT**, leaving buffer before the 4:00 PM deadline

## 8. Submission checklist
- [ ] Public GitHub repo, README (setup, architecture, team members, live link, dataset/manual credits)
- [ ] 3-min video link
- [ ] 5-slide deck (PDF export)
- [ ] Live link working
- [ ] Submitted before **14 Dec, 4:00 PM**; no commits after **5:00 PM**
