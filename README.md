# UstadAI (استاد): AI Maintenance Engineer for Pakistani Factories

> Infinity Hack '26 · AI Track · Level 3.
> UstadAI predicts which machine will fail in the next 24 hours. It guides the technician to the fix in Urdu, Roman Urdu or English, by text or voice, and quotes the manual page. When a machine turns critical, it writes the work order and sends the alert on its own.

**Live demo:** https://ustadai-production.up.railway.app · **Demo video:** [watch](#demo-video) · **Pitch deck:** [PDF](docs/pitch-deck.pdf)

> The live server may take up to a minute to wake if nobody has used it recently.

![UstadAI welcome page: your factory's AI maintenance engineer](docs/screenshots/welcome.jpg)

## Demo video

https://github.com/user-attachments/assets/e8dafa26-11f5-4110-ad06-8542268d5446



**Jump to:** [Screenshots](#screenshots) · [What it does](#what-ustadai-does) · [Accuracy](#accuracy) · [Architecture](#architecture) · [Project structure](#project-structure) · [Run it locally](#run-it-locally) · [Demo script](#demo-script-for-judges) · [Team](#team)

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
| ⭐ Extra | **Team know-how:** closing a work order asks "what was wrong, what fixed it" (type or speak). Fixes become searchable and Ustad quotes them in answers and new work orders ("Naveed fixed the same fault on M-040 by cleaning the fan cowl") | Work Orders → Team know-how, Assistant |
| ⭐ Extra | **Spoken replies:** every answer can be read aloud in a Pakistani Urdu voice, and plays automatically when the question was spoken (hands-free for a technician at the machine) | Assistant (Sunein / Listen) |
| ⭐ Extra | **Photo diagnosis:** photograph a part, leak or nameplate. A vision model describes it, reads the nameplate, and the assistant answers with cited manual pages | Assistant (camera button) |
| Judges | Paste or upload **new sensor rows** (CSV or form); messy CSVs are cleaned and explained | Live Test |

## Screenshots

| | |
|---|---|
| ![Dashboard: M-003 caught 24 hours before it fails, work order raised and alert sent](docs/screenshots/dashboard.jpg) | ![Ask Ustad answering an Urdu question with manual pages and a team fix](docs/screenshots/assistant-urdu.jpg) |
| **Dashboard.** 100 machines scored every hour. After +24h, M-003 turns 🔴 a day before it fails, the work order is raised and the alert goes out. | **Ask Ustad in Urdu.** Safety step first, numbered repair steps, a past fix from the team, and the manual pages it used. |
| ![Machine page for M-003 with reasons and risk trend](docs/screenshots/machine.jpg) | ![Work orders raised automatically, with alerts](docs/screenshots/work-orders.jpg) |
| **Machine page.** Risk, the likely part, the reasons in plain words, the 7-day risk trend and the repair history. | **Work orders.** Raised automatically when a machine turns 🔴, assigned by skill and shift. Closing one records the fix. |
| ![Live Test scoring a judge's sensor row](docs/screenshots/live-test.jpg) | ![Reports: precision, recall, F1 and the confusion matrix](docs/screenshots/reports.jpg) |
| **Live Test.** Paste or upload new sensor rows. An extreme reading turns the machine 🔴 at once, with the reason. | **Reports.** Precision, recall and F1 on unseen months, against a baseline, plus manual-search accuracy. |
| ![Dashboard in the dark control-room theme](docs/screenshots/dashboard-dark.jpg) | <img src="docs/screenshots/phone-dashboard.jpg" alt="Dashboard on a phone" width="300"> |
| **Dark theme.** A control-room look for the shop floor; the app follows the system setting. | **On a phone.** Bottom navigation, large touch targets, no sideways scrolling. Installable as an app (PWA). |

## Accuracy
**Failure prediction.** For every machine-hour the model predicts which component fails in the next 24 h. We use a time-based split: train on Jan–Aug 2015, tune thresholds on Sep–Oct, and test on unseen Nov–Dec 2015.

| Test set (Nov–Dec 2015, 147,100 machine-hours) | Precision | Recall | F1 |
|---|---|---|---|
| **UstadAI** (XGBoost + sensor guardrails) | **0.922** | **0.998** | **0.959** |
| XGBoost only | 0.985 | 0.998 | 0.992 |
| Baseline rule (any sensor 24 h z-score > 2) | 0.121 | 1.000 | 0.216 |

All **114 of 114** test-period failures were flagged 🔴, on average **23.5 hours before** they happened. Per-component F1 is 0.98 to 1.00.

The guardrails flag extreme sensor readings even when the model has seen no error codes, which is the case for judges' brand-new rows. There are two: one on the 3 h and 24 h averages, and one on the **newest single reading**, so a single extreme row pasted in Live Test (for example vibration 75) turns the machine 🔴 at once instead of being averaged away. They cost a little precision (11 extra alarms in two months) and make the system robust.

**Manual search.** Three manuals are indexed: a motor (WEG W22), a pump (Grundfos NK) and an air compressor (KAESER SK). On 30 hand-labelled technician questions (15 original, 10 judge-style questions written later without tuning on them, and 5 compressor questions), the right manual page is the top result for **25/30 (83%)** and in the top 4 for **28/30 (93%)**. Run `python -m scripts.eval_rag` to check. In the app, an LLM first rewrites Urdu and Roman Urdu questions into English search queries.

Sources: `backend/artifacts/metrics.json` and `backend/data/eval/golden_questions.json`.

## Architecture
```mermaid
flowchart LR
    S[Sensor rows: replay or judge CSV] --> F[Features 3h/24h windows] --> X[XGBoost + Isolation Forest + guardrails]
    X --> D[Dashboard 🟢🟡🔴 + why]
    X -->|turns 🔴| W[Auto work order: skill + shift] --> A[Email / WhatsApp / log alert]
    V[Voice or text: Urdu · Roman Urdu · EN] --> WH[Groq Whisper] --> P[Planner LLM: translate + classify]
    P --> M[Manual search: MiniLM vectors + BM25, page-level] & H[Repair history] & D
    I[Photo: part, leak, nameplate] --> VL[Vision LLM: describe + read nameplate] --> P
    K[Team know-how: fixes written when closing work orders] --> C
    M & H --> C[Composer LLM: answer in user's language, cites pages] --> T[Technician]
    C --> TTS[Spoken Urdu reply]
    W -.team tip.-> K
```
- **LLMs:** Groq `openai/gpt-oss-120b` first, Google `gemini-3.6-flash` as automatic fallback. If both fail, the app shows the manual pages directly. It never shows a blank screen.
- **Photo diagnosis:** Groq `qwen/qwen3.8-27b` (vision) first, Gemini as fallback. The photo is only described; the answer still comes from the manuals, so pages stay verifiable.
- **Spoken replies:** Microsoft Edge neural voice `ur-PK-AsadNeural` via `edge-tts` (no key). If it is unreachable, the browser's own Urdu voice is used.
- **Team know-how:** the 6 starter entries are example notes attached to real failures in the dataset (machine, date and part are real; the note text is illustrative). Everything closed in the app is added to the same log.
- **Two LLM calls per question** (planner, then composer). Cited pages are checked against the retrieved pages, so the model cannot invent page numbers.
- **Light enough for a 512 MB free server:** an int8 MiniLM embedder runs on onnxruntime, with no torch and no vector DB. The whole app uses about 300–400 MB RAM.

## Project structure
```
ustad-ai/
├── backend/                 FastAPI app (Python 3.12)
│   ├── app/
│   │   ├── api/             REST endpoints: machines, telemetry, assistant, voice, vision, work orders, reports
│   │   ├── ml/              features, XGBoost training, prediction, guardrails, "why" explanations
│   │   ├── rag/             manual ingestion (PyMuPDF), int8 MiniLM embedder, BM25 + vector search
│   │   ├── agent/           planner and composer prompts, tools, Groq → Gemini failover
│   │   ├── services/        scoring, work orders, alerts (email/WhatsApp/log), team know-how, CSV cleaning, simulator clock
│   │   └── db/              SQLAlchemy models and demo seeding
│   ├── artifacts/           trained model, metrics.json, sensor stats, manual search index
│   ├── data/
│   │   ├── manuals/         motor, pump and compressor manuals (PDF) + manuals.json
│   │   ├── eval/            30 hand-labelled manual-search questions
│   │   └── raw/             Azure PdM dataset (the 80 MB telemetry CSV is not committed; the demo replays artifacts/demo_slice.parquet)
│   ├── models/minilm-int8/  quantised embedding model used in production
│   ├── scripts/             eval_rag, build_demo_slice, prepare_deploy
│   └── tests/               39 pytest tests
├── frontend/                React 19 + Vite + TypeScript + Tailwind v4
│   ├── public/              icons, PWA manifest, builder photo
│   └── src/
│       ├── features/        welcome, dashboard, machine, assistant, work-orders, reports, live-test
│       ├── components/      app shell, guided demo card, UI kit, brand icons
│       ├── api/             typed API client
│       └── lib/             voice recording, spoken replies, photo resize, helpers
├── docs/                    build plan, phase notes, design system, README screenshots
├── Dockerfile               one container: builds the frontend, serves it from FastAPI
└── .env.example             every setting the app reads (copy to .env; never commit .env)
```

## Tech stack
FastAPI · SQLAlchemy + SQLite · XGBoost · scikit-learn (Isolation Forest) · PyMuPDF · onnxruntime (MiniLM int8) · BM25 · Groq (gpt-oss, Qwen vision, Whisper) · Gemini · edge-tts · React 19 · Vite · TypeScript · Tailwind v4 · TanStack Query · Recharts · Resend · Docker · Railway

## Run it locally
There are two ways. Pick one.

| | Option A: development mode | Option B: one Docker container |
|---|---|---|
| Good for | changing the code (hot reload) | trying the finished app, same as the live server |
| Needs | Python 3.12+ and Node 20+ | Docker |
| Open | **http://localhost:5173** (Vite, which forwards `/api` to the backend on port 8000) | **http://localhost:10000** (FastAPI serves the built app and the API) |

First, in both cases, create your secrets file (it is never committed):
```bash
cp .env.example .env        # Windows PowerShell: copy .env.example .env
# then add GROQ_API_KEY, GEMINI_API_KEY (and RESEND_API_KEY + ALERT_EMAIL_TO for email alerts)
```

### Option A: development mode (two terminals)
```bash
# Terminal 1: backend on port 8000
cd backend
python -m venv .venv
source .venv/bin/activate          # Windows PowerShell: .venv\Scripts\Activate.ps1
pip install -r requirements.txt
python -m app.rag.ingest           # index the manuals in data/manuals (about 30 s)
uvicorn app.main:app --reload --port 8000    # first start seeds the demo database

# Terminal 2: frontend on port 5173
cd frontend
npm install
npm run dev                        # then open http://localhost:5173
```

### Option B: one Docker container
```bash
docker build -t ustadai .
docker run -p 10000:10000 --env-file .env ustadai    # then open http://localhost:10000
```

**Tests:** from `backend/` (with the virtual environment active), `python -m pytest` runs 39 tests: model, API, telemetry cleaning, assistant, work orders, alerts, team know-how, spoken replies and photo diagnosis.

## Demo script (for judges)
1. **Welcome page:** the first visit opens an intro with a 3-step guided demo (Start the 3-step demo). The ⓘ button or the footer's "About & demo" link brings it back.
2. **Dashboard:** machines sorted worst first. Open a 🔴 machine to see the risk trend, the reasons and the normal ranges.
3. Click **+24h** on the simulated clock. M-003 turns 🔴, a work order is created and assigned, and the email alert goes out.
4. **Assistant:** pick the machine and ask, or tap the mic and say, *"motor bohat garam ho rahi hai"*. You get safety steps in Roman Urdu with manual page chips. Click a chip to read the page.
5. **Live Test:** paste your own sensor rows. Extreme values turn the machine 🔴 immediately, with the reason.
6. **Assistant, camera button:** send a photo of a motor, pump, leak or nameplate. Ustad says what it sees and gives cited steps.
7. **Work Orders:** close an order with "what fixed it", then open **Team know-how**: the fix is now searchable and quoted in the next answer.
8. **Reports:** precision, recall and F1 against the baseline.

## Data & credits
- Microsoft Azure Predictive Maintenance dataset (Kaggle: `arnabbiswas1/microsoft-azure-predictive-maintenance`). The sim clock replays Dec 2015.
- WEG low-voltage electric motors installation, operation and maintenance manual (50033244). Only the English pages are indexed.
- Grundfos NK, NKG installation and operating instructions.
- KAESER SK series rotary screw compressor operating manual (901848 21 E, via ManualsLib). The table-of-contents pages are skipped (`backend/data/manuals/manuals.json`).
- all-MiniLM-L6-v2 (sentence-transformers, Apache-2.0), int8 ONNX.

## Team
<p align="center">
  <img src="docs/screenshots/luqman-round.png" alt="Muhammad Luqman Butt" width="130">
</p>
<p align="center">
  <b>Muhammad Luqman Butt</b> (solo)<br>
  ML model · backend · RAG assistant · voice and vision · frontend · deployment<br><br>
  <a href="https://www.linkedin.com/in/muhammad-luqman-butt/">LinkedIn</a> · <a href="https://github.com/luqmanbuttcs">GitHub</a>
</p>
