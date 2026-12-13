# 05 · External Platforms

All services are **free tier** (PDF: "100% free tools & public data"). Free-tier limits change often: **check each provider's console on build day** and record the numbers in the table in §9.

## 1. Overview

```mermaid
flowchart LR
    App[UstadAI backend]
    App -->|chat + tool calls| Groq[Groq API<br/>OpenAI-compatible]
    App -->|fallback chat| Gemini[Gemini API<br/>OpenAI-compatible endpoint]
    App -->|speech to text| GW[Groq Whisper]
    App -->|alerts| TG[Telegram Bot API]
    App -.->|optional email| RS[Resend API]
    Browser -.->|voice fallback| WSA[Web Speech API]
    Dev[Build time] --> KG[Kaggle: Azure PdM dataset]
    Dev --> MAN[OEM manual PDFs]
    Dev --> GH[GitHub public repo]
    GH -->|Actions deploy| HF[Hugging Face Spaces Docker]
```

## 2. LLMs

| | Primary: Groq | Fallback: Google Gemini |
|---|---|---|
| Use | Agent reasoning + tool calls, translation, answer writing | Same, when Groq errors/times out/429 |
| Endpoint | `https://api.groq.com/openai/v1` | `https://generativelanguage.googleapis.com/v1beta/openai/` |
| Client | `openai` Python SDK with `base_url` + `api_key` | same SDK |
| Model (env) | `GROQ_CHAT_MODEL` `[Assumption: a Llama 3.3 70B-class model; verify at console.groq.com/docs/models]` | `GEMINI_CHAT_MODEL` `[Assumption: a Flash-class model; verify at ai.google.dev]` |
| Key | console.groq.com → API Keys | aistudio.google.com → Get API key |
| Tool calling | Yes (OpenAI `tools`) | Yes via OpenAI-compat |

### Failover policy (`app/agent/llm.py`)
- [ ] Try Groq with `timeout=LLM_TIMEOUT_SECONDS`.
- [ ] On `429`, `5xx`, timeout or malformed tool call → retry **once** on Gemini.
- [ ] If both fail → **retrieval-only answer**: top 3 manual chunks with pages + history hits, formatted by template (no LLM). `provider="fallback"`.
- [ ] Circuit breaker: after 3 Groq failures in 60 s, go straight to Gemini for 2 min.
- [ ] Log provider, model, latency, token usage per call.
- [ ] Keep prompts short (top-k=4 chunks, ≤ 600 tokens each) to stay under tokens-per-minute limits.

## 3. Speech-to-text

| | Groq Whisper (primary) | Web Speech API (fallback) |
|---|---|---|
| Where | `POST {GROQ_BASE_URL}/audio/transcriptions` | Browser (`webkitSpeechRecognition`, Chrome/Edge) |
| Model | `whisper-large-v3` (`GROQ_WHISPER_MODEL`) | — |
| Params | `language="ur"`, `response_format="json"`, `prompt` = glossary "motor, bearing, pump, seal, vibration, garam, awaaz" to bias spelling | `lang="ur-PK"` |
| Input | webm/ogg/wav ≤ 30 s (well under file limit) | live mic |
| Known issue | Can output Hindi (Devanagari) for Urdu speech → force `ur`; if Devanagari still appears, transliterate to Urdu script via LLM | Chrome-only; needs internet |

Self-hosted Whisper (open-source) is **not** used in production: too heavy for a free CPU Space. Optional for offline demo backup.

## 4. Embeddings & vector store (no external API)

| Item | Choice |
|---|---|
| Vector DB | ChromaDB `PersistentClient(path="artifacts/chroma")`, built at ingest, shipped in image |
| Embeddings | Chroma default ONNX `all-MiniLM-L6-v2` (English; queries are translated to English first). No torch dependency. |
| Keyword | `rank_bm25` over the same chunks, pickled |
| Fusion | Reciprocal Rank Fusion (k=60) |

Upgrade path (if accuracy is low): `BAAI/bge-small-en-v1.5` via `fastembed`.

## 5. Alerts

