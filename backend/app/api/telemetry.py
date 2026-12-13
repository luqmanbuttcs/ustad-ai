"""/api/telemetry: judges' new sensor rows (JSON or CSV) are stored and scored at once."""

from __future__ import annotations

import pandas as pd
from fastapi import APIRouter, Depends, File, UploadFile
from sqlalchemy import delete, select, tuple_
from sqlalchemy.orm import Session

from app.api.deps import latest_predictions
from app.config import get_settings
from app.db import models as m
from app.db.session import get_db
from app.errors import ApiError
from app.ml.constants import SENSORS
from app.schemas import ScoreResult, TelemetryIn, TelemetryOut
from app.services.events import handle_transitions
from app.services.ingest import IngestError, normalise, read_csv_bytes
from app.services.scoring import score_machines_at
from app.state import get_predictor

router = APIRouter(prefix="/api/telemetry", tags=["telemetry"])


def _ingest(db: Session, df: pd.DataFrame, source: str) -> TelemetryOut:
    predictor = get_predictor()
    medians = {s: predictor.stats[s]["median"] for s in SENSORS}
    try:
        clean, rejected, fixed = normalise(df, medians)
    except IngestError as exc:
        raise ApiError(422, "BAD_ROWS", str(exc)) from exc
    if clean.empty:
        return TelemetryOut(
            accepted=0,
            rejected=rejected,
            fixed=fixed,
            results=[],
            transitions=[],
            work_orders_created=[],
            alerts_sent=[],
        )

    known = set(db.scalars(select(m.Machine.id)).all())
    median_age = 12
    for mid in sorted(set(clean["machineID"]) - known):
        db.add(m.Machine(id=int(mid), model="unknown", age=median_age, line="Utilities"))
    db.flush()

    keys = list(zip(clean["machineID"].astype(int), clean["datetime"].dt.to_pydatetime(), strict=True))
    for i in range(0, len(keys), 500):  # upsert: replace rows with the same (machine, ts)
        db.execute(delete(m.Telemetry).where(tuple_(m.Telemetry.machine_id, m.Telemetry.ts).in_(keys[i : i + 500])))
    db.execute(
        m.Telemetry.__table__.insert(),
        [
            {
                "machine_id": int(r.machineID),
                "ts": r.datetime.to_pydatetime(),
                "source": source,
                **{s: float(getattr(r, s)) for s in SENSORS},
            }
            for r in clean.itertuples()
        ],
    )
    db.flush()

    at = {int(k): pd.Timestamp(v).to_pydatetime() for k, v in clean.groupby("machineID")["datetime"].max().items()}
    prev = {k: p.status for k, p in latest_predictions(db, list(at)).items()}
    scores, transitions = score_machines_at(db, predictor, at, source=source)
    effects = handle_transitions(db, transitions)
    db.commit()
    results = [
        ScoreResult(
            machine_id=s.machine_id,
            display_name=f"M-{s.machine_id:03d}",
            scored_at=s.ts.to_pydatetime(),
            risk=s.risk,
            status=s.status,
            previous_status=prev.get(s.machine_id),
            likely_component=s.likely_component,
            component_name=s.component_name,
            low_history=s.low_history,
            reasons=s.reasons,
        )
        for s in scores
    ]
    return TelemetryOut(
        accepted=len(clean),
        rejected=rejected,
        fixed=fixed,
        results=results,
        transitions=[t.__dict__ for t in transitions if t.previous is not None],
        **effects,
    )


@router.post("", response_model=TelemetryOut)
def post_rows(body: TelemetryIn, db: Session = Depends(get_db)):
    df = pd.DataFrame([r.model_dump() for r in body.rows])
    return _ingest(db, df, "judge")


@router.post("/upload", response_model=TelemetryOut)
async def upload_csv(file: UploadFile = File(...), db: Session = Depends(get_db)):
    limit = get_settings().max_upload_mb * 1024 * 1024
    data = await file.read(limit + 1)
    if len(data) > limit:
        raise ApiError(413, "FILE_TOO_LARGE", f"File is larger than {get_settings().max_upload_mb} MB")
    if not (file.filename or "").lower().endswith(".csv"):
        raise ApiError(422, "NOT_CSV", "Please upload a .csv file")
    try:
        df = read_csv_bytes(data)
    except IngestError as exc:
        raise ApiError(422, "BAD_CSV", str(exc)) from exc
    if len(df) > 10_000:
        raise ApiError(413, "TOO_MANY_ROWS", "At most 10,000 rows per upload")
    return _ingest(db, df, "judge")
