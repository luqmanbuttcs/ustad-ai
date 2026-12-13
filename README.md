# UstadAI: AI Maintenance Engineer for Pakistani Factories

> Infinity Hack '26 · AI Track. Predicts which machine will fail in the next 24 hours, guides the technician to the fix in Urdu, Roman Urdu or English (text or voice) with the manual page, and writes the work order and alert itself.

**Live demo:** _coming soon_ · **Demo video:** _coming soon_ · **Pitch deck:** _coming soon_

## Features
- [ ] 🟢🟡🔴 machine health dashboard from a failure-prediction model (Level 1)
- [ ] Manual Q&A with repair steps and page numbers (Level 1)
- [ ] Urdu / Roman Urdu text and voice, repair-history search, "explains why" (Level 2)
- [ ] Auto work orders, Telegram alerts, precision/recall/F1 report, live deployment (Level 3)

## Architecture
```mermaid
flowchart LR
    S[Sensor rows] --> F[Features 3h/24h] --> X[XGBoost + IsolationForest] --> D[Dashboard 🟢🟡🔴 + Why]
    D -->|🔴| W[Auto work order] --> A[Telegram alert]
    V[Voice / text: Urdu · Roman Urdu · EN] --> WH[Whisper] --> P[Planner LLM]
    P --> M[Manual RAG, page-cited] & H[History search] & D
    M & H --> C[Composer LLM, same language] --> T[Technician]
```
Full design: see [`CLAUDE.md`](CLAUDE.md) and [`docs/`](docs/).

## Tech stack
FastAPI · SQLite · XGBoost · scikit-learn · SHAP · PyMuPDF · ChromaDB · BM25 · Groq (Llama + Whisper) · Gemini (fallback) · React · Vite · Tailwind · shadcn/ui · Telegram Bot API · Docker · Hugging Face Spaces

## Setup
_See [docs/02-folder-structure-installation.md](docs/02-folder-structure-installation.md). Short version will go here once the code exists._

## Model accuracy
_Filled from `backend/artifacts/metrics.json` after training._

## Data & credits
- Microsoft Azure Predictive Maintenance dataset (Kaggle: arnabbiswas1/microsoft-azure-predictive-maintenance)
- Machine manuals: _add titles + links_

## Team
- Luqman Butt (solo)
