"""FastAPI entry point. Run from backend/:  uvicorn app.main:app --reload --port 8000"""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager
from datetime import timedelta
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app import errors
from app.api import chat, machines, reports, simulator, telemetry, vision, voice, work_orders
from app.config import BACKEND_DIR, get_settings
from app.db.seed import needs_seed, reset_and_seed
from app.db.session import Base, SessionLocal, engine
from app.rag.retriever import get_retriever
from app.services.events import handle_transitions
from app.services.scoring import score_range
from app.services.sim_clock import data_bounds, get_now
from app.state import get_predictor

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
log = logging.getLogger("ustad")
STATIC_DIR = BACKEND_DIR / "static"  # built React app (copied in by the Dockerfile)


def initial_scoring(db: Session) -> None:
    """Score the 24 h before sim start so the dashboard has a status and a risk trend."""
    now = get_now(db)
    transitions = score_range(db, get_predictor(), now - timedelta(hours=24), now, source="replay")
    handle_transitions(db, transitions, notify=False)  # machines already red get a work order, no email
    db.commit()


@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(engine)
    get_predictor()
    get_retriever()
    with SessionLocal() as db:
        if needs_seed(db):
            log.info("seeding database")
            reset_and_seed(db)
            initial_scoring(db)
        log.info("ready, sim_now=%s, data=%s", get_now(db), data_bounds(db))
    yield


app = FastAPI(title="UstadAI", version="0.1.0", lifespan=lifespan)
errors.install(app)
if not get_settings().is_prod:
    app.add_middleware(
        CORSMiddleware, allow_origins=["http://localhost:5173"], allow_methods=["*"], allow_headers=["*"]
    )

app.include_router(machines.router)
app.include_router(vision.router)
app.include_router(telemetry.router)
app.include_router(simulator.router)
app.include_router(reports.router)
app.include_router(chat.router)
app.include_router(work_orders.router)
app.include_router(voice.router)


@app.get("/api/health", tags=["health"])
def health():
    s = get_settings()
    with SessionLocal() as db:
        now = get_now(db)
    p = get_predictor()
    return {
        "status": "ok",
        "version": app.version,
        "sim_now": now,
        "model_loaded": p is not None,
        "thresholds": {"yellow": p.yellow, "red": p.red},
        "rag_loaded": get_retriever() is not None,
        "manuals": [t for t, _ in get_retriever().manuals] if get_retriever() else [],
        "llm": {"groq_configured": bool(s.groq_api_key), "gemini_configured": bool(s.gemini_api_key)},
        "alerts_configured": bool(s.resend_api_key and s.alert_email_to),
    }


if STATIC_DIR.exists():
    from fastapi.staticfiles import StaticFiles

    app.mount("/assets", StaticFiles(directory=STATIC_DIR / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str):
        f = STATIC_DIR / path
        if path and f.is_file() and Path(f).resolve().is_relative_to(STATIC_DIR.resolve()):
            return FileResponse(f)
        return FileResponse(STATIC_DIR / "index.html")
