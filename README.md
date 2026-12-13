# UstadAI (استاد): AI Maintenance Engineer for Pakistani Factories

> Infinity Hack '26 · AI Track · Level 3.
> UstadAI predicts which machine will fail in the next 24 hours. It guides the technician to the fix in Urdu, Roman Urdu or English, by text or voice, and quotes the manual page. When a machine turns critical, it writes the work order and sends the alert on its own.

**Live demo:** https://ustadai-production.up.railway.app · **Demo video:** _add link_ · **Pitch deck:** _add link_

> The live server may take up to a minute to wake if nobody has used it recently.

## The problem
When a machine breaks in a Pakistani factory, the line stops and everyone waits for the one senior "ustad" who knows the machine. Manuals are long English PDFs that most technicians don't read. Maintenance usually happens after the breakdown, at a cost of lakhs of rupees per hour of downtime.

## What UstadAI does
| Level | Feature | Where in the app |
|---|---|---|
| 1 | Failure prediction for 100 machines, 24 h ahead, as a 🟢🟡🔴 status per machine | Dashboard |
| 1 | Manual Q&A: repair steps with the exact manual page, safety warning first | Assistant |
| 2 | Urdu (script), Roman Urdu and English, typed **or spoken** (Groq Whisper) | Assistant (mic button) |
| 2 | Repair-history search: past failures and replacements of this machine and the whole plant | Assistant, Machine page |
| 2 | "Explains why": the top sensor or error reasons behind every risk score, in plain words | Dashboard, Machine page |
| 3 | Auto work orders: every machine that turns 🔴 gets a P1 order, assigned by skill and shift, with steps and manual pages | Work Orders |
| 3 | Alerts: one email digest per event (Resend), optional WhatsApp (CallMeBot), always an in-app log, with a cooldown | Work Orders → Alerts |
| 3 | Precision / recall / F1 report against a baseline | Reports |
| 3 | Live deployment (Docker) | link above |
| Judges | Paste or upload **new sensor rows** (CSV or form); messy CSVs are cleaned and explained | Live Test |

## Accuracy
**Failure prediction.** For every machine-hour the model predicts which component fails in the next 24 h. We use a time-based split: train on Jan–Aug 2015, tune thresholds on Sep–Oct, and test on unseen Nov–Dec 2015.

| Test set (Nov–Dec 2015, 147,100 machine-hours) | Precision | Recall | F1 |
|---|---|---|---|
| **UstadAI** (XGBoost + sensor guardrails) | **0.926** | **0.998** | **0.961** |
| XGBoost only | 0.985 | 0.998 | 0.992 |
| Baseline rule (any sensor 24 h z-score > 2) | 0.121 | 1.000 | 0.216 |

All **114 of 114** test-period failures were flagged 🔴, on average **23.5 hours before** they happened. Per-component F1 is 0.98 to 1.00.

The guardrails flag extreme sensor readings even when the model has seen no error codes, which is the case for judges' brand-new rows. They cost a little precision and make the system robust.

**Manual search.** On 15 hand-labelled technician questions, the right manual page is the top result for **13/15 (87%)**. Run `python -m scripts.eval_rag` to check. In the app, an LLM first rewrites Urdu and Roman Urdu questions into English search queries.

Sources: `backend/artifacts/metrics.json` and `backend/data/eval/golden_questions.json`.

## Architecture
```mermaid
flowchart LR
    S[Sensor rows: replay or judge CSV] --> F[Features 3h/24h windows] --> X[XGBoost + Isolation Forest + guardrails]
    X --> D[Dashboard 🟢🟡🔴 + why]
    X -->|turns 🔴| W[Auto work order: skill + shift] --> A[Email / WhatsApp / log alert]
    V[Voice or text: Urdu · Roman Urdu · EN] --> WH[Groq Whisper] --> P[Planner LLM: translate + classify]
    P --> M[Manual search: MiniLM vectors + BM25, page-level] & H[Repair history] & D
    M & H --> C[Composer LLM: answer in user's language, cites pages] --> T[Technician]
```
- **LLMs:** Groq `openai/gpt-oss-120b` first, Google `gemini-3.6-flash` as automatic fallback. If both fail, the app shows the manual pages directly. It never shows a blank screen.
- **Two LLM calls per question** (planner, then composer). Cited pages are checked against the retrieved pages, so the model cannot invent page numbers.
- **Light enough for a 512 MB free server:** an int8 MiniLM embedder runs on onnxruntime, with no torch and no vector DB. The whole app uses about 300–400 MB RAM.

## Tech stack
FastAPI · SQLAlchemy + SQLite · XGBoost · scikit-learn (Isolation Forest) · PyMuPDF · onnxruntime (MiniLM int8) · BM25 · Groq (gpt-oss + Whisper) · Gemini · React 19 · Vite · TypeScript · Tailwind v4 · TanStack Query · Recharts · Resend · Docker · Railway

## Run it locally
Requirements: Python 3.12+ and Node 20+.

```bash
# 1. Secrets (never committed)
cp .env.example .env        # add GROQ_API_KEY, GEMINI_API_KEY (and RESEND_API_KEY + ALERT_EMAIL_TO for email)

# 2. Backend
cd backend
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\Activate.ps1
pip install -r requirements.txt
python -m app.rag.ingest                            # index the manuals in data/manuals (about 30 s)
uvicorn app.main:app --reload --port 8000           # first start seeds the demo database

# 3. Frontend (second terminal)
cd frontend
npm install && npm run dev                          # open http://localhost:5173
```
Or run everything in one container: `docker build -t ustadai . && docker run -p 10000:10000 --env-file .env ustadai`, then open http://localhost:10000.

**Tests:** `cd backend && python -m pytest` runs 32 tests: model, API, telemetry cleaning, assistant, work orders and alerts.

## Demo script (for judges)
1. **Dashboard:** machines sorted worst first. Open a 🔴 machine to see the risk trend, the reasons and the normal ranges.
2. Click **+24h** on the simulated clock. M-003 turns 🔴, a work order is created and assigned, and the email alert goes out.
3. **Assistant:** pick the machine and ask, or tap the mic and say, *"motor bohat garam ho rahi hai"*. You get safety steps in Roman Urdu with manual page chips. Click a chip to read the page.
4. **Live Test:** paste your own sensor rows. Extreme values turn the machine 🔴 immediately, with the reason.
5. **Reports:** precision, recall and F1 against the baseline.

## Data & credits
- Microsoft Azure Predictive Maintenance dataset (Kaggle: `arnabbiswas1/microsoft-azure-predictive-maintenance`). The sim clock replays Dec 2015.
- WEG low-voltage electric motors installation, operation and maintenance manual (50033244). Only the English pages are indexed.
- Grundfos NK, NKG installation and operating instructions.
- all-MiniLM-L6-v2 (sentence-transformers, Apache-2.0), int8 ONNX.

## Team
Luqman Butt (solo)
