"""Validate and normalise sensor rows from judges (CSV, JSON or the form)."""

from __future__ import annotations

import io

import pandas as pd

from app.ml.constants import SENSORS

RANGES = {"volt": (0.0, 400.0), "rotate": (0.0, 1000.0), "pressure": (0.0, 300.0), "vibration": (0.0, 150.0)}
ALIASES = {
    "machineid": "machineID",
    "machine_id": "machineID",
    "machine": "machineID",
    "datetime": "datetime",
    "timestamp": "datetime",
    "time": "datetime",
    "ts": "datetime",
}
REQUIRED = ["datetime", "machineID", *SENSORS]


class IngestError(ValueError):
    pass


def read_csv_bytes(data: bytes) -> pd.DataFrame:
    try:
        return pd.read_csv(io.BytesIO(data))
    except Exception as exc:  # pandas raises many types
        raise IngestError(f"Could not read CSV: {exc}") from exc


def normalise(df: pd.DataFrame, medians: dict[str, float]) -> tuple[pd.DataFrame, list[dict], list[dict]]:
    """Return (clean rows, rejected [{row, reason}], fixed [{row, field, action}])."""
    df = df.rename(columns=lambda c: ALIASES.get(str(c).strip().lower(), str(c).strip().lower()))
    missing = [c for c in REQUIRED if c not in df.columns]
    if missing:
        raise IngestError(f"Missing columns: {', '.join(missing)}. Expected: {', '.join(REQUIRED)}")
    df = df[REQUIRED].copy().reset_index(drop=True)
    rejected, fixed = [], []

    df["datetime"] = pd.to_datetime(df["datetime"], errors="coerce")
    df["machineID"] = pd.to_numeric(df["machineID"], errors="coerce")
    bad = df["datetime"].isna() | df["machineID"].isna() | (df["machineID"] < 1) | (df["machineID"] > 9999)
    for i in df.index[bad]:
        rejected.append({"row": int(i), "reason": "invalid datetime or machineID"})

    for s in SENSORS:
        df[s] = pd.to_numeric(df[s], errors="coerce")
        lo, hi = RANGES[s]
        for i in df.index[df[s].isna() & ~bad]:
            fixed.append({"row": int(i), "field": s, "action": "imputed_median"})
        df[s] = df[s].fillna(medians[s])
        out = (df[s] < lo) | (df[s] > hi)
        for i in df.index[out & ~bad]:
            fixed.append({"row": int(i), "field": s, "action": f"clipped_to_{lo:g}-{hi:g}"})
        df[s] = df[s].clip(lo, hi)

    clean = df[~bad].copy()
    clean["machineID"] = clean["machineID"].astype(int)
    clean["datetime"] = (
        clean["datetime"].dt.tz_localize(None) if clean["datetime"].dt.tz is not None else clean["datetime"]
    )
    clean = clean.drop_duplicates(["machineID", "datetime"], keep="last")
    return clean, rejected, fixed
