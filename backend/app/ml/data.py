"""Loading the Azure Predictive Maintenance CSVs."""

from __future__ import annotations

from pathlib import Path

import pandas as pd

RAW_DIR = Path(__file__).resolve().parents[2] / "data" / "raw"


def load_raw(raw_dir: Path = RAW_DIR, with_telemetry: bool = True) -> dict[str, pd.DataFrame]:
    def read(name: str, dates: bool = True) -> pd.DataFrame:
        return pd.read_csv(raw_dir / name, parse_dates=["datetime"] if dates else None)

    out = {
        "errors": read("PdM_errors.csv"),
        "maintenance": read("PdM_maint.csv"),
        "failures": read("PdM_failures.csv"),
        "machines": read("PdM_machines.csv", dates=False),
    }
    if with_telemetry:
        out["telemetry"] = read("PdM_telemetry.csv")
    return out
