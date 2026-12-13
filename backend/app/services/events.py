"""What happens when a machine changes status. Level 3 adds work orders + alerts here."""

from __future__ import annotations

from sqlalchemy.orm import Session

from app.services.scoring import Transition


def handle_transitions(db: Session, transitions: list[Transition]) -> dict:
    """Return {"work_orders_created": [...], "alerts_sent": [...]} (filled in Level 3)."""
    return {"work_orders_created": [], "alerts_sent": []}
