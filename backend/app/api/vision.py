"""/api/vision/diagnose: the technician photographs a part, nameplate or leak and gets a cited answer.

A vision model describes the photo (what it sees, readable nameplate values, visible issues), then the
normal assistant pipeline answers from the manuals and repair history, so every step still cites a page.
"""

from __future__ import annotations

import base64
import logging

from fastapi import APIRouter, Depends, File, Form, UploadFile
from sqlalchemy.orm import Session

from app.agent import prompts
from app.agent.language import detect_language
from app.agent.llm import LLMUnavailable, get_llm
from app.agent.pipeline import answer
from app.config import get_settings
from app.db import models as m
from app.db.session import get_db
from app.errors import ApiError

log = logging.getLogger(__name__)
router = APIRouter(prefix="/api/vision", tags=["vision"])
IMAGE_TYPES = {"image/jpeg", "image/png", "image/webp"}


def describe(image: bytes, content_type: str, note: str) -> dict:
    llm = get_llm()
    if not hasattr(llm, "json_vision"):
        raise LLMUnavailable("vision not supported by this LLM")
    url = f"data:{content_type};base64,{base64.b64encode(image).decode()}"
    text = f"Technician's note: {note}" if note else "No note from the technician."
    res = llm.json_vision(prompts.VISION, text, url)  # type: ignore[attr-defined]
    return {**res.data, "provider": res.provider}


def to_question(v: dict, note: str) -> str:
    """Turn the photo description into a question the normal pipeline understands."""
    parts = [note] if note else []
    parts.append(f"[Photo] {v.get('what_i_see', '')}")
    if v.get("issues"):
        parts.append("Visible issues: " + "; ".join(map(str, v["issues"])))
    if v.get("english_query"):
        parts.append(f"What should I check or fix? ({v['english_query']})")
    return "\n".join(p for p in parts if p)


@router.post("/diagnose")
async def diagnose(
    file: UploadFile = File(...),
    note: str = Form(""),
    machine_id: int | None = Form(None),
    session_id: str = Form("anon"),
    db: Session = Depends(get_db),
) -> dict:
    s = get_settings()
    image = await file.read()
    ctype = (file.content_type or "").lower()
    if ctype not in IMAGE_TYPES:
        raise ApiError(422, "BAD_IMAGE", "Please send a JPG, PNG or WebP photo.")
    if not image or len(image) > s.max_upload_mb * 1024 * 1024:
        raise ApiError(413, "TOO_LARGE", f"Photo must be under {s.max_upload_mb} MB.")
    note = note.strip()[:500]
    try:
        vision = describe(image, ctype, note)
    except LLMUnavailable as exc:
        raise ApiError(
            503, "VISION_UNAVAILABLE", "Photo check is not available right now. Please describe the problem in words."
        ) from exc
    if vision.get("is_equipment") is False:
        raise ApiError(
            422,
            "NOT_EQUIPMENT",
            "This photo does not look like a machine or part. Please take a closer photo of the equipment.",
            {"what_i_see": vision.get("what_i_see")},
        )
    lang = detect_language(note) if note else "en"
    out = answer(db, to_question(vision, note), machine_id, language=lang)
    db.add(m.ChatLog(session_id=session_id[:64], role="user", message=f"[photo] {note}"[:1000], language=lang))
    db.commit()
    keep = ("what_i_see", "equipment", "nameplate", "issues", "component_guess", "confidence", "provider")
    return {"vision": {k: vision.get(k) for k in keep}, "answer": out}
