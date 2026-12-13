"""App settings, read from the repo-root .env (see .env.example)."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[1]
ROOT_DIR = BACKEND_DIR.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=(ROOT_DIR / ".env", BACKEND_DIR / ".env"), extra="ignore")

    app_env: str = "dev"
    database_url: str = f"sqlite:///{BACKEND_DIR / 'ustad.db'}"
    public_base_url: str = "http://localhost:8000"
    sim_start: str = "2015-12-01T06:00:00"
    risk_yellow: float | None = None  # None -> tuned value from artifacts/metrics.json
    risk_red: float | None = None
    max_upload_mb: int = 5
    admin_token: str = ""
    pkr_per_downtime_hour: int = 500_000

    # LLM / voice (used from the RAG phase on)
    groq_api_key: str = ""
    groq_base_url: str = "https://api.groq.com/openai/v1"
    groq_chat_model: str = "openai/gpt-oss-120b"
    groq_whisper_model: str = "whisper-large-v3"
    gemini_api_key: str = ""
    gemini_base_url: str = "https://generativelanguage.googleapis.com/v1beta/openai/"
    gemini_chat_model: str = "gemini-3.6-flash"
    groq_vision_model: str = "qwen/qwen3.8-27b"  # photo diagnosis; Gemini chat model is the fallback
    llm_timeout_seconds: int = 20

    # alerts (Level 3)
    resend_api_key: str = ""
    alert_email_to: str = ""
    alert_email_from: str = "UstadAI <onboarding@resend.dev>"  # Resend test sender: only to your own email
    callmebot_phone: str = ""
    callmebot_api_key: str = ""
    alert_cooldown_hours: int = 6

    @property
    def is_prod(self) -> bool:
        return self.app_env == "prod"


@lru_cache
def get_settings() -> Settings:
    return Settings()
