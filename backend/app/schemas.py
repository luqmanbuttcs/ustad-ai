"""Request/response models (doc 06 §4)."""

from __future__ import annotations

from datetime import datetime

from pydantic import AliasChoices, BaseModel, Field


class Reason(BaseModel):
    feature: str
    text: str
    shap: float | None = None
    pct_change: float | None = None
    guardrail: bool | None = None


class MachineSummary(BaseModel):
    id: int
    display_name: str
    model: str
    age: int
    line: str
    status: str
    risk: float
    likely_component: str | None
    component_name: str | None
    top_reason: str | None
    reasons: list[Reason]
    low_history: bool
    open_work_order: str | None = None
    updated_at: datetime | None


class TelemetryPoint(BaseModel):
    ts: datetime
    volt: float
    rotate: float
    pressure: float
    vibration: float
    source: str


class RiskPoint(BaseModel):
    ts: datetime
    risk: float
    status: str


class HistoryRef(BaseModel):
    date: datetime
    machine_id: int
    kind: str  # maintenance | error | failure
    component: str | None = None
    detail: str


class MachineDetail(MachineSummary):
    normal_ranges: dict[str, dict[str, float]]
    history: list[HistoryRef]


class TelemetryRow(BaseModel):
    ts: datetime = Field(validation_alias=AliasChoices("datetime", "timestamp", "ts"))
    machine_id: int = Field(ge=1, le=9999, validation_alias=AliasChoices("machineID", "machine_id", "machineid"))
    volt: float | None = None
    rotate: float | None = None
    pressure: float | None = None
    vibration: float | None = None


class TelemetryIn(BaseModel):
    rows: list[TelemetryRow] = Field(min_length=1, max_length=10_000)


class ScoreResult(BaseModel):
    machine_id: int
    display_name: str
    scored_at: datetime
    risk: float
    status: str
    previous_status: str | None
    likely_component: str | None
    component_name: str | None
    low_history: bool
    reasons: list[Reason]


class TelemetryOut(BaseModel):
    accepted: int
    rejected: list[dict]
    fixed: list[dict]
    results: list[ScoreResult]
    transitions: list[dict]
    work_orders_created: list[dict]
    alerts_sent: list[dict]


class SimState(BaseModel):
    sim_now: datetime
    start: datetime
    end: datetime


class AdvanceIn(BaseModel):
    hours: int = Field(ge=1, le=72)


class AdvanceOut(SimState):
    changed: list[dict]
    work_orders_created: list[dict]
    alerts_sent: list[dict]
