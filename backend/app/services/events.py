"""What happens when a machine changes status: red -> auto work order (P1) + alert digest."""

from __future__ import annotations

from sqlalchemy.orm import Session

from app.db import models as m
from app.services import alerts, workorders
from app.services.scoring import Transition
from app.services.sim_clock import get_now


def handle_transitions(db: Session, transitions: list[Transition], notify: bool = True) -> dict:
    """Create a work order for each machine that turned red and has none open, then alert once.

    notify=False (used at first start-up) creates the work orders but sends nothing.
    """
    at = get_now(db)
    created: list[tuple[m.WorkOrder, m.Prediction]] = []
    for t in transitions:
        if t.current != "red" or t.previous == "red":
            continue
        if workorders.open_order_for(db, t.machine_id):
            continue
        pred = db.get(m.Prediction, t.prediction_id)
        if pred is None:
            continue
        wo = workorders.create(
            db,
            machine_id=t.machine_id,
            component=pred.likely_component,
            problem=workorders.auto_problem(pred),
            priority="P1",
            source="auto_alert",
            at=pred.ts,
            prediction_id=pred.id,
        )
        created.append((wo, pred))
    sent = alerts.notify_red(db, created, at) if (created and notify) else []
    return {
        "work_orders_created": [
            {
                "code": wo.code,
                "machine_id": wo.machine_id,
                "component": wo.component,
                "assignee": wo.assignee and wo.assignee.name,
            }
            for wo, _ in created
        ],
        "alerts_sent": sent,
    }
