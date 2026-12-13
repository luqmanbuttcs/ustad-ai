"""The simulated plant clock. The dataset is from 2015, so the demo replays it."""

from __future__ import annotations

from datetime import datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db.models import SimState, Telemetry


def get_now(db: Session) -> datetime:
    return db.get(SimState, 1).sim_now


def set_now(db: Session, t: datetime) -> None:
    db.get(SimState, 1).sim_now = t


def data_bounds(db: Session) -> tuple[datetime, datetime]:
    lo, hi = db.execute(
        select(func.min(Telemetry.ts), func.max(Telemetry.ts)).where(Telemetry.source == "dataset")
    ).one()
    return lo + timedelta(hours=48), hi
