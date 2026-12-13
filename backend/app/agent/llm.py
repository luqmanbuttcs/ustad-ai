"""One door for every LLM call: Groq first, Gemini if Groq fails, then the caller's fallback.

Both providers expose an OpenAI-compatible API, so one SDK serves both.
"""

from __future__ import annotations

import json
import logging
import re
import time
from dataclasses import dataclass
from typing import Protocol

from app.config import get_settings

log = logging.getLogger(__name__)


class LLMUnavailable(RuntimeError):
    pass


@dataclass
class LLMResult:
    data: dict
    provider: str
    model: str
    latency_ms: int


class LLM(Protocol):
    def json_chat(self, system: str, user: str, temperature: float = 0.2) -> LLMResult: ...


def parse_json(text: str) -> dict:
    """Parse a JSON object even if the model wrapped it in ``` fences or added prose."""
    text = text.strip()
    m = re.search(r"\{.*\}", text, re.S)
    if not m:
        raise ValueError("no JSON object in model output")
    return json.loads(m.group(0))


class FailoverLLM:
    def __init__(self):
        from openai import OpenAI

        s = get_settings()
        self.providers: list[tuple[str, str, object]] = []
        if s.groq_api_key:
            self.providers.append(
                (
                    "groq",
                    s.groq_chat_model,
                    OpenAI(
                        api_key=s.groq_api_key, base_url=s.groq_base_url, timeout=s.llm_timeout_seconds, max_retries=0
                    ),
                )
            )
        if s.gemini_api_key:
            self.providers.append(
                (
                    "gemini",
                    s.gemini_chat_model,
                    OpenAI(
                        api_key=s.gemini_api_key,
                        base_url=s.gemini_base_url,
                        timeout=s.llm_timeout_seconds,
                        max_retries=0,
                    ),
                )
            )
        self.last_provider: str | None = None
        self.last_error: dict[str, str] = {}

    @property
    def configured(self) -> bool:
        return bool(self.providers)

    def json_chat(self, system: str, user: str, temperature: float = 0.2) -> LLMResult:
        for name, model, client in self.providers:
            t0 = time.time()
            try:
                kwargs = {"response_format": {"type": "json_object"}} if name == "groq" else {}
                resp = client.chat.completions.create(  # type: ignore[attr-defined]
                    model=model,
                    temperature=temperature,
                    messages=[{"role": "system", "content": system}, {"role": "user", "content": user}],
                    **kwargs,
                )
                data = parse_json(resp.choices[0].message.content or "")
                ms = int((time.time() - t0) * 1000)
                self.last_provider = name
                log.info("llm.done provider=%s model=%s latency_ms=%d", name, model, ms)
                return LLMResult(data, name, model, ms)
            except Exception as exc:  # rate limit, timeout, bad JSON... try the next provider
                self.last_error[name] = f"{type(exc).__name__}: {str(exc)[:200]}"
                log.warning("llm.failover provider=%s error=%s", name, self.last_error[name])
        raise LLMUnavailable("all LLM providers failed or none configured")

    def json_vision(self, system: str, text: str, image_data_url: str) -> LLMResult:
        """Same failover, with one image (data URL). Groq uses its vision model, Gemini its chat model."""
        vision_model = {"groq": get_settings().groq_vision_model}
        content = [{"type": "text", "text": text}, {"type": "image_url", "image_url": {"url": image_data_url}}]
        for name, model, client in self.providers:
            model = vision_model.get(name, model)
            t0 = time.time()
            try:
                kwargs = {"response_format": {"type": "json_object"}} if name == "groq" else {}
                resp = client.chat.completions.create(  # type: ignore[attr-defined]
                    model=model,
                    temperature=0.1,
                    messages=[{"role": "system", "content": system}, {"role": "user", "content": content}],
                    **kwargs,
                )
                data = parse_json(resp.choices[0].message.content or "")
                ms = int((time.time() - t0) * 1000)
                log.info("llm.vision provider=%s model=%s latency_ms=%d", name, model, ms)
                return LLMResult(data, name, model, ms)
            except Exception as exc:
                self.last_error[name] = f"{type(exc).__name__}: {str(exc)[:200]}"
                log.warning("llm.vision.failover provider=%s error=%s", name, self.last_error[name])
        raise LLMUnavailable("no vision provider available")


_llm: LLM | None = None


def get_llm() -> LLM:
    global _llm
    if _llm is None:
        _llm = FailoverLLM()
    return _llm


def set_llm(llm: LLM | None) -> None:
    """Tests inject a fake here."""
    global _llm
    _llm = llm
