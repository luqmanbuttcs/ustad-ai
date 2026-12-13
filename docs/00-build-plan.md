# 00 · Build plan: UstadAI (AI Maintenance Engineer for Pakistani Factories)

> Written at the start of the hackathon (13 Dec 2026, hour 0) to plan the 24 hours. Some early choices changed while building: alerts moved from Telegram to email, and the app is deployed on Railway instead of Hugging Face Spaces. The main [README](../README.md) describes the finished project.

> **Ustad** (استاد) = the senior master technician every factory depends on. UstadAI keeps that knowledge in the company.
> Infinity Hack '26 · AI Track. Target: **Level 3 (Production), 100 marks**, built in strict level order so a working Level 1 always exists.

This file is the source of truth for how we build. **Read it at the start of every session.** Then read the phase doc for the work you are doing.

---

## 1. The phase docs

| # | File | Use it when |
|---|------|-------------|
| 01 | [docs/01-research-product-understanding.md](01-research-product-understanding.md) | Deciding *what* to build, scope cuts, acceptance criteria |
| 02 | [docs/02-folder-structure-installation.md](02-folder-structure-installation.md) | Creating files, installing, env vars, conventions |
| 03 | [docs/03-ui-ux-design.md](03-ui-ux-design.md) | Any screen, layout, color, copy |
| 04 | [docs/04-frontend.md](04-frontend.md) | React code, state, API client, components |
| 05 | [docs/05-external-platforms.md](05-external-platforms.md) | Groq, Gemini, Whisper, email/WhatsApp alerts, datasets, manuals, HF Spaces |
| 06 | [docs/06-backend.md](06-backend.md) | FastAPI, DB schema, endpoints, ML, RAG, agent |
| 07 | [docs/07-testing-and-fixing.md](07-testing-and-fixing.md) | Tests, eval sets, bug workflow, QA checklist |
| 08 | [docs/08-deployment.md](08-deployment.md) | Docker, CI/CD, HF Spaces, rollback |
| 09 | [docs/09-presentation.md](09-presentation.md) | Pitch deck, demo video, live demo script |

---

## 2. Locked decisions (confirmed by Luqman: "analyze the best and achievable approach")

| Area | Decision | Why |
|------|----------|-----|
| Target | Level 3, built L1 → L2 → L3 | PDF: "a working Level 1 beats a broken Level 3" |
| Backend | Python 3.12 + FastAPI + SQLite (SQLAlchemy) | ML/RAG/agent all Python; SQLite = zero setup |
| ML | XGBoost multiclass (`none`, `comp1`..`comp4`) on Azure PdM, horizon **24 h** | One model gives risk *and* the likely component; SHAP for "why" |
| Anomaly | Isolation Forest on raw sensors | Sensible scores for judges' unseen rows |
| RAG | PyMuPDF page chunks → ChromaDB (default ONNX embeddings, no torch) + BM25, fused with RRF | Page numbers preserved; light Docker image |
| Language | Detect → translate query to English → retrieve → answer in user's language (Urdu script / Roman Urdu / English) | Roman Urdu breaks embeddings; translation is robust |
| LLM | Groq (primary) → Gemini (fallback) via the **OpenAI-compatible** API of both | One client, automatic failover (PDF tip) |
| Assistant | 2-step pipeline: planner LLM → tools (manual, history, health, work order, alert) → composer LLM | Exactly 2 LLM calls, predictable latency, always cites pages |
| Voice | Browser MediaRecorder → Groq Whisper `whisper-large-v3`, `language="ur"` hint; Web Speech API fallback | Free, handles Urdu |
| Frontend | React 18 + Vite + TypeScript + Tailwind + shadcn/ui + TanStack Query + Recharts | Best "ease of use" marks; fast with AI assistance |
| Alerts | Email via Resend HTTP API (primary) + WhatsApp via CallMeBot (optional) | Free, HTTPS-only (HF blocks SMTP ports); Telegram dropped (access issues in Pakistan) |
| Auth | None. Role switcher (Technician / Supervisor / Manager) | Demo speed; documented as future work |
| Deploy | One Docker container on Hugging Face Spaces (FastAPI serves built React) ; Render as backup | One public URL, no CORS, free |
| Data persistence | SQLite rebuilt from committed demo slice on every boot | Deterministic demo; HF disk is ephemeral |
| Time | Dataset is 2015 → **simulated clock** ("sim now") that replays telemetry | Lets us demo machines turning 🔴 live |

Every `[Assumption]` in the docs is a default we chose without data from the PDF. Change it only by editing the doc first.

---

## 3. Ground rules for Claude (and every teammate)

