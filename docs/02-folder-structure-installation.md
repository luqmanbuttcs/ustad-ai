# 02 · Folder Structure & Installation

## 1. Repository layout

The repo root is `C:\Users\Administrator\Desktop\infinity-wave-hackathon`, which gets pushed to a **public** GitHub repo (`ustad-ai`) `[Assumption: repo name]`.

```text
infinity-wave-hackathon/
├── CLAUDE.md                     # ground rules + doc index (read first)
├── README.md                     # setup, architecture, team, live link (judged)
├── .env.example                  # names only, never values
├── .gitignore
├── Dockerfile                    # single image: builds frontend, runs FastAPI
├── Makefile                      # make setup | data | train | ingest | dev | test
├── docs/                         # the 9 phase docs
├── .github/workflows/
│   ├── ci.yml                    # lint + tests on every push
│   └── deploy.yml                # push to Hugging Face Space on main
├── backend/
│   ├── pyproject.toml            # ruff + pytest config
│   ├── requirements.txt          # pinned after first install (pip freeze)
│   ├── app/
│   │   ├── main.py               # FastAPI app, routers, static frontend mount, startup seed
│   │   ├── config.py             # pydantic-settings, reads .env
│   │   ├── schemas.py            # pydantic request/response models
│   │   ├── db/
│   │   │   ├── models.py         # SQLAlchemy tables (doc 06 §3)
│   │   │   ├── session.py        # engine + SessionLocal
│   │   │   └── seed.py           # builds SQLite from demo slice on boot
│   │   ├── api/
│   │   │   ├── machines.py       # /api/machines…
│   │   │   ├── telemetry.py      # /api/telemetry (JSON + CSV upload)
│   │   │   ├── simulator.py      # /api/simulator
│   │   │   ├── chat.py           # /api/chat
│   │   │   ├── voice.py          # /api/voice/transcribe
│   │   │   ├── work_orders.py    # /api/work-orders, /api/technicians
│   │   │   ├── alerts.py         # /api/alerts
│   │   │   └── reports.py        # /api/reports
│   │   ├── ml/
│   │   │   ├── features.py       # rolling features, shared by train + predict
│   │   │   ├── labels.py         # 24 h horizon labels
│   │   │   ├── train.py          # XGBoost + IsolationForest + metrics.json
│   │   │   ├── predict.py        # score machines, status bands
│   │   │   └── explain.py        # SHAP + % change sentences
│   │   ├── rag/
│   │   │   ├── ingest.py         # PDF → page chunks → Chroma + BM25 pickle
│   │   │   └── retriever.py      # hybrid search + RRF
│   │   ├── agent/
│   │   │   ├── llm.py            # OpenAI-compatible client, Groq → Gemini failover
│   │   │   ├── language.py       # detect en / ur / roman_ur
│   │   │   ├── prompts.py        # system prompts per language
│   │   │   ├── tools.py          # search_manual, search_history, get_machine_health, create_work_order, send_alert
│   │   │   └── agent.py          # planner LLM → tools → composer LLM (doc 06 §8)
│   │   └── services/
│   │       ├── scoring.py        # rescore + status transition detection
│   │       ├── work_orders.py    # WO creation + technician assignment
│   │       ├── alerts.py         # Email (Resend) / WhatsApp (CallMeBot) / log
│   │       ├── voice.py          # Groq Whisper call
│   │       └── sim_clock.py      # simulated "now"
│   ├── scripts/
│   │   ├── download_data.py      # Kaggle API or manual instructions
│   │   ├── build_demo_slice.py   # last 30 days → artifacts/demo_slice.parquet
│   │   ├── eval_rag.py           # golden questions → page hit rate
│   │   └── eval_language.py      # Urdu/Roman Urdu golden set
│   ├── data/
│   │   ├── raw/                  # PdM_*.csv (git-ignored)
│   │   ├── manuals/              # 1–2 PDF manuals (committed if license allows)
│   │   └── eval/                 # golden_questions.json, urdu_queries.json, judge_rows_sample.csv
│   ├── artifacts/                # committed: model.json, iforest.joblib, metrics.json,
│   │                             #   demo_slice.parquet, chroma/, bm25.pkl
│   ├── notebooks/eda.ipynb       # EDA evidence for the comp→part mapping
│   └── tests/                    # pytest (doc 07)
└── frontend/
    ├── package.json
    ├── vite.config.ts            # dev proxy /api → :8000
    ├── tailwind.config.ts
    ├── index.html
    └── src/
        ├── main.tsx · App.tsx · routes.tsx
        ├── api/                  # client.ts + one file per resource
        ├── components/           # ui/ (shadcn) + domain components
        ├── features/             # dashboard/, machine/, assistant/, work-orders/, reports/, live-test/
        ├── store/                # zustand: role, simClock
        ├── hooks/ · lib/ · types/
        └── styles/globals.css
```

