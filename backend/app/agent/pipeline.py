"""The assistant: planner LLM -> tools -> composer LLM (2 LLM calls per question).

If both LLM providers fail, it still answers with the most relevant manual pages
(retrieval-only fallback), so the demo never shows a blank error.
"""

from __future__ import annotations

import json
import logging
import re
import time

from sqlalchemy.orm import Session

from app.agent import prompts
from app.agent.language import LANGUAGE_NAMES, detect_language
from app.agent.llm import LLMUnavailable, get_llm
from app.agent.tools import get_machine_health, guess_manual_kind, search_history, search_manual
from app.ml.constants import COMPONENT_NAMES
from app.services.sim_clock import get_now

log = logging.getLogger(__name__)

FALLBACK_TEXT = {
    "en": "The AI is busy right now, so here are the most relevant manual pages for your problem.",
    "roman_ur": "AI abhi masroof hai. Aap ke masle ke liye manual ke yeh safhat dekhein.",
    "ur": "اے آئی ابھی مصروف ہے۔ آپ کے مسئلے کے لیے مینول کے یہ صفحات دیکھیں۔",
}
NOT_FOUND_TEXT = {
    "en": "I could not find this in the machine manuals. Please ask your supervisor or a senior technician.",
    "roman_ur": "Yeh maloomat manual mein nahi mili. Apne supervisor ya senior technician se rabta karein.",
    "ur": "یہ معلومات مینول میں نہیں ملی۔ اپنے سپروائزر یا سینئر ٹیکنیشن سے رابطہ کریں۔",
}
SAFETY_TEXT = {
    "en": "Switch off and lock out the machine (LOTO) before you touch it.",
    "roman_ur": "Kaam se pehle machine band karein aur lockout/tagout (LOTO) lagayein.",
    "ur": "کام سے پہلے مشین بند کریں اور لاک آؤٹ/ٹیگ آؤٹ لگائیں۔",
}
_MACHINE_RE = re.compile(r"\b(?:m|machine|mashine|masheen|مشین)[\s\-#]*0*(\d{1,4})\b", re.I)


def _guess_machine(text: str) -> int | None:
    mt = _MACHINE_RE.search(text)
    return int(mt.group(1)) if mt else None


def _priority(health: dict | None) -> str:
    if not health:
        return "P3"
    return {"red": "P1", "yellow": "P2"}.get(health.get("status", ""), "P3")


def answer(db: Session, message: str, machine_id: int | None = None, language: str | None = None) -> dict:
    t0 = time.time()
    lang = language or detect_language(message)
    llm = get_llm()
    provider = "fallback"

    # 1) planner: translate + extract (falls back to the raw message)
    plan = {
        "english_query": message,
        "machine_id": None,
        "component_guess": None,
        "manual_kind": None,
        "intent": "troubleshoot",
    }
    try:
        res = llm.json_chat(prompts.PLANNER, message, temperature=0.0)
        plan.update({k: v for k, v in res.data.items() if v not in (None, "")})
        provider = res.provider
    except LLMUnavailable:
        log.warning("planner unavailable; using raw message")
    mid = (
        machine_id
        or (plan.get("machine_id") if isinstance(plan.get("machine_id"), int) else None)
        or _guess_machine(message)
    )

    # 2) tools
    health = get_machine_health(db, mid) if mid else None
    if health is None:
        mid = None
    comp = plan.get("component_guess") if plan.get("component_guess") in COMPONENT_NAMES else None
    if comp is None and health and health.get("likely_component"):
        comp = health["likely_component"]
    kind = plan.get("manual_kind") if plan.get("manual_kind") in ("motor", "pump", "compressor") else None
    if kind is None:  # planner unsure or offline: route by the words in the question
        kind = guess_manual_kind(message, str(plan.get("english_query") or ""))
    hits, found = search_manual(str(plan.get("english_query") or message), kind=kind)
    history = search_history(db, get_now(db), mid, comp) if (mid or comp) else {"refs": [], "fleet": None, "fixes": []}
    if kind == "compressor":  # team notes are about motor/pump parts; on another machine they don't fit a compressor question
        history["fixes"] = [f for f in history["fixes"] if f.get("machine_id") == mid]

    suggested = None
    if mid:
        suggested = {
            "machine_id": mid,
            "component": comp,
            "priority": _priority(health),
            "problem": str(plan.get("english_query") or message)[:300],
        }

    base = {
        "language": lang,
        "health": health,
        "history_refs": history["refs"],
        "fleet": history["fleet"],
        "team_fixes": history["fixes"],
        "suggested_work_order": suggested,
        "plan": {"english_query": plan.get("english_query"), "component_guess": comp, "intent": plan.get("intent")},
    }

    def citations(pages: set[tuple[str, int]] | None = None) -> list[dict]:
        out, seen = [], set()
        for h in hits:
            if (h["manual"], h["page"]) in seen:
                continue  # two chunks from the same page -> one chip
            if pages is None or (h["manual"], h["page"]) in pages or ("*", h["page"]) in pages:
                seen.add((h["manual"], h["page"]))
                out.append({k: h[k] for k in ("manual", "page", "printed_page", "snippet", "score")})
        return out

    # 3) composer
    if hits and found:
        context = {
            "manual_excerpts": [{"manual": h["manual"], "page": h["page"], "text": h["text"]} for h in hits],
            "machine_health": health,
            "repair_history": history["refs"],
            "fleet_history": history["fleet"],
            "team_fix_log": history["fixes"],
        }
        user = f"TECHNICIAN MESSAGE:\n{message}\n\nCONTEXT:\n{json.dumps(context, ensure_ascii=False, default=str)}"
        try:
            res = llm.json_chat(prompts.COMPOSER.format(language=LANGUAGE_NAMES[lang]), user, temperature=0.2)
            provider = res.provider
            d = res.data
            cited = {
                (str(c.get("manual", "*")), int(c["page"]))
                for c in d.get("cited_pages", [])
                if isinstance(c, dict) and str(c.get("page", "")).isdigit()
            }
            cited |= {("*", p) for _, p in cited}
            valid = citations(cited) or citations()[:2]  # never show a page we did not retrieve
            return {
                **base,
                "answer": str(d.get("answer", "")),
                "safety_warning": str(d.get("safety_warning") or "") or None,
                "steps": [str(s) for s in d.get("steps", [])][:8],
                "history_note": str(d.get("history_note") or "") or None,
                "spoken": str(d.get("spoken") or "") or None,
                "citations": valid if d.get("found", True) else [],
                "found": bool(d.get("found", True)),
                "provider": provider,
                "latency_ms": int((time.time() - t0) * 1000),
            }
        except LLMUnavailable:
            provider = "fallback"

    if hits and found:  # retrieval-only fallback
        return {
            **base,
            "answer": FALLBACK_TEXT[lang],
            "safety_warning": SAFETY_TEXT[lang],
            "steps": [],
            "history_note": None,
            "spoken": None,
            "citations": citations(),
            "found": True,
            "provider": "fallback",
            "latency_ms": int((time.time() - t0) * 1000),
        }
    return {
        **base,
        "answer": NOT_FOUND_TEXT[lang],
        "safety_warning": None,
        "steps": [],
        "history_note": None,
        "spoken": None,
        "citations": [],
        "found": False,
        "provider": provider,
        "latency_ms": int((time.time() - t0) * 1000),
    }
