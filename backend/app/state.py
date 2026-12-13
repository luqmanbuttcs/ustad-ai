"""Process-wide objects loaded once at startup."""

from __future__ import annotations

from app.config import get_settings
from app.ml.predict import Predictor

_predictor: Predictor | None = None


def get_predictor() -> Predictor:
    global _predictor
    if _predictor is None:
        s = get_settings()
        _predictor = Predictor(yellow=s.risk_yellow, red=s.risk_red)
    return _predictor
