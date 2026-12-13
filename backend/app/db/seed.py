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

# Example fix notes on REAL failures from the dataset (machine, date, part), written the way
# technicians write in the register. They show the team-know-how loop on day one; every work order
# closed in the app with notes is added to the same log. Marked source="history".
PAST_FIXES = [
    # (machine, failure date, component, technician, root cause, fix notes, parts)
    (
        16,
        "2015-11-28 06:00",
        "comp2",
        "Bilal",
        "Worn coupling element and 0.4 mm misalignment",
        "Coupling ka rubber spider phata hua tha. Naya spider lagaya, dial gauge se alignment 0.05 mm tak ki, "
        "foundation bolts tight kiye. Speed wapas 1480 rpm.",
        "Coupling spider",
    ),
    (
        29,
        "2015-11-28 06:00",
        "comp2",
        "Usman",
        "Missing shim under motor foot (soft foot)",
        "Motor base ke neeche shim missing tha, rotor rub kar raha tha. Shims lagaye, re-align kiya, vibration normal.",
        "Shim set",
    ),
    (
        68,
        "2015-11-28 06:00",
        "comp1",
        "Imran",
        "Loose, burnt cable lug on one phase",
        "One phase was 198 V. Terminal box lug loose and burnt. Replaced lug, cleaned terminals, "
        "insulation test 120 MOhm OK.",
        "Cable lug 35 mm2",
    ),
    (
        40,
        "2015-11-30 06:00",
        "comp1",
        "Naveed",
        "Cooling fan cover choked with cotton fluff",
        "Fan cowl par cotton ki tah jami hui thi, motor garam ho rahi thi. Air blow se saaf kiya, "
        "temperature 15 C kam. Weekly cleaning list mein daal diya.",
        None,
    ),
    (
        76,
        "2015-11-29 06:00",
        "comp3",
        "Asif",
        "Pump ran dry at night (low tank level), seal burnt",
        "Mechanical seal leak. Raat ko tank level kam tha aur pump dry chala. Seal badla, "
        "low-level float switch theek kiya.",
        "Mechanical seal",
    ),
    (
        83,
        "2015-11-27 06:00",
        "comp4",
        "Usman",
        "Bearing grease contaminated with dust",
        "Bearing se awaaz aa rahi thi, grease mein mitti mili hui thi. Bearing 6309 badla, "
        "manual ke mutabiq grease bhari, seal cover lagaya.",
        "Bearing 6309",
    ),
]


def _seed_past_fixes(db: Session) -> None:
    from datetime import timedelta

    from app.services.workorders import PLAYBOOK

    techs = {t.name: t.id for t in db.scalars(select(m.Technician)).all()}
    for mid, when, comp, tech, cause, notes, parts in PAST_FIXES:
        failed = pd.Timestamp(when).to_pydatetime()
        db.add(
            m.WorkOrder(
                machine_id=mid,
                component=comp,
                problem=f"{comp} failure on M-{mid:03d}",
                priority="P1",
                status="done",
                steps=list(PLAYBOOK[comp][1]),
                citations=[],
                assignee_id=techs.get(tech),
                source="history",
                created_at=failed - timedelta(hours=2),
                updated_at=failed + timedelta(hours=5),
                closed_at=failed + timedelta(hours=5),
                root_cause=cause,
                fix_notes=notes,
                parts_used=parts,
            )
        )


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
    db.flush()
    _seed_past_fixes(db)
    db.add(m.SimState(id=1, sim_now=pd.Timestamp(get_settings().sim_start).to_pydatetime()))
    db.add(m.Meta(key="schema_version", value=str(m.SCHEMA_VERSION)))
    db.commit()
    log.info("seeded: %d machines, %d telemetry rows", len(machines), len(tel))
