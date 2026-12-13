"""Alerts for new red machines: email (Resend), optional WhatsApp (CallMeBot), always an in-app log.

One digest message per scoring run (not one per machine), with a per-machine cooldown in sim time so
advancing the clock never floods an inbox. External sends are best-effort: failures are recorded on the
Alert row and never break the request.
"""

from __future__ import annotations

import html
import logging
from datetime import datetime, timedelta

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import models as m
from app.ml.constants import COMPONENT_NAMES

log = logging.getLogger(__name__)
TIMEOUT = 8.0


def _recently_alerted(db: Session, machine_id: int, at: datetime, hours: int) -> bool:
    since = at - timedelta(hours=hours)
    hit = db.scalars(
        select(m.Alert.id).where(
            m.Alert.machine_id == machine_id,
            m.Alert.channel != "log",
            m.Alert.delivered.is_(True),
            m.Alert.created_at > since,
            m.Alert.created_at <= at,
        )
    ).first()
    return hit is not None


def _lines(items: list[tuple[m.WorkOrder, m.Prediction]]) -> list[str]:
    out = []
    for wo, pred in items:
        part = COMPONENT_NAMES.get(wo.component or "", "unknown part")
        who = wo.assignee.name if getattr(wo, "assignee", None) else "unassigned"
        out.append(f"M-{wo.machine_id:03d}: {pred.risk:.0%} risk, {part}. {wo.code} → {who}")
    return out


def _send_email(subject: str, lines: list[str], link: str) -> None:
    s = get_settings()
    body = "".join(f"<li>{html.escape(x)}</li>" for x in lines)
    payload = {
        "from": s.alert_email_from,
        "to": [a.strip() for a in s.alert_email_to.split(",") if a.strip()],
        "subject": subject,
        "html": f"<h2>{html.escape(subject)}</h2><ul>{body}</ul><p><a href='{html.escape(link)}'>Open UstadAI</a></p>",
        "text": "\n".join([subject, *lines, link]),
    }
    r = httpx.post(
        "https://api.resend.com/emails",
        json=payload,
        headers={"Authorization": f"Bearer {s.resend_api_key}"},
        timeout=TIMEOUT,
    )
    if r.status_code >= 300:
        raise RuntimeError(f"Resend HTTP {r.status_code}: {r.text[:200]}")


def _send_whatsapp(text: str) -> None:
    s = get_settings()
    r = httpx.get(
        "https://api.callmebot.com/whatsapp.php",
        params={"phone": s.callmebot_phone, "text": text[:900], "apikey": s.callmebot_api_key},
        timeout=TIMEOUT,
    )
    if r.status_code >= 300:
        raise RuntimeError(f"CallMeBot HTTP {r.status_code}")


def notify_red(db: Session, items: list[tuple[m.WorkOrder, m.Prediction]], at: datetime) -> list[dict]:
    """Send one digest for new red machines. Returns [{channel, delivered, machines, error}]."""
    s = get_settings()
    fresh = [(wo, p) for wo, p in items if not _recently_alerted(db, wo.machine_id, at, s.alert_cooldown_hours)]
    if not fresh:
        return []
    lines = _lines(fresh)
    n = len(fresh)
    subject = f"UstadAI: {n} machine{'s' if n > 1 else ''} at high failure risk"
    link = f"{s.public_base_url.rstrip('/')}/work-orders"
    text = "\n".join([subject, *lines])

    channels: list[tuple[str, object]] = [("log", None)]
    if s.resend_api_key and s.alert_email_to:
        channels.append(("email", lambda: _send_email(subject, lines, link)))
    if s.callmebot_phone and s.callmebot_api_key:
        channels.append(("whatsapp", lambda: _send_whatsapp(f"{text}\n{link}")))

    results = []
    for channel, send in channels:
        ok, err = True, None
        if send is not None:
            try:
                send()
            except Exception as exc:  # network, bad key, provider down
                ok, err = False, str(exc)[:300]
                log.warning("alert.%s failed: %s", channel, err)
        for wo, _ in fresh:
            db.add(
                m.Alert(
                    machine_id=wo.machine_id,
                    work_order_id=wo.id,
                    channel=channel,
                    message=text,
                    delivered=ok,
                    error=err,
                    created_at=at,
                )
            )
        results.append(
            {"channel": channel, "delivered": ok, "machines": [wo.machine_id for wo, _ in fresh], "error": err}
        )
    db.flush()
    return results
