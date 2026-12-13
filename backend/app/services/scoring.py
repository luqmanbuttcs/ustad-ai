"""Scores machines from the database and records status transitions."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta

import pandas as pd
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db import models as m
from app.ml.features import build_features
from app.ml.predict import Predictor, Score

WINDOW = timedelta(hours=48)


@dataclass
class Transition:
    machine_id: int
    previous: str | None
    current: str
    prediction_id: int


def _frames(db: Session, start: datetime, end: datetime, machine_ids: list[int] | None = None):
    """DataFrames in Azure column names for telemetry in (start, end] plus all events <= end."""
    tq = select(
        m.Telemetry.ts.label("datetime"),
        m.Telemetry.machine_id.label("machineID"),
        m.Telemetry.volt,
        m.Telemetry.rotate,
        m.Telemetry.pressure,
        m.Telemetry.vibration,
    ).where(m.Telemetry.ts > start, m.Telemetry.ts <= end)
    eq = select(
        m.ErrorLog.ts.label("datetime"),
        m.ErrorLog.machine_id.label("machineID"),
        m.ErrorLog.error_code.label("errorID"),
    ).where(m.ErrorLog.ts <= end, m.ErrorLog.ts > start)
    mq = select(
        m.Maintenance.ts.label("datetime"),
        m.Maintenance.machine_id.label("machineID"),
        m.Maintenance.component.label("comp"),
    ).where(m.Maintenance.ts <= end)
    if machine_ids is not None:
        tq, eq, mq = (
            q.where(c.in_(machine_ids))
            for q, c in ((tq, m.Telemetry.machine_id), (eq, m.ErrorLog.machine_id), (mq, m.Maintenance.machine_id))
        )
    conn = db.connection()
    tel = pd.read_sql(tq, conn, parse_dates=["datetime"])
    err = pd.read_sql(eq, conn, parse_dates=["datetime"])
    mnt = pd.read_sql(mq, conn, parse_dates=["datetime"])
    mach = pd.read_sql(select(m.Machine.id.label("machineID"), m.Machine.model, m.Machine.age), conn)
    return tel, err, mnt, mach


def _last_status(db: Session, machine_ids: list[int]) -> dict[int, str]:
    sub = (
        select(func.max(m.Prediction.id))
        .where(m.Prediction.machine_id.in_(machine_ids))
        .group_by(m.Prediction.machine_id)
    )
    rows = db.execute(select(m.Prediction.machine_id, m.Prediction.status).where(m.Prediction.id.in_(sub))).all()
    return {mid: st for mid, st in rows}


def _save(db: Session, scores: list[Score], source: str) -> list[Transition]:
    scores = sorted(scores, key=lambda s: (s.ts, s.machine_id))
    prev = _last_status(db, sorted({s.machine_id for s in scores}))
    transitions = []
    for s in scores:
        p = m.Prediction(
            machine_id=s.machine_id,
            ts=s.ts.to_pydatetime(),
            risk=s.risk,
            status=s.status,
            likely_component=s.likely_component,
            probs=s.probs,
            reasons=s.reasons,
            anomaly_score=s.anomaly_score,
            guardrail=s.guardrail,
            low_history=s.low_history,
            source=source,
        )
        db.add(p)
        before = prev.get(s.machine_id)
        if before != s.status:
            db.flush()
            transitions.append(Transition(s.machine_id, before, s.status, p.id))
        prev[s.machine_id] = s.status
    db.flush()
    return transitions


def score_range(
    db: Session, predictor: Predictor, start: datetime, end: datetime, source: str = "replay"
) -> list[Transition]:
    """Score every machine at every telemetry hour in (start, end]."""
    tel, err, mnt, mach = _frames(db, start - WINDOW, end)
    if tel.empty:
        return []
    feats = build_features(tel, err, mnt, mach)
    feats = feats[feats["datetime"] > pd.Timestamp(start)]
    return _save(db, predictor.score_features(feats), source)


def score_machines_at(
    db: Session, predictor: Predictor, at: dict[int, datetime], source: str = "judge"
) -> tuple[list[Score], list[Transition]]:
    """Score specific machines at specific times (used after telemetry uploads)."""
    lo, hi = min(at.values()), max(at.values())
    tel, err, mnt, mach = _frames(db, lo - WINDOW, hi, machine_ids=list(at))
    scores = predictor.score_at({k: pd.Timestamp(v) for k, v in at.items()}, tel, err, mnt, mach)
    return scores, _save(db, scores, source)
