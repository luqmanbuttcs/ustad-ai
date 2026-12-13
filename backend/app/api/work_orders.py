"""/api/work-orders, /api/technicians, /api/alerts."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import models as m
from app.db.session import get_db
from app.errors import ApiError
from app.ml.constants import COMPONENT_NAMES
from app.services import knowledge, workorders
from app.services.sim_clock import get_now

router = APIRouter(prefix="/api", tags=["work-orders"])
Priority = Literal["P1", "P2", "P3"]
Status = Literal["open", "in_progress", "done"]


class WorkOrderOut(BaseModel):
    id: int
    code: str
    machine_id: int
    display_name: str
    component: str | None
    component_name: str | None
    problem: str
    priority: str
    status: str
    steps: list[str]
    citations: list[dict]
    assignee_id: int | None
    assignee_name: str | None
    source: str
    created_at: datetime
    updated_at: datetime
    closed_at: datetime | None
    root_cause: str | None = None
    fix_notes: str | None = None
    parts_used: str | None = None


class WorkOrderIn(BaseModel):
    machine_id: int
    component: str | None = None
    problem: str = Field(min_length=3, max_length=500)
    priority: Priority = "P2"
    source: Literal["chat", "manual"] = "manual"
    steps: list[str] | None = None


class WorkOrderPatch(BaseModel):
    status: Status | None = None
    assignee_id: int | None = None
    # what the technician found and did; saved to the team know-how log
    root_cause: str | None = Field(default=None, max_length=200)
    fix_notes: str | None = Field(default=None, max_length=2000)
    parts_used: str | None = Field(default=None, max_length=200)


def out(wo: m.WorkOrder) -> WorkOrderOut:
    return WorkOrderOut(
        id=wo.id,
        code=wo.code,
        machine_id=wo.machine_id,
        display_name=f"M-{wo.machine_id:03d}",
        component=wo.component,
        component_name=COMPONENT_NAMES.get(wo.component or ""),
        problem=wo.problem,
        priority=wo.priority,
        status=wo.status,
        steps=wo.steps or [],
        citations=wo.citations or [],
        assignee_id=wo.assignee_id,
        assignee_name=wo.assignee.name if wo.assignee else None,
        source=wo.source,
        created_at=wo.created_at,
        updated_at=wo.updated_at,
        closed_at=wo.closed_at,
        root_cause=wo.root_cause,
        fix_notes=wo.fix_notes,
        parts_used=wo.parts_used,
    )


@router.get("/work-orders", response_model=list[WorkOrderOut])
def list_work_orders(status: Status | None = None, machine_id: int | None = None, db: Session = Depends(get_db)):
    q = select(m.WorkOrder)
    if status:
        q = q.where(m.WorkOrder.status == status)
    if machine_id:
        q = q.where(m.WorkOrder.machine_id == machine_id)
    rows = db.scalars(q.order_by(m.WorkOrder.status == "done", m.WorkOrder.priority, m.WorkOrder.id.desc())).all()
    return [out(w) for w in rows]


@router.post("/work-orders", response_model=WorkOrderOut, status_code=201)
def create_work_order(body: WorkOrderIn, db: Session = Depends(get_db)):
    if db.get(m.Machine, body.machine_id) is None:
        raise ApiError(404, "MACHINE_NOT_FOUND", f"Machine {body.machine_id} does not exist")
    if body.component and body.component not in COMPONENT_NAMES:
        raise ApiError(422, "BAD_COMPONENT", "component must be comp1..comp4")
    existing = workorders.open_order_for(db, body.machine_id)
    if existing and existing.component == body.component:
        raise ApiError(
            409, "ALREADY_OPEN", f"{existing.code} is already open for this machine", {"code": existing.code}
        )
    wo = workorders.create(
        db,
        machine_id=body.machine_id,
        component=body.component,
        problem=body.problem,
        priority=body.priority,
        source=body.source,
        at=get_now(db),
        steps=body.steps,
    )
    db.commit()
    return out(wo)


@router.patch("/work-orders/{wo_id}", response_model=WorkOrderOut)
def update_work_order(wo_id: int, body: WorkOrderPatch, db: Session = Depends(get_db)):
    wo = db.get(m.WorkOrder, wo_id)
    if wo is None:
        raise ApiError(404, "NOT_FOUND", "Work order not found")
    now = get_now(db)
    if body.assignee_id is not None:
        if db.get(m.Technician, body.assignee_id) is None:
            raise ApiError(404, "TECH_NOT_FOUND", "Technician not found")
        wo.assignee_id = body.assignee_id
        wo.updated_at = now
    for field in ("root_cause", "fix_notes", "parts_used"):
        val = getattr(body, field)
        if val is not None:
            setattr(wo, field, val.strip() or None)
            wo.updated_at = now
    if body.status:
        workorders.set_status(db, wo, body.status, now)
    db.commit()
    db.refresh(wo)
    return out(wo)


@router.get("/knowledge")
def knowledge_log(q: str = "", component: str | None = None, db: Session = Depends(get_db)) -> list[dict]:
    """Team know-how: closed work orders with the technician's fix notes, newest first."""
    return knowledge.search(db, q, component)


@router.get("/technicians")
def technicians(db: Session = Depends(get_db)) -> list[dict]:
    open_by = {}
    for w in db.scalars(select(m.WorkOrder).where(m.WorkOrder.status != "done")).all():
        open_by[w.assignee_id] = open_by.get(w.assignee_id, 0) + 1
    return [
        {"id": t.id, "name": t.name, "skill": t.skill, "shift": t.shift, "open_work_orders": open_by.get(t.id, 0)}
        for t in db.scalars(select(m.Technician).order_by(m.Technician.id)).all()
    ]


@router.get("/alerts")
def alerts(limit: int = 30, db: Session = Depends(get_db)) -> dict:
    s = get_settings()
    rows = db.scalars(select(m.Alert).order_by(m.Alert.id.desc()).limit(min(limit, 200))).all()
    return {
        "channels": {
            "email": bool(s.resend_api_key and s.alert_email_to),
            "whatsapp": bool(s.callmebot_phone and s.callmebot_api_key),
            "log": True,
        },
        "items": [
            {
                "id": a.id,
                "machine_id": a.machine_id,
                "work_order_id": a.work_order_id,
                "channel": a.channel,
                "delivered": a.delivered,
                "error": a.error,
                "message": a.message,
                "created_at": a.created_at,
            }
            for a in rows
        ],
    }


@router.get("/work-orders/kpis")
def kpis(db: Session = Depends(get_db)) -> dict:
    rows = db.scalars(select(m.WorkOrder).where(m.WorkOrder.source != "history")).all()
    done = [w for w in rows if w.status == "done" and w.closed_at]
    hours = [(w.closed_at - w.created_at).total_seconds() / 3600 for w in done]
    auto = [w for w in rows if w.source == "auto_alert"]
    # Each auto work order raised ~24 h before a breakdown: assume one avoided unplanned stop of 8 h.
    avoided_hours = len(auto) * 8
    return {
        "open": sum(w.status == "open" for w in rows),
        "in_progress": sum(w.status == "in_progress" for w in rows),
        "done": len(done),
        "p1_open": sum(w.priority == "P1" and w.status != "done" for w in rows),
        "auto_created": len(auto),
        "mean_hours_to_close": round(sum(hours) / len(hours), 1) if hours else None,
        "downtime_hours_avoided_est": avoided_hours,
        "pkr_saved_est": avoided_hours * get_settings().pkr_per_downtime_hour,
    }
