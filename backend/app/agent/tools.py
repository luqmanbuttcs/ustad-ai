"""Tools the assistant uses. Plain functions: deterministic, testable, no LLM inside."""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import latest_predictions
from app.db import models as m
from app.ml.constants import COMPONENT_NAMES
from app.rag.retriever import get_retriever


_PUMP_WORDS = ("pump", "pamp", "impeller", "cavitation", "priming", "پمپ")
_MOTOR_WORDS = ("motor", "moter", "winding", "موٹر")
_COMPRESSOR_WORDS = ("compressor", "kompressor", "compresser", "airend", "air end", "oil separator", "کمپریسر")


def guess_manual_kind(*texts: str) -> str | None:
    """'compressor', 'pump' or 'motor' when the question names only one kind of machine, else None (search all)."""
    t = " ".join(texts).lower()
    hits = [k for k, words in (("compressor", _COMPRESSOR_WORDS), ("pump", _PUMP_WORDS), ("motor", _MOTOR_WORDS)) if any(w in t for w in words)]
    if hits and hits[0] == "compressor":
        return "compressor"  # "compressor motor" questions belong to the compressor manual
    return hits[0] if len(hits) == 1 else None


def search_manual(query: str, kind: str | None = None, k: int = 4) -> tuple[list[dict], bool]:
    r = get_retriever()
    if r is None:
        return [], False
    hits, found = r.search(query, k=k, kind=kind)
    if not hits and kind:
        hits, found = r.search(query, k=k)
    return hits, found


def get_machine_health(db: Session, machine_id: int) -> dict | None:
    mach = db.get(m.Machine, machine_id)
    if mach is None:
        return None
    p = latest_predictions(db, [machine_id]).get(machine_id)
    if p is None:
        return {"machine": mach.display_name, "status": "unknown"}
    return {
        "machine": mach.display_name,
        "status": p.status,
        "risk": p.risk,
        "likely_component": p.likely_component,
        "component_name": COMPONENT_NAMES.get(p.likely_component or "", None),
        "reasons": [r["text"] for r in (p.reasons or [])],
        "scored_at": p.ts.isoformat(),
    }


def search_history(
    db: Session, before: datetime, machine_id: int | None = None, component: str | None = None, limit: int = 5
) -> dict:
    """Past repairs on this machine, plus how often the same part failed across the fleet."""
    refs: list[dict] = []
    if machine_id is not None:
        q = select(m.Maintenance).where(m.Maintenance.machine_id == machine_id, m.Maintenance.ts <= before)
        f = select(m.Failure).where(m.Failure.machine_id == machine_id, m.Failure.ts <= before)
        if component:
            q, f = q.where(m.Maintenance.component == component), f.where(m.Failure.component == component)
        failures = db.scalars(f.order_by(m.Failure.ts.desc()).limit(limit)).all()
        fail_keys = {(x.ts, x.component) for x in failures}
        for x in failures:
            refs.append(
                {
                    "date": x.ts.isoformat(),
                    "machine_id": machine_id,
                    "kind": "failure",
                    "component": x.component,
                    "detail": f"{x.component} ({COMPONENT_NAMES[x.component]}) failed and was replaced",
                }
            )
        for x in db.scalars(q.order_by(m.Maintenance.ts.desc()).limit(limit)).all():
            if (x.ts, x.component) in fail_keys:
                continue
            refs.append(
                {
                    "date": x.ts.isoformat(),
                    "machine_id": machine_id,
                    "kind": "maintenance",
                    "component": x.component,
                    "detail": f"{x.component} ({COMPONENT_NAMES[x.component]}) replaced (scheduled)",
                }
            )
        errs = db.scalars(
            select(m.ErrorLog)
            .where(m.ErrorLog.machine_id == machine_id, m.ErrorLog.ts <= before)
            .order_by(m.ErrorLog.ts.desc())
            .limit(3)
        ).all()
        for e in errs:
            refs.append(
                {
                    "date": e.ts.isoformat(),
                    "machine_id": machine_id,
                    "kind": "error",
                    "component": None,
                    "detail": f"Error code E{e.error_code[-1]}",
                }
            )
        refs.sort(key=lambda r: r["date"], reverse=True)
        refs = refs[:limit]

    fleet = None
    if component:
        n = db.scalar(select(func.count(m.Failure.id)).where(m.Failure.component == component, m.Failure.ts <= before))
        machines = db.scalar(
            select(func.count(func.distinct(m.Failure.machine_id))).where(
                m.Failure.component == component, m.Failure.ts <= before
            )
        )
        fleet = {
            "component": component,
            "component_name": COMPONENT_NAMES[component],
            "failures": n,
            "machines": machines,
        }
    from app.services.knowledge import find_fixes

    return {"refs": refs, "fleet": fleet, "fixes": find_fixes(db, before, machine_id, component)}
