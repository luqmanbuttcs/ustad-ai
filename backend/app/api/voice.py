"""/api/voice/transcribe: speech -> text with Groq Whisper (Urdu, Roman Urdu speakers, English)."""

from __future__ import annotations

import logging
import re

from fastapi import APIRouter, File, Form, UploadFile

from app.agent.language import detect_language
from app.config import get_settings
from app.errors import ApiError

log = logging.getLogger(__name__)
router = APIRouter(prefix="/api/voice", tags=["voice"])
_DEVANAGARI = re.compile(r"[ऀ-ॿ]")


def _client():
    from openai import OpenAI

    s = get_settings()
    if not s.groq_api_key:
        raise ApiError(503, "VOICE_UNAVAILABLE", "Voice needs GROQ_API_KEY in .env")
    return OpenAI(api_key=s.groq_api_key, base_url=s.groq_base_url, timeout=30, max_retries=1)


def transcribe_bytes(audio: bytes, filename: str, content_type: str, language: str | None) -> str:
    s = get_settings()
    client = _client()

    def run(lang: str | None) -> str:
        kwargs = {"language": lang} if lang else {}
        res = client.audio.transcriptions.create(
            model=s.groq_whisper_model,
            file=(filename, audio, content_type),
            temperature=0.0,
            # Steers Whisper toward factory vocabulary and Urdu script instead of Hindi.
            prompt="موٹر، پمپ، بیئرنگ، وائبریشن، لیک۔ Motor, pump, bearing, vibration, leak, overheating.",
            **kwargs,
        )
        return (res.text or "").strip()

    text = run(language)
    if _DEVANAGARI.search(text):  # Whisper sometimes writes spoken Urdu in Hindi script
        log.info("voice: Devanagari output, retrying with language=ur")
        text = run("ur")
    return text


@router.post("/transcribe")
async def transcribe(file: UploadFile = File(...), language: str = Form("auto")) -> dict:
    s = get_settings()
    audio = await file.read()
    if not audio:
        raise ApiError(422, "EMPTY_AUDIO", "No audio received. Hold the mic button and speak.")
    if len(audio) > s.max_upload_mb * 1024 * 1024:
        raise ApiError(413, "TOO_LARGE", f"Recording is larger than {s.max_upload_mb} MB")
    lang = language if language in ("ur", "en") else None
    try:
        text = transcribe_bytes(audio, file.filename or "voice.webm", file.content_type or "audio/webm", lang)
    except ApiError:
        raise
    except Exception as exc:
        log.warning("voice.failed %s", exc)
        raise ApiError(502, "VOICE_FAILED", "Could not transcribe right now. Please type your question.") from exc
    if not text:
        raise ApiError(422, "NO_SPEECH", "No speech detected. Please try again closer to the mic.")
    return {"text": text, "language": detect_language(text)}
