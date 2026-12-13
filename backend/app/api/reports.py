"""/api/reports: model accuracy (Level 3 adds plant KPIs)."""

from __future__ import annotations

from fastapi import APIRouter

from app.state import get_predictor

router = APIRouter(prefix="/api/reports", tags=["reports"])


@router.get("/model")
def model_report() -> dict:
    """Metrics written by `python -m app.ml.train` (artifacts/metrics.json)."""
    return get_predictor().metrics
