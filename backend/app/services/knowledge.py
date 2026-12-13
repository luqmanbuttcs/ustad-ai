"""Team know-how: what technicians wrote when they closed a work order.

The brief's problem: "repairs depend on one or two senior technicians' memory; when they leave,
the knowledge leaves with them". Every closed work order with fix notes becomes searchable, and the
assistant and new work orders quote it ("Bilal fixed the same fault on M-016 by ...").
"""

from __future__ import annotations

import re
from datetime import datetime

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.db import models as m
from app.ml.constants import COMPONENT_NAMES

_WORD = re.compile(r"[\w؀-ۿ]{3,}")


def fix_dict(wo: m.WorkOrder) -> dict:
    return {
        "code": wo.code,
        "machine_id": wo.machine_id,
        "display_name": f"M-{wo.machine_id:03d}",
        "component": wo.component,
        "component_name": COMPONENT_NAMES.get(wo.component or ""),
        "technician": wo.assignee.name if wo.assignee else None,
        "date": (wo.closed_at or wo.updated_at).isoformat(),
        "problem": wo.problem,
        "root_cause": wo.root_cause,
        "fix_notes": wo.fix_notes,
        "parts_used": wo.parts_used,
    }


def _closed_with_notes(before: datetime | None):
    q = select(m.WorkOrder).where(
        m.WorkOrder.status == "done", m.WorkOrder.fix_notes.is_not(None), m.WorkOrder.fix_notes != ""
    )
    if before is not None:
        q = q.where(m.WorkOrder.closed_at <= before)
    return q.order_by(m.WorkOrder.closed_at.desc())


def find_fixes(
    db: Session, before: datetime | None, machine_id: int | None = None, component: str | None = None, limit: int = 3
) -> list[dict]:
    """Fixes on this machine first, then the same part on other machines (newest first)."""
    if machine_id is None and component is None:
        return []
    conds = []
    if machine_id is not None:
        conds.append(m.WorkOrder.machine_id == machine_id)
    if component:
        conds.append(m.WorkOrder.component == component)
    rows = db.scalars(_closed_with_notes(before).where(or_(*conds)).limit(20)).all()
    rows = sorted(rows, key=lambda w: (w.machine_id != machine_id, w.component != component))
    return [fix_dict(w) for w in rows[:limit]]


def search(db: Session, query: str = "", component: str | None = None, limit: int = 50) -> list[dict]:
    """Keyword search over the fix log (problem, root cause, notes, parts), any language."""
    q = _closed_with_notes(None)
    if component:
        q = q.where(m.WorkOrder.component == component)
    rows = db.scalars(q.limit(500)).all()
    words = [w.lower() for w in _WORD.findall(query or "")]
    if words:

        def score(w: m.WorkOrder) -> int:
            text = " ".join(filter(None, [w.problem, w.root_cause, w.fix_notes, w.parts_used])).lower()
            return sum(t in text for t in words)

        rows = [w for w in sorted(rows, key=score, reverse=True) if score(w) > 0]
    return [fix_dict(w) for w in rows[:limit]]


def team_tip(db: Session, component: str | None, before: datetime) -> str | None:
    """One line for a new work order: the latest proven fix for the same part."""
    if not component:
        return None
    fixes = find_fixes(db, before, None, component, limit=1)
    if not fixes:
        return None
    f = fixes[0]
    who = f["technician"] or "A technician"
    day = datetime.fromisoformat(f["date"]).strftime("%d %b")
    cause = f" Cause: {f['root_cause']}." if f["root_cause"] else ""
    return (
        f"Team tip ({f['code']}): {who} fixed the same part on {f['display_name']} on {day}.{cause}"
        f" Fix: {f['fix_notes']}"
    )
