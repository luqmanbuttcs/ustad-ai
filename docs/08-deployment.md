# 08 · Deployment

Target: **one public HTTPS link** (L3, FR-14), deployed from GitHub `main`, with a backup.

## 1. Hosting architecture

```mermaid
flowchart LR
    Dev[Laptop] -->|git push| GH[GitHub public repo]
    GH --> CI[Actions: ci.yml<br/>ruff · pytest · vitest · build]
    CI -->|on main, green| DEP[Actions: deploy.yml]
    DEP -->|hf upload, LFS handled| HF[HF Space: Docker, CPU basic<br/>https://&lt;user&gt;-ustad-ai.hf.space]
    DEP -.->|manual backup| RN[Render web service]
    subgraph HF Space container :7860
      UV[uvicorn FastAPI] --> STATIC[React dist]
      UV --> SQL[(SQLite, ephemeral, reseeded)]
      UV --> ART[(model + Chroma artifacts)]
    end
    HF -->|HTTPS| Groq & Gemini & Resend
    Judges((Judges / users)) --> HF
    UR[UptimeRobot 5-min ping] --> HF
```

| Item | Choice |
|---|---|
| Platform | Hugging Face Spaces, **Docker SDK**, free CPU (2 vCPU / 16 GB RAM, verify) |
| URL | `https://<hf-username>-ustad-ai.hf.space` `[Assumption: space name]` |
| Port | `7860` (`app_port` in Space README front matter) |
| Secrets | Space → Settings → Variables and secrets |
| Backup | Render free web service from same Dockerfile (`PORT` env) |

## 2. Docker image (`Dockerfile`)

```dockerfile
# --- stage 1: frontend ---
FROM node:22-slim AS web
WORKDIR /web
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ .
RUN npm run build

# --- stage 2: backend ---
FROM python:3.12-slim
RUN useradd -m -u 1000 user          # HF Spaces runs as uid 1000
WORKDIR /app
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY --chown=user backend/ .
COPY --chown=user --from=web /web/dist ./static
USER user
RUN python -m app.rag.ingest          # builds Chroma + BM25 from committed manuals (downloads ONNX embedder once)
ENV APP_ENV=prod PORT=7860
EXPOSE 7860
CMD ["sh","-c","uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-7860}"]
```

What ships in the image:
- [ ] `artifacts/model.json`, `iforest.joblib`, `feature_list.json`, `metrics.json` (trained locally, committed)
- [ ] `artifacts/demo_slice.parquet` (telemetry from `SIM_START − 3 d` to 2015-12-31, ~90k rows, a few MB)
- [ ] `data/raw/` small CSVs needed for seeding: errors, maint, failures, machines (tiny; ok to commit). **Not** the 80 MB telemetry CSV.
- [ ] `data/manuals/*.pdf`
- [ ] React `dist` → `./static`

Space README front matter (prepended by deploy job so the GitHub README stays clean):
```yaml
---
title: UstadAI
emoji: 🛠
colorFrom: green
colorTo: gray
sdk: docker
app_port: 7860
pinned: false
---
```

## 3. CI/CD pipeline

```mermaid
flowchart LR
    P[push / PR] --> L[ruff check + format --check]
    L --> PT[pytest -q, LLM mocked]
    P --> FL[npm ci → eslint → vitest → vite build]
    PT & FL --> G{branch == main?}
    G -- no --> Done[status check]
    G -- yes --> D[deploy.yml: hf upload to Space]
    D --> SM[smoke: curl /api/health until 200, 10 min max]
    SM --> T[tag build-&lt;sha&gt; ok]
```

`ci.yml` steps:
- [ ] `actions/checkout`, `actions/setup-python@v5 (3.12)`, cache pip
- [ ] `pip install -r backend/requirements.txt` → `ruff check backend` → `pytest backend/tests -q`
- [ ] `actions/setup-node (22)`, `npm ci`, `npm run lint`, `npm run test -- --run`, `npm run build`

