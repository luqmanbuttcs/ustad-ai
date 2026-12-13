"""Cut the telemetry used by the live demo into a small committed parquet file.

Run from backend/:  python -m scripts.build_demo_slice
Keeps telemetry from SIM_START - 3 days to the end of the dataset (test period, unseen
by training), so the dashboard replays real data the model never trained on.
"""

from __future__ import annotations

import os
from pathlib import Path

import pandas as pd

from app.ml.data import load_raw

ART_DIR = Path(__file__).resolve().parents[1] / "artifacts"
SIM_START = pd.Timestamp(os.getenv("SIM_START", "2015-12-01T06:00:00"))


def main() -> None:
    tel = load_raw()["telemetry"]
    cut = tel[tel["datetime"] >= SIM_START - pd.Timedelta("3D")].reset_index(drop=True)
    for c in ("volt", "rotate", "pressure", "vibration"):
        cut[c] = cut[c].astype("float32").round(3)
    cut["machineID"] = cut["machineID"].astype("int16")
    ART_DIR.mkdir(exist_ok=True)
    out = ART_DIR / "demo_slice.parquet"
    cut.to_parquet(out, index=False, compression="zstd")
    print(f"wrote {out} rows={len(cut)} size={out.stat().st_size / 1e6:.2f} MB")


if __name__ == "__main__":
    main()