### Telegram (primary, required for L3)
- [ ] Message **@BotFather** → `/newbot` → copy token into `TELEGRAM_BOT_TOKEN`.
- [ ] Create a group "UstadAI Supervisors", add the bot, send any message.
- [ ] `GET https://api.telegram.org/bot<TOKEN>/getUpdates` → copy `chat.id` (negative for groups) into `TELEGRAM_CHAT_ID`.
- [ ] Send: `POST /bot<TOKEN>/sendMessage` `{chat_id, text, parse_mode:"HTML", disable_web_page_preview:true}`.
- Limits: roughly 1 msg/s per chat, ~20 msgs/min per group (verify). We send only on 🔴 transitions with a 6 h cooldown, so we stay far below.
- Message template:
```text
🔴 <b>M-017 CRITICAL</b>, risk 86% (next 24 h)
Likely: Bearings (comp4)
Why: vibration +42% vs prev 24 h; 3× E4 errors
Work order: WO-0013 → Imran (P1)
Open: {PUBLIC_BASE_URL}/machines/17
```

### Email (optional)
- **Resend** HTTP API (`POST https://api.resend.com/emails`, Bearer `RESEND_API_KEY`). Free tier sends from `onboarding@resend.dev` to your own verified address.
- **Why not Gmail SMTP:** Hugging Face Spaces blocks outbound SMTP ports `[Assumption: verify; if Render is used, SMTP may work]`.

### WhatsApp
Out of scope (needs Meta Business verification or Twilio sandbox with join codes). Mention as roadmap in pitch.

### Fallback
If no channel configured or a send fails → store alert with `channel="log"` and `delivered=false`; UI bell still shows it.

## 6. Data sources

| Source | Use | How to get | License note |
|---|---|---|---|
| **Microsoft Azure Predictive Maintenance** (Kaggle `arnabbiswas1/microsoft-azure-predictive-maintenance`) | Main training + demo data: telemetry (≈876k hourly rows, 100 machines, 2015), errors, maint, failures, machines | Kaggle CLI (`kaggle datasets download -d arnabbiswas1/microsoft-azure-predictive-maintenance`) or browser | Public; cite in README |
| AI4I 2020 (UCI id 601) | **Not used** (Azure is richer: history + errors needed for L2) | `fetch_ucirepo(id=601)` | Backup only |
| Motor manual PDF `[Assumption]` | RAG: electrical, bearings, alignment | Search e.g. "WEG W22 installation operation maintenance manual pdf" or another OEM's induction motor IOM manual | Use public manufacturer PDF; link in README |
| Centrifugal pump manual PDF `[Assumption]` | RAG: seals, impeller, cavitation | Search e.g. "KSB Etanorm operating manual pdf" or "Grundfos NK installation and operating instructions pdf" | Same |

Manual selection checklist:
- [ ] Text-based PDF (not scanned) → check `page.get_text()` returns text.
- [ ] Has troubleshooting table (symptom → cause → remedy). Troubleshooting tables give the best RAG answers.
- [ ] 50–300 pages (keeps ingest + demo fast).
- [ ] Note printed page number vs PDF page index; we cite **PDF page** and show printed label if detectable.

## 7. Hosting & tooling

| Platform | Use | Account needed |
|---|---|---|
| GitHub | Public repo (required), Actions CI/CD | yes |
| Hugging Face Spaces (Docker SDK, free CPU) | Live link (port 7860) | yes, + write token `HF_TOKEN` for Actions |
| Render (free web service) | Backup live link | optional |
| Google Colab / Kaggle notebooks | Optional faster training/EDA | optional |

## 8. Webhooks

None required. Telegram is **push-only** (we call `sendMessage`). Optional stretch: Telegram webhook `/api/telegram/webhook` so a supervisor can reply `/ack WO-0013` → mark in progress (only if L3 done early).

## 9. API keys & limits register (fill on build day)

| Secret | Where stored | Owner | Free-tier limit noted | Verified |
|---|---|---|---|---|
| `GROQ_API_KEY` | `.env`, HF secret | | RPM ___ / TPM ___ / RPD ___ | [ ] |
| `GEMINI_API_KEY` | `.env`, HF secret | | RPM ___ / RPD ___ | [ ] |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | `.env`, HF secret | | — | [ ] |
| `RESEND_API_KEY` (opt) | `.env`, HF secret | | ___ /day | [ ] |
| `HF_TOKEN` | GitHub Actions secret | | — | [ ] |
| `KAGGLE_KEY` (opt) | local `.env` only | | — | [ ] |

- [ ] Create **two** Groq keys (two team accounts) if allowed by ToS, so night-time rate limits don't stall dev and demo use different quotas `[Assumption]`.
- [ ] Never paste keys in chat, issues, or screenshots; rotate any key that leaks.
