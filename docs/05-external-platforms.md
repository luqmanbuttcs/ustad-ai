# 05 · External Platforms

All services are **free tier** (PDF: "100% free tools & public data"). Free-tier limits change often: **check each provider's console on build day** and record the numbers in the table in §9.

## 1. Overview

```mermaid
flowchart LR
    App[UstadAI backend]
    App -->|chat + tool calls| Groq[Groq API<br/>OpenAI-compatible]
    App -->|fallback chat| Gemini[Gemini API<br/>OpenAI-compatible endpoint]
    App -->|speech to text| GW[Groq Whisper]
    App -->|alerts| RS[Resend email API]
    App -.->|optional WhatsApp| CMB[CallMeBot WhatsApp API]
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

Telegram was dropped: it has access problems in Pakistan, so the supervisor might not get the message. The PDF allows "Telegram / WhatsApp / email".

### Email via Resend (primary, required for L3)
- [ ] Sign up at **resend.com** (free) with the email address where you want alerts.
- [ ] Dashboard → **API Keys** → *Create API key* → put it in `.env` as `RESEND_API_KEY`.
- [ ] Put that same signup email in `ALERT_EMAIL_TO`. On the free tier with no own domain, Resend only delivers to your own address, from `onboarding@resend.dev`. That's fine for the demo `[Assumption: verify current free-tier rules]`.
- [ ] Send: `POST https://api.resend.com/emails`, header `Authorization: Bearer <RESEND_API_KEY>`, body `{from:"UstadAI <onboarding@resend.dev>", to:[ALERT_EMAIL_TO], subject, html}`.
- [ ] Turn on Gmail app notifications on your phone so the alert pops up during the demo.
- Why not Gmail SMTP: Hugging Face Spaces blocks outbound SMTP ports `[Assumption: verify]`; Resend is plain HTTPS.

### WhatsApp via CallMeBot (optional, adds "WhatsApp" wow factor)
- [ ] CallMeBot is a free service that sends WhatsApp messages **to your own number**. Follow the current activation steps on callmebot.com (WhatsApp section): you send an activation message to their number from WhatsApp, and they reply with your API key.
- [ ] `.env`: `CALLMEBOT_PHONE=92300xxxxxxx` (international format, no +), `CALLMEBOT_API_KEY=…`.
- [ ] Send: `GET https://api.callmebot.com/whatsapp.php?phone=<PHONE>&text=<urlencoded text>&apikey=<KEY>`.
- [ ] Unofficial and rate-limited, so it's never the only channel. If it fails, log it and carry on.
- Official WhatsApp Business API (Meta/Twilio) is out of scope: it needs business verification.

### Message template (email subject = first line)
```text
🔴 M-017 CRITICAL, risk 86% (next 24 h)
Likely: Bearings (comp4)
Why: vibration +42% vs prev 24 h; 3× E4 errors
Work order: WO-0013 → Imran (P1)
Open: {PUBLIC_BASE_URL}/machines/17
```

### Fallback
If no channel is configured or a send fails, store the alert with `channel="log"` and `delivered=false`. The UI bell still shows it, so the demo never depends on an outside service.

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

None required. Both alert channels are push-only (we call their APIs; nothing calls us).

## 9. API keys & limits register (fill on build day)

| Secret | Where stored | Owner | Free-tier limit noted | Verified |
|---|---|---|---|---|
| `GROQ_API_KEY` | `.env`, HF secret | | RPM ___ / TPM ___ / RPD ___ | [ ] |
| `GEMINI_API_KEY` | `.env`, HF secret | | RPM ___ / RPD ___ | [ ] |
| `RESEND_API_KEY`, `ALERT_EMAIL_TO` | `.env`, HF secret | | ___ /day | [ ] |
| `CALLMEBOT_PHONE`, `CALLMEBOT_API_KEY` (opt) | `.env`, HF secret | | — | [ ] |
| `HF_TOKEN` | GitHub Actions secret | | — | [ ] |
| `KAGGLE_KEY` (opt) | local `.env` only | | — | [ ] |

- [ ] Create **two** Groq keys (two team accounts) if allowed by ToS, so night-time rate limits don't stall dev and demo use different quotas `[Assumption]`.
- [ ] Never paste keys in chat, issues, or screenshots; rotate any key that leaks.
