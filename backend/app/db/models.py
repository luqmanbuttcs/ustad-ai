"""Database tables (doc 06 §3)."""

from __future__ import annotations

from datetime import UTC, datetime

from sqlalchemy import JSON, Boolean, DateTime, Float, ForeignKey, Index, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.session import Base

SCHEMA_VERSION = 2  # 2: work order fix notes (team know-how)


def _utcnow() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


class Meta(Base):
    __tablename__ = "meta"
    key: Mapped[str] = mapped_column(String(50), primary_key=True)
    value: Mapped[str] = mapped_column(String(200))


class Machine(Base):
    __tablename__ = "machines"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    model: Mapped[str] = mapped_column(String(20))
    age: Mapped[int] = mapped_column(Integer)
    line: Mapped[str] = mapped_column(String(30))

    @property
    def display_name(self) -> str:
        return f"M-{self.id:03d}"


class Telemetry(Base):
    __tablename__ = "telemetry"
    __table_args__ = (UniqueConstraint("machine_id", "ts", name="uq_telemetry_machine_ts"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    machine_id: Mapped[int] = mapped_column(ForeignKey("machines.id"), index=True)
    ts: Mapped[datetime] = mapped_column(DateTime, index=True)
    volt: Mapped[float] = mapped_column(Float)
    rotate: Mapped[float] = mapped_column(Float)
    pressure: Mapped[float] = mapped_column(Float)
    vibration: Mapped[float] = mapped_column(Float)
    source: Mapped[str] = mapped_column(String(10), default="dataset")


class ErrorLog(Base):
    __tablename__ = "errors"
    __table_args__ = (Index("ix_errors_machine_ts", "machine_id", "ts"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    machine_id: Mapped[int] = mapped_column(ForeignKey("machines.id"))
    ts: Mapped[datetime] = mapped_column(DateTime)
    error_code: Mapped[str] = mapped_column(String(10))


class Maintenance(Base):
    __tablename__ = "maintenance"
    __table_args__ = (Index("ix_maint_machine_comp_ts", "machine_id", "component", "ts"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    machine_id: Mapped[int] = mapped_column(ForeignKey("machines.id"))
    ts: Mapped[datetime] = mapped_column(DateTime)
    component: Mapped[str] = mapped_column(String(10))


class Failure(Base):
    __tablename__ = "failures"
    __table_args__ = (Index("ix_failures_machine_ts", "machine_id", "ts"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    machine_id: Mapped[int] = mapped_column(ForeignKey("machines.id"))
    ts: Mapped[datetime] = mapped_column(DateTime)
    component: Mapped[str] = mapped_column(String(10))


class Prediction(Base):
    __tablename__ = "predictions"
    __table_args__ = (Index("ix_pred_machine_ts", "machine_id", "ts"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    machine_id: Mapped[int] = mapped_column(ForeignKey("machines.id"))
    ts: Mapped[datetime] = mapped_column(DateTime)
    risk: Mapped[float] = mapped_column(Float)
    status: Mapped[str] = mapped_column(String(10))
    likely_component: Mapped[str | None] = mapped_column(String(10), nullable=True)
    probs: Mapped[dict] = mapped_column(JSON)
    reasons: Mapped[list] = mapped_column(JSON)
    anomaly_score: Mapped[float] = mapped_column(Float)
    guardrail: Mapped[str | None] = mapped_column(String(20), nullable=True)
    low_history: Mapped[bool] = mapped_column(Boolean, default=False)
    source: Mapped[str] = mapped_column(String(10), default="replay")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)


class Technician(Base):
    __tablename__ = "technicians"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(50))
    skill: Mapped[str] = mapped_column(String(20))  # electrical | mechanical | pump
    shift: Mapped[str] = mapped_column(String(10))  # day | night
    phone: Mapped[str | None] = mapped_column(String(20), nullable=True)
    active: Mapped[bool] = mapped_column(Boolean, default=True)


class WorkOrder(Base):
    __tablename__ = "work_orders"
    __table_args__ = (Index("ix_wo_machine_comp_status", "machine_id", "component", "status"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    machine_id: Mapped[int] = mapped_column(ForeignKey("machines.id"))
    component: Mapped[str | None] = mapped_column(String(10), nullable=True)
    problem: Mapped[str] = mapped_column(Text)
    priority: Mapped[str] = mapped_column(String(3))  # P1 | P2 | P3
    status: Mapped[str] = mapped_column(String(15), default="open", index=True)  # open | in_progress | done
    steps: Mapped[list] = mapped_column(JSON, default=list)
    citations: Mapped[list] = mapped_column(JSON, default=list)
    assignee_id: Mapped[int | None] = mapped_column(ForeignKey("technicians.id"), nullable=True)
    source: Mapped[str] = mapped_column(String(15))  # auto_alert | chat | manual | history
    prediction_id: Mapped[int | None] = mapped_column(ForeignKey("predictions.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime)  # sim time
    updated_at: Mapped[datetime] = mapped_column(DateTime)
    closed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    # filled in by the technician when closing: what was really wrong and what fixed it
    root_cause: Mapped[str | None] = mapped_column(String(200), nullable=True)
    fix_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    parts_used: Mapped[str | None] = mapped_column(String(200), nullable=True)
    assignee: Mapped[Technician | None] = relationship(lazy="joined")

    @property
    def code(self) -> str:
        return f"WO-{self.id:04d}"


class Alert(Base):
    __tablename__ = "alerts"
    __table_args__ = (Index("ix_alerts_machine_created", "machine_id", "created_at"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    machine_id: Mapped[int] = mapped_column(ForeignKey("machines.id"))
    work_order_id: Mapped[int | None] = mapped_column(ForeignKey("work_orders.id"), nullable=True)
    channel: Mapped[str] = mapped_column(String(10))  # email | whatsapp | log
    message: Mapped[str] = mapped_column(Text)
    delivered: Mapped[bool] = mapped_column(Boolean, default=False)
    error: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime)  # sim time


class ChatLog(Base):
    __tablename__ = "chat_logs"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    session_id: Mapped[str] = mapped_column(String(64), index=True)
    role: Mapped[str] = mapped_column(String(10))
    message: Mapped[str] = mapped_column(Text)
    language: Mapped[str | None] = mapped_column(String(10), nullable=True)
    provider: Mapped[str | None] = mapped_column(String(10), nullable=True)
    latency_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)


class SimState(Base):
    __tablename__ = "sim_state"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    sim_now: Mapped[datetime] = mapped_column(DateTime)
