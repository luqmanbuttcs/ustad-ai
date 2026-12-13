"""/api/voice: speech -> text (Groq Whisper) and text -> speech (spoken Urdu replies).

/transcribe: Urdu, Roman Urdu and English speakers.
/speak: reads the answer aloud with a Pakistani Urdu neural voice (edge-tts), so a technician
with oily hands can listen instead of reading. The browser's own voice is the fallback.
"""

from __future__ import annotations

import hashlib
import logging
import re
from collections import OrderedDict

from fastapi import APIRouter, File, Form, Response, UploadFile
from pydantic import BaseModel, Field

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


VOICES = {"ur": "ur-PK-AsadNeural", "roman_ur": "ur-PK-AsadNeural", "en": "en-IN-PrabhatNeural"}
_CACHE: OrderedDict[str, bytes] = OrderedDict()  # small LRU: replays and repeated demo answers are instant


class SpeakIn(BaseModel):
    text: str = Field(min_length=1, max_length=3000)
    language: str = "ur"


async def synthesize(text: str, language: str) -> bytes:
    import edge_tts

    voice = VOICES.get(language, VOICES["ur"])
    key = hashlib.sha256(f"{voice}|{text}".encode()).hexdigest()
    if key in _CACHE:
        _CACHE.move_to_end(key)
        return _CACHE[key]
    audio = bytearray()
    async for chunk in edge_tts.Communicate(text, voice, rate="-5%").stream():
        if chunk["type"] == "audio":
            audio.extend(chunk["data"])
    if not audio:
        raise RuntimeError("no audio returned")
    _CACHE[key] = bytes(audio)
    while len(_CACHE) > 64:
        _CACHE.popitem(last=False)
    return bytes(audio)


@router.post("/speak")
async def speak(body: SpeakIn) -> Response:
    try:
        audio = await synthesize(body.text.strip(), body.language)
    except Exception as exc:  # network blocked or service down: the browser falls back to its own voice
        log.warning("speak.failed %s", exc)
        raise ApiError(503, "TTS_UNAVAILABLE", "Spoken reply is not available right now.") from exc
    return Response(content=audio, media_type="audio/mpeg", headers={"Cache-Control": "private, max-age=3600"})
