"""/api/machines: dashboard grid and machine detail."""

from __future__ import annotations

from datetime import timedelta

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import latest_predictions, open_work_orders, summary
from app.db import models as m
from app.db.session import get_db
from app.errors import ApiError
from app.ml.constants import COMPONENT_NAMES, SENSORS
from app.schemas import HistoryRef, MachineDetail, MachineSummary, RiskPoint, TelemetryPoint
from app.services.sim_clock import get_now
from app.state import get_predictor

router = APIRouter(prefix="/api/machines", tags=["machines"])
STATUS_ORDER = {"red": 0, "yellow": 1, "green": 2}


@router.get("", response_model=list[MachineSummary])
def list_machines(
    status: str | None = Query(None, pattern="^(green|yellow|red)$"),
    line: str | None = None,
    q: str | None = None,
    db: Session = Depends(get_db),
):
    preds = latest_predictions(db)
    wos = open_work_orders(db)
    out = []
    for mach in db.scalars(select(m.Machine)).all():
        s = summary(mach, preds.get(mach.id), wos.get(mach.id))
        if status and s.status != status:
            continue
        if line and s.line.lower() != line.lower():
            continue
        if (
            q
            and q.lower().replace("m-", "").lstrip("0") not in str(mach.id)
            and q.lower() not in s.display_name.lower()
        ):
            continue
        out.append(s)
    out.sort(key=lambda s: (STATUS_ORDER[s.status], -s.risk, s.id))
    return out


def _machine(db: Session, machine_id: int) -> m.Machine:
    mach = db.get(m.Machine, machine_id)
    if mach is None:
        raise ApiError(404, "NOT_FOUND", f"Machine {machine_id} not found")
    return mach


def history_refs(
    db: Session, machine_id: int, before, limit: int = 10, component: str | None = None
) -> list[HistoryRef]:
    refs: list[HistoryRef] = []
    mq = select(m.Maintenance).where(m.Maintenance.machine_id == machine_id, m.Maintenance.ts <= before)
    fq = select(m.Failure).where(m.Failure.machine_id == machine_id, m.Failure.ts <= before)
    if component:
        mq, fq = mq.where(m.Maintenance.component == component), fq.where(m.Failure.component == component)
    for r in db.scalars(mq.order_by(m.Maintenance.ts.desc()).limit(limit)):
        refs.append(
            HistoryRef(
                date=r.ts,
                machine_id=machine_id,
                kind="maintenance",
                component=r.component,
                detail=f"{r.component} ({COMPONENT_NAMES[r.component]}) replaced",
            )
        )
    for r in db.scalars(fq.order_by(m.Failure.ts.desc()).limit(limit)):
        refs.append(
            HistoryRef(
                date=r.ts,
                machine_id=machine_id,
                kind="failure",
                component=r.component,
                detail=f"Failure: {r.component} ({COMPONENT_NAMES[r.component]})",
            )
        )
    if not component:
        eq = select(m.ErrorLog).where(m.ErrorLog.machine_id == machine_id, m.ErrorLog.ts <= before)
        for r in db.scalars(eq.order_by(m.ErrorLog.ts.desc()).limit(limit)):
            refs.append(HistoryRef(date=r.ts, machine_id=machine_id, kind="error", detail=f"Error E{r.error_code[-1]}"))
    refs.sort(key=lambda h: h.date, reverse=True)
    return refs[:limit]


@router.get("/{machine_id}", response_model=MachineDetail)
def get_machine(machine_id: int, db: Session = Depends(get_db)):
    mach = _machine(db, machine_id)
    pred = latest_predictions(db, [machine_id]).get(machine_id)
    wos = open_work_orders(db)
    stats = get_predictor().stats
    ranges = {
        s: {
            "normal": stats[s]["mean"],
            "low": stats[s]["mean"] - 4 * stats[s]["std_24h"],
            "high": stats[s]["mean"] + 4 * stats[s]["std_24h"],
        }
        for s in SENSORS
    }
    base = summary(mach, pred, wos.get(machine_id)).model_dump()
    before = max(get_now(db), pred.ts) if pred else get_now(db)
    return MachineDetail(**base, normal_ranges=ranges, history=history_refs(db, machine_id, before))


@router.get("/{machine_id}/telemetry", response_model=list[TelemetryPoint])
def get_telemetry(machine_id: int, hours: int = Query(48, ge=1, le=168), db: Session = Depends(get_db)):
    _machine(db, machine_id)
    pred = latest_predictions(db, [machine_id]).get(machine_id)
    end = max(get_now(db), pred.ts) if pred else get_now(db)
    rows = db.scalars(
        select(m.Telemetry)
        .where(
            m.Telemetry.machine_id == machine_id, m.Telemetry.ts > end - timedelta(hours=hours), m.Telemetry.ts <= end
        )
        .order_by(m.Telemetry.ts)
    ).all()
    return [
        TelemetryPoint(
            ts=r.ts, volt=r.volt, rotate=r.rotate, pressure=r.pressure, vibration=r.vibration, source=r.source
        )
        for r in rows
    ]


@router.get("/{machine_id}/risk-history", response_model=list[RiskPoint])
def risk_history(machine_id: int, days: int = Query(7, ge=1, le=31), db: Session = Depends(get_db)):
    _machine(db, machine_id)
    end = get_now(db)
    rows = db.scalars(
        select(m.Prediction)
        .where(m.Prediction.machine_id == machine_id, m.Prediction.ts > end - timedelta(days=days))
        .order_by(m.Prediction.ts, m.Prediction.id)
    ).all()
    return [RiskPoint(ts=r.ts, risk=r.risk, status=r.status) for r in rows]
