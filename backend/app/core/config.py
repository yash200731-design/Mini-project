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

    # Gemini AI & RAG Pipeline
    gemini_api_key: str = ""
    gemini_embedding_model: str = "gemini-embedding-001"
    gemini_chat_model: str = "gemini-3.5-flash-lite"
    embedding_dimension: int = 768
    chunk_size: int = 500
    chunk_overlap: int = 100

    # Optional GitHub Token for higher API rate limits when analyzing repos
    github_token: str = ""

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

    def is_gemini_configured(self) -> bool:
        """Return True if Gemini API key is configured."""
        return bool(self.gemini_api_key.strip())


settings = Settings()