## 2. Required tools

| Tool | Version | Check |
|---|---|---|
| Python | 3.12.x (numpy, scikit-learn, xgboost need ≥ 3.12) | `python --version` |
| Node.js | 22 LTS | `node -v` |
| npm | 10+ | `npm -v` |
| Git | 2.40+ | `git --version` |
| Docker Desktop | latest (optional locally; HF builds for you) | `docker -v` |
| VS Code + Claude Code | latest | — |

Windows note: use **PowerShell**; activate the venv with `.venv\Scripts\Activate.ps1`. If scripts are blocked: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`.

### Python packages (`backend/requirements.txt`, pin exact versions after install)

```text
fastapi
uvicorn[standard]
pydantic>=2
pydantic-settings
sqlalchemy>=2
pandas
pyarrow
numpy
scikit-learn
xgboost
# (no shap: XGBoost pred_contribs gives SHAP values)
joblib
pymupdf
chromadb
rank-bm25
openai            # used for BOTH Groq and Gemini (OpenAI-compatible endpoints)
httpx             # Resend email + CallMeBot WhatsApp
python-multipart  # file uploads
kaggle            # optional, data download
pytest
pytest-asyncio
ruff
```

### Frontend packages

```text
react react-dom react-router-dom
@tanstack/react-query zustand axios
react-hook-form zod @hookform/resolvers
recharts lucide-react clsx tailwind-merge sonner
tailwindcss postcss autoprefixer
# shadcn/ui components added via: npx shadcn@latest add button card badge dialog table tabs select input textarea toast
vitest @testing-library/react   # dev
```

## 3. Environment variables (`.env.example`)

```dotenv
# ---- LLM (primary + fallback) ----
GROQ_API_KEY=
GROQ_BASE_URL=https://api.groq.com/openai/v1
GROQ_CHAT_MODEL=llama-3.3-70b-versatile     # [Assumption] verify in console.groq.com/docs/models at build time
GROQ_WHISPER_MODEL=whisper-large-v3

GEMINI_API_KEY=
GEMINI_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai/
GEMINI_CHAT_MODEL=gemini-2.5-flash          # [Assumption] verify in ai.google.dev at build time

LLM_TIMEOUT_SECONDS=20

# ---- Alerts ----
RESEND_API_KEY=                             # email alerts (primary)
ALERT_EMAIL_TO=                             # your own email (the one you signed up to Resend with)
CALLMEBOT_PHONE=                            # optional WhatsApp: your number, e.g. 923001234567
CALLMEBOT_API_KEY=                          # optional WhatsApp key from CallMeBot
ALERT_COOLDOWN_HOURS=6

# ---- App ----
APP_ENV=dev                                 # dev | prod
DATABASE_URL=sqlite:///./ustad.db
PUBLIC_BASE_URL=http://localhost:8000       # used in alert links
SIM_START=2015-12-01T06:00:00               # [Assumption] start of the replay window
RISK_YELLOW=0.30
RISK_RED=0.70
MAX_UPLOAD_MB=5
ADMIN_TOKEN=                                # protects /api/simulator/reset
PKR_PER_DOWNTIME_HOUR=500000               # [Assumption] KPI estimate