`deploy.yml` (on `push` to `main`, `needs: ci`, or `workflow_dispatch`):
- [ ] `pip install huggingface_hub`
- [ ] Build a temp folder: repo files minus `.git`, `node_modules`, `frontend/dist`, `backend/data/raw/PdM_telemetry.csv`; write Space README with front matter
- [ ] `hf upload <user>/ustad-ai ./deploy . --repo-type=space` (or `huggingface-cli upload`, whichever the installed version provides) with `HF_TOKEN` secret; handles large/binary files via LFS/Xet automatically
- [ ] Poll `https://<space>.hf.space/api/health` until 200 (Space rebuild takes ~3–8 min)

GitHub secrets: `HF_TOKEN` only. Runtime keys live **only** in HF Space secrets.

## 4. Production environment setup (one-time, ≈20 min)

- [ ] Create HF account + Space `ustad-ai` (Docker, blank, public)
- [ ] Space secrets: `GROQ_API_KEY`, `GEMINI_API_KEY`, `RESEND_API_KEY`, `ALERT_EMAIL_TO`, `CALLMEBOT_PHONE` + `CALLMEBOT_API_KEY` (opt), `ADMIN_TOKEN`
- [ ] Space variables: `APP_ENV=prod`, `PUBLIC_BASE_URL=https://<space>.hf.space`, `SIM_START`, `RISK_YELLOW`, `RISK_RED`, model names
- [ ] Create HF **write** token → GitHub repo secret `HF_TOKEN`
- [ ] First deploy via `workflow_dispatch`; check build logs
- [ ] Test `/api/alerts/test` from live → alert email arrives
- [ ] Add UptimeRobot (free) HTTP monitor on `/api/health`, 5-min interval, email to team
- [ ] Put live URL in README, deck, video description

Render backup (do once L1 is live): New Web Service → Docker → same repo → env vars as above → note URL in README as "mirror". (Render free instances sleep after inactivity; HF is primary.)

## 5. Database & migration strategy

| Situation | Strategy |
|---|---|
| Every container start | `create_all()` + reseed from demo slice (deterministic demo state) |
| Schema change during hackathon | Edit models → bump `SCHEMA_VERSION` constant → on boot, if stored version differs: drop all tables and reseed. No Alembic (data is demo data). |
| Judges' uploaded rows / WOs | Live until next restart; acceptable and documented |
| Post-hackathon | Postgres (Supabase/Neon) + Alembic migrations + real ingest |

Model/RAG artifacts are **versioned with code** (`metrics.json` contains `trained_at` and git SHA).

## 6. Monitoring & logging

- [ ] `/api/health`: `status, version (git sha), sim_now, model_loaded, rag_loaded, llm: {groq_ok, gemini_ok, last_provider}, alerts_configured`
- [ ] Logging: Python `logging` JSON-ish one-liners: `ts level module event key=value`; events: `chat.done provider latency_ms`, `llm.failover`, `score.transition machine from to`, `alert.sent channel ok`, `upload rows accepted rejected`
- [ ] `chat_logs` table → Reports page shows avg latency + provider mix (nice for judges)
- [ ] HF Space "Logs" tab for live tail; UptimeRobot for downtime alert
- [ ] Footer in UI shows version + "AI provider: Groq/Gemini" status dot

## 7. Rollback plan

| Failure | Action | Time |
|---|---|---|
| New deploy broken (health fails) | `git revert <sha>` on main → auto redeploy, **or** run `deploy.yml` via `workflow_dispatch` with input `ref=v2-smart` (last good tag) | ~8 min |
| HF build infra issue | Switch demo to Render mirror URL; update README link | ~5 min |
| Both hosts down during judging | Run locally (`make dev`) + share screen; ngrok/cloudflared tunnel optional `[Assumption: verify allowed]` | ~3 min |
| LLM quota exhausted | Swap to second Groq key / Gemini via Space secret → restart Space; retrieval-only fallback meanwhile | ~2 min |
| Email/WhatsApp provider down | Alerts still in UI bell (`log` channel); show that in demo | 0 |

Checklist before code freeze (14 Dec, 5:00 PM PKT; submit by 4:00 PM):
- [ ] Last deploy from a tagged commit (`v3-prod` or `final`)
- [ ] Live link verified from a phone on mobile data
- [ ] No commits after 5:00 PM (disqualification rule)
