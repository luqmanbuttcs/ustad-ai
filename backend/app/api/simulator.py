"""/api/simulator: replay the 2015 data hour by hour."""

from __future__ import annotations

from datetime import timedelta

from fastapi import APIRouter, Depends, Header
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db.seed import reset_and_seed
from app.db.session import get_db
from app.errors import ApiError
from app.schemas import AdvanceIn, AdvanceOut, SimState
from app.services.events import handle_transitions
from app.services.scoring import score_range
from app.services.sim_clock import data_bounds, get_now, set_now
from app.state import get_predictor

router = APIRouter(prefix="/api/simulator", tags=["simulator"])


@router.get("", response_model=SimState)
def state(db: Session = Depends(get_db)):
    start, end = data_bounds(db)
    return SimState(sim_now=get_now(db), start=start, end=end)


@router.post("/advance", response_model=AdvanceOut)
def advance(body: AdvanceIn, db: Session = Depends(get_db)):
    start, end = data_bounds(db)
    now = get_now(db)
    new = min(now + timedelta(hours=body.hours), end)
    if new <= now:
        raise ApiError(409, "END_OF_DATA", "The replay has reached the end of the dataset. Reset to start again.")
    transitions = score_range(db, get_predictor(), now, new)
    set_now(db, new)
    effects = handle_transitions(db, transitions)
    db.commit()
    changed = [t.__dict__ for t in transitions if t.previous is not None]
    return AdvanceOut(sim_now=new, start=start, end=end, changed=changed, **effects)


@router.post("/reset", response_model=SimState)
def reset(x_admin_token: str = Header(""), db: Session = Depends(get_db)):
    token = get_settings().admin_token
    if not token or x_admin_token != token:
        raise ApiError(403, "FORBIDDEN", "Admin token required")
    reset_and_seed(db)
    from app.main import initial_scoring  # local import: main imports this module

    initial_scoring(db)
    return state(db)
