"""/api/chat: the technician assistant."""

from __future__ import annotations

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.agent.pipeline import answer
from app.db import models as m
from app.db.session import get_db

router = APIRouter(prefix="/api/chat", tags=["chat"])


class ChatIn(BaseModel):
    message: str = Field(min_length=1, max_length=1000)
    machine_id: int | None = None
    session_id: str = Field("anon", max_length=64)
    input_mode: str = Field("text", pattern="^(text|voice)$")


@router.post("")
def chat(body: ChatIn, db: Session = Depends(get_db)) -> dict:
    msg = body.message.strip()
    out = answer(db, msg, body.machine_id)
    db.add(m.ChatLog(session_id=body.session_id, role="user", message=msg, language=out["language"]))
    db.add(
        m.ChatLog(
            session_id=body.session_id,
            role="assistant",
            message=out["answer"],
            language=out["language"],
            provider=out["provider"],
            latency_ms=out["latency_ms"],
        )
    )
    db.commit()
    return out
