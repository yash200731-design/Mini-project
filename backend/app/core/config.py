from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

# Resolve backend/.env regardless of which directory Uvicorn is started from
BACKEND_DIR = Path(__file__).resolve().parent.parent.parent


class Settings(BaseSettings):
    """Application settings loaded from backend/.env (never hardcoded)."""

    app_name: str = "ProjectMentorAI"
    debug: bool = True
    supabase_url: str = ""
    supabase_publishable_key: str = ""
    supabase_secret_key: str = ""
    storage_bucket: str = "project-documents"
    frontend_url: str = "http://localhost:5173"

    model_config = SettingsConfigDict(
        env_file=str(BACKEND_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    def is_supabase_configured(self) -> bool:
        """Return True if Supabase URL and publishable key are configured."""
        return bool(
            self.supabase_url.strip() and self.supabase_publishable_key.strip()
        )


settings = Settings()
