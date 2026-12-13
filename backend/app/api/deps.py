"""Shared helpers for routers."""

from __future__ import annotations

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db import models as m
from app.ml.constants import COMPONENT_NAMES
from app.schemas import MachineSummary


def latest_predictions(db: Session, machine_ids: list[int] | None = None) -> dict[int, m.Prediction]:
    sub = select(func.max(m.Prediction.id)).group_by(m.Prediction.machine_id)
    if machine_ids is not None:
        sub = sub.where(m.Prediction.machine_id.in_(machine_ids))
    preds = db.scalars(select(m.Prediction).where(m.Prediction.id.in_(sub))).all()
    return {p.machine_id: p for p in preds}


def open_work_orders(db: Session) -> dict[int, str]:
    rows = db.scalars(select(m.WorkOrder).where(m.WorkOrder.status != "done").order_by(m.WorkOrder.id)).all()
    return {w.machine_id: w.code for w in rows}


def summary(machine: m.Machine, pred: m.Prediction | None, open_wo: str | None = None) -> MachineSummary:
    reasons = (pred.reasons or []) if pred else []
    comp = pred.likely_component if pred else None
    return MachineSummary(
        id=machine.id,
        display_name=machine.display_name,
        model=machine.model,
        age=machine.age,
        line=machine.line,
        status=pred.status if pred else "green",
        risk=pred.risk if pred else 0.0,
        likely_component=comp,
        component_name=COMPONENT_NAMES.get(comp) if comp else None,
        top_reason=reasons[0]["text"] if reasons else None,
        reasons=reasons,
        low_history=pred.low_history if pred else True,
        open_work_order=open_wo,
        updated_at=pred.ts if pred else None,
    )
