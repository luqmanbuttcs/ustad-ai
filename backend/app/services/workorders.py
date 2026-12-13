"""Work orders: creation (auto on red, from chat, manual), technician assignment, status changes."""

from __future__ import annotations

import logging
from datetime import datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db import models as m
from app.ml.constants import COMPONENT_NAMES

log = logging.getLogger(__name__)

SKILL_FOR = {"comp1": "electrical", "comp2": "mechanical", "comp3": "pump", "comp4": "mechanical"}
STATUSES = ("open", "in_progress", "done")

# Manual search query and safe first steps per component. Deterministic (no LLM) so auto work
# orders are instant and identical on every run; the assistant gives the detailed, cited version.
PLAYBOOK = {
    "comp1": (
        "motor overheating insulation resistance supply voltage winding",
        [
            "Switch off and lock out / tag out (LOTO) the motor before any work.",
            "Measure supply voltage on all three phases and compare with the nameplate.",
            "Check terminal box connections for looseness or burn marks.",
            "Measure winding insulation resistance (megger test).",
            "Check the cooling fan and air inlet are clean and unblocked.",
        ],
    ),
    "comp2": (
        "coupling alignment shaft rotor speed vibration",
        [
            "Switch off and lock out / tag out (LOTO) the machine before any work.",
            "Check coupling alignment and the condition of the coupling element.",
            "Check foundation bolts and base for looseness.",
            "Turn the shaft by hand and check it rotates freely without rubbing.",
            "Compare running speed with the nameplate after restart.",
        ],
    ),
    "comp3": (
        "mechanical shaft seal leakage pump impeller pressure",
        [
            "Switch off, lock out / tag out (LOTO) and close the suction and discharge valves.",
            "Inspect the mechanical shaft seal area for leakage.",
            "Check inlet pressure and that the pump is not running dry or cavitating.",
            "Inspect the impeller for clogging or wear.",
            "Check discharge pressure against the duty point after restart.",
        ],
    ),
    "comp4": (
        "bearing lubrication grease interval vibration noise",
        [
            "Switch off and lock out / tag out (LOTO) the machine before any work.",
            "Listen for bearing noise and check bearing housing temperature.",
            "Relubricate bearings with the grease type and quantity from the manual.",
            "Check for excess grease or contamination at the bearing.",
            "Measure vibration after restart and compare with the alarm limit.",
        ],
    ),
}
GENERIC = (
    "abnormal operation inspection troubleshooting",
    [
        "Switch off and lock out / tag out (LOTO) the machine before any work.",
        "Inspect the machine for visible damage, leaks, noise or heat.",
        "Check the most recent sensor readings on the machine page.",
    ],
)


def on_shift(at: datetime) -> str:
    return "day" if 8 <= at.hour < 20 else "night"


def pick_technician(db: Session, component: str | None, at: datetime) -> m.Technician | None:
    """Right skill and on shift first, then right skill, then anyone; least busy wins."""
    techs = db.scalars(select(m.Technician).where(m.Technician.active.is_(True))).all()
    if not techs:
        return None
    load = dict(
        db.execute(
            select(m.WorkOrder.assignee_id, func.count())
            .where(m.WorkOrder.status != "done")
            .group_by(m.WorkOrder.assignee_id)
        ).all()
    )
    skill = SKILL_FOR.get(component or "")
    shift = on_shift(at)
    for pool in (
        [t for t in techs if t.skill == skill and t.shift == shift],
        [t for t in techs if t.skill == skill],
        [t for t in techs if t.shift == shift],
        techs,
    ):
        if pool:
            return min(pool, key=lambda t: (load.get(t.id, 0), t.id))
    return None


def _citations(component: str | None) -> list[dict]:
    from app.agent.tools import search_manual

    query = PLAYBOOK.get(component or "", GENERIC)[0]
    kind = "pump" if component == "comp3" else "motor" if component else None
    try:
        hits, found = search_manual(query, kind=kind, k=3)
    except Exception as exc:  # manuals missing: a work order without citations is still useful
        log.warning("work order citations unavailable: %s", exc)
        return []
    seen, out = set(), []
    for h in hits if found else []:
        if (h["manual"], h["page"]) not in seen:
            seen.add((h["manual"], h["page"]))
            out.append({"manual": h["manual"], "page": h["page"], "snippet": h["snippet"][:300]})
    return out


def open_order_for(db: Session, machine_id: int) -> m.WorkOrder | None:
    return db.scalars(
        select(m.WorkOrder)
        .where(m.WorkOrder.machine_id == machine_id, m.WorkOrder.status != "done")
        .order_by(m.WorkOrder.id.desc())
    ).first()


def create(
    db: Session,
    *,
    machine_id: int,
    component: str | None,
    problem: str,
    priority: str,
    source: str,
    at: datetime,
    prediction_id: int | None = None,
    steps: list[str] | None = None,
) -> m.WorkOrder:
    from app.services.knowledge import team_tip

    tech = pick_technician(db, component, at)
    steps = list(steps or PLAYBOOK.get(component or "", GENERIC)[1])
    tip = team_tip(db, component, at)
    if tip and source != "history":
        steps.append(tip)
    wo = m.WorkOrder(
        machine_id=machine_id,
        component=component,
        problem=problem,
        priority=priority,
        status="open",
        steps=steps,
        citations=_citations(component),
        assignee_id=tech.id if tech else None,
        source=source,
        prediction_id=prediction_id,
        created_at=at,
        updated_at=at,
    )
    db.add(wo)
    db.flush()
    log.info("work order %s machine=%s comp=%s assignee=%s", wo.code, machine_id, component, tech and tech.name)
    return wo


def auto_problem(pred: m.Prediction) -> str:
    comp = pred.likely_component
    part = COMPONENT_NAMES.get(comp or "", "unknown part")
    reason = (pred.reasons or [{}])[0].get("text") if pred.reasons else None
    text = f"Failure risk {pred.risk:.0%} within 24 h. Likely part: {part}."
    return f"{text} {reason}" if reason else text


def set_status(db: Session, wo: m.WorkOrder, status: str, at: datetime) -> m.WorkOrder:
    wo.status = status
    wo.updated_at = at
    wo.closed_at = at if status == "done" else None
    return wo
