"""Build the demo database from the committed demo slice + small dataset CSVs."""

from __future__ import annotations

import logging
from pathlib import Path

import pandas as pd
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import BACKEND_DIR, get_settings
from app.db import models as m
from app.db.session import Base

log = logging.getLogger(__name__)
RAW = BACKEND_DIR / "data" / "raw"
ART = BACKEND_DIR / "artifacts"
LINES = ["Spinning", "Weaving", "Dyeing", "Utilities"]  # [Assumption] machine id % 4

TECHNICIANS = [
    ("Imran", "electrical", "day"),
    ("Bilal", "mechanical", "day"),
    ("Asif", "pump", "day"),
    ("Naveed", "electrical", "night"),
    ("Usman", "mechanical", "night"),
    ("Kashif", "pump", "night"),
]


def _bulk(db: Session, table, df: pd.DataFrame) -> None:
    if len(df):
        db.execute(table.__table__.insert(), df.to_dict("records"))


def needs_seed(db: Session) -> bool:
    ver = db.get(m.Meta, "schema_version")
    return ver is None or ver.value != str(m.SCHEMA_VERSION) or db.scalar(select(m.Machine.id).limit(1)) is None


def reset_and_seed(db: Session, raw_dir: Path = RAW, art_dir: Path = ART) -> None:
    engine = db.get_bind()
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)

    machines = pd.read_csv(raw_dir / "PdM_machines.csv").rename(columns={"machineID": "id"})
    machines["line"] = machines["id"].map(lambda i: LINES[i % 4])
    _bulk(db, m.Machine, machines[["id", "model", "age", "line"]])

    def events(name: str, col: str, new: str) -> pd.DataFrame:
        df = pd.read_csv(raw_dir / name, parse_dates=["datetime"])
        return df.rename(columns={"datetime": "ts", "machineID": "machine_id", col: new})

    _bulk(db, m.ErrorLog, events("PdM_errors.csv", "errorID", "error_code"))
    _bulk(db, m.Maintenance, events("PdM_maint.csv", "comp", "component"))
    _bulk(db, m.Failure, events("PdM_failures.csv", "failure", "component"))

    tel = pd.read_parquet(art_dir / "demo_slice.parquet").rename(columns={"datetime": "ts", "machineID": "machine_id"})
    tel = tel.astype({"machine_id": int, "volt": float, "rotate": float, "pressure": float, "vibration": float})
    tel["source"] = "dataset"
    tel["ts"] = tel["ts"].dt.to_pydatetime()
    _bulk(db, m.Telemetry, tel[["machine_id", "ts", "volt", "rotate", "pressure", "vibration", "source"]])

    for name, skill, shift in TECHNICIANS:
        db.add(m.Technician(name=name, skill=skill, shift=shift))
    db.add(m.SimState(id=1, sim_now=pd.Timestamp(get_settings().sim_start).to_pydatetime()))
    db.add(m.Meta(key="schema_version", value=str(m.SCHEMA_VERSION)))
    db.commit()
    log.info("seeded: %d machines, %d telemetry rows", len(machines), len(tel))