- [ ] **Docs first.** Before writing code for a phase, re-read its doc. If the code must differ from the doc, update the doc in the same commit.
- [ ] **Level order is law.** Do not start an L2 item until every L1 acceptance box in doc 01 is ticked and deployed. Same for L3.
- [ ] **Never commit secrets.** Keys live in `.env` (git-ignored) and HF Space secrets. `.env.example` has names only. Run `git diff --cached | grep -iE "key|token|secret"` before pushing.
- [ ] **Commit at least every 3 hours** (hackathon rule). Use the schedule below; tag each level: `v1-core`, `v2-smart`, `v3-prod`.
- [ ] **All code is written after 13 Dec, 5:00 PM PKT.** These docs are planning only.
- [ ] **No raw dataset in git.** Only the small demo slice (`backend/artifacts/demo_slice.parquet`) and trained artifacts.
- [ ] **Every LLM call goes through `app/agent/llm.py`** (failover, timeouts, logging). No direct SDK calls elsewhere.
- [ ] **Every manual answer cites a page.** If retrieval confidence is low, say "not found in manual" instead of guessing.
- [ ] **Judge-proof inputs:** any endpoint that takes sensor rows must accept the Azure telemetry schema *and* tolerate missing history (see doc 06 §6).
- [ ] **Each member can explain their part** (hackathon rule). Keep functions small, typed and commented where non-obvious.
- [ ] Keep `README.md` current: setup, architecture diagram, team members, live link.

---

## 4. Build schedule: solo (PKT, 13 → 14 Dec)

One person + Claude Code. Claude writes the code; Luqman runs it, checks it, and must be able to explain every part (hackathon rule).

```mermaid
gantt
    dateFormat  YYYY-MM-DD HH:mm
    axisFormat  %H:%M
    title UstadAI solo 24h build (PKT)
    section L1 Core
    Phase 0 setup, keys, data, manuals  :a0, 2026-12-13 17:30, 60m
    ML model + metrics                   :a1, after a0, 150m
    RAG ingest + English chat API        :a2, after a1, 120m
    Dashboard + machine + chat UI        :a3, after a2, 150m
    Live Test page + first deploy        :a4, after a3, 60m
    Deploy v1-core                       :milestone, m1, 2026-12-14 02:30, 0m
    section L2 Smart
    Urdu / Roman Urdu + history + why    :b1, 2026-12-14 02:30, 120m
    Sleep / rest                         :crit, z1, 2026-12-14 04:30, 90m
    Voice (Whisper)                      :b2, 2026-12-14 06:00, 60m
    Deploy v2-smart                      :milestone, m2, 2026-12-14 07:00, 0m
    section L3 Production
    Work orders + email/WhatsApp alerts        :c1, 2026-12-14 07:00, 120m
    Accuracy report page                 :c2, after c1, 60m
    Deploy v3-prod                       :milestone, m3, 2026-12-14 10:00, 0m
    section Ship
    QA checklist + fixes                 :d1, 2026-12-14 10:00, 120m
    Video, deck, README                  :d2, 2026-12-14 12:00, 150m
    Buffer + submit by 16:00             :d3, 2026-12-14 14:30, 90m
```

**Commit checkpoints** (≥ every 3 h): 20:00 · 23:00 · 02:00 · 04:30 (before rest) · 07:00 · 10:00 · 13:00 · 15:45.

**Hard cut lines**
- 02:30 and L1 not live → skip voice entirely; go straight to Urdu text + history.
- 07:00 and L2 not live → L3 = email alert + auto work order only (no Reports page polish).
- 12:00 → feature freeze. Only fixes, video, deck, README after this.

---

## 5. Solo scope trims (vs. the full docs)

The docs describe the full design. Solo, we build this reduced version and treat the rest as stretch:

| Area | Solo build | Stretch / skip |
|---|---|---|
| Frontend | 5 pages; Work Orders as a **table + drawer** (no Kanban) | Kanban, mobile tab bar polish, citation page images |
| Alerts | **Email (Resend) only** | WhatsApp via CallMeBot if time allows |
| Tests | Unit + integration tests T-01…T-20 that are cheap; RAG + Urdu eval scripts | Playwright, vitest beyond StatusBadge |
| Deploy | HF Spaces + GitHub Actions CI; deploy via `hf upload` script run locally if Actions setup eats time | Render mirror, UptimeRobot |
| Data | 1 motor manual + 1 pump manual | More manuals |
| Rate-limit hygiene | Groq → Gemini → retrieval-only fallback | Circuit breaker |

Work order inside each block: backend + tests first, then the UI for it, then deploy.

---

## 6. Current status

- [x] Phase 0: repo created, docs committed, `.env` filled
- [x] L1 · prediction model trained (`python -m app.ml.train`), demo slice built, 8 ML tests pass
- [ ] Level 1 deployed (`v1-core`)
- [ ] Level 2 deployed (`v2-smart`)
- [ ] Level 3 deployed (`v3-prod`)
- [ ] Video, deck, README submitted (deadline **14 Dec, 4:00 PM PKT**; freeze 5:00 PM)