# ---- Data download (optional) ----
KAGGLE_USERNAME=
KAGGLE_KEY=
```

## 4. Setup, step by step

### 4.1 Phase 0: repo (≈15 min)
- [ ] `cd C:\Users\Administrator\Desktop\infinity-wave-hackathon`
- [ ] `git init` → add `.gitignore` (below) → first commit with `CLAUDE.md` + `docs/`
- [ ] Create public GitHub repo, `git remote add origin …`, `git push -u origin main`
- [ ] Add all team members as collaborators; list them in README

`.gitignore` essentials:
```gitignore
.env
.venv/
__pycache__/
backend/data/raw/PdM_telemetry.csv   # 80 MB; the other 4 small CSVs are committed (doc 08)
backend/ustad.db
node_modules/
frontend/dist/
*.log
.DS_Store
```

### 4.2 Backend (≈20 min)
```powershell
cd backend
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy ..\.env.example ..\.env    # then fill keys
```

### 4.3 Data (≈15 min)
- [ ] **Option A (Kaggle API):** put `KAGGLE_USERNAME/KAGGLE_KEY` in `.env`, run `python scripts/download_data.py` (downloads `arnabbiswas1/microsoft-azure-predictive-maintenance` into `data/raw/`).
- [ ] **Option B (browser):** download the zip from Kaggle, extract the 5 CSVs into `backend/data/raw/`: `PdM_telemetry.csv, PdM_errors.csv, PdM_maint.csv, PdM_failures.csv, PdM_machines.csv`.
- [ ] Put 1–2 manual PDFs into `backend/data/manuals/` (doc 05 §6).

### 4.4 Build artifacts (≈10 min compute)
```powershell
python -m app.ml.train            # → artifacts/model.json, iforest.joblib, metrics.json
python scripts/build_demo_slice.py
python -m app.rag.ingest          # → artifacts/chroma/, bm25.pkl
```

### 4.5 Run locally
```powershell
# terminal 1
cd backend; uvicorn app.main:app --reload --port 8000
# terminal 2
cd frontend; npm install; npm run dev     # http://localhost:5173 (proxy /api → 8000)
```
- [ ] Open `http://localhost:8000/docs`: Swagger loads
- [ ] `GET /api/health` returns `{"status":"ok"}`

### 4.6 Frontend bootstrap (first time only)
```powershell
npm create vite@latest frontend -- --template react-ts
cd frontend
npm i react-router-dom @tanstack/react-query zustand axios react-hook-form zod @hookform/resolvers recharts lucide-react clsx tailwind-merge sonner
npm i -D tailwindcss postcss autoprefixer vitest @testing-library/react
npx shadcn@latest init
```
(Follow the current Tailwind/shadcn install guide if the CLI output differs.)

## 5. Makefile targets (use Git Bash or `make` for Windows; PowerShell equivalents in README)

| Target | Does |
|---|---|
| `make setup` | venv + pip + npm install |
| `make data` | download dataset |
| `make train` | train model + metrics |
| `make ingest` | build RAG index |
| `make dev` | run backend + frontend |
| `make test` | pytest + vitest |
| `make lint` | ruff + eslint |

## 6. Coding conventions

**Python**
- [ ] Type hints everywhere; pydantic models for every request/response (`app/schemas.py`).
- [ ] `ruff check` + `ruff format`, line length 100.
- [ ] Routers stay thin: parse → call `services/` → return schema.
- [ ] Feature code in **one** place (`ml/features.py`) for both training and live scoring (prevents train/serve skew).
- [ ] No `print`; use `logging.getLogger(__name__)`.

**TypeScript**
- [ ] Strict mode; no `any` in `api/` and `types/`.
- [ ] One feature folder per screen; shared UI in `components/`.
- [ ] Server state only in TanStack Query; UI state in Zustand.

**Git**
- [ ] Branches: `main` (deployable) + short feature branches `feat/ml-model`, `feat/rag`, …
- [ ] Conventional commits: `feat:`, `fix:`, `docs:`, `test:`, `chore:`.
- [ ] Commit ≥ every 3 h; tag `v1-core`, `v2-smart`, `v3-prod`.
- [ ] Never force-push `main`.

**Naming**
- Machines shown as `M-001`…`M-100`; components shown with mapped names (doc 01 §7) plus dataset id in brackets.
