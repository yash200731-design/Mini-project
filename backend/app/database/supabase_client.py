from functools import lru_cache
from supabase import Client, ClientOptions, create_client

from app.core.config import settings


class SupabaseConfigError(RuntimeError):
    """Raised when required Supabase configuration is missing."""


class SupabaseInitError(RuntimeError):
    """Raised when the Supabase client fails to initialize."""


def _validate_supabase_config() -> tuple[str, str]:
    """Read and validate Supabase URL and publishable key from settings."""
    url = settings.supabase_url.strip()
    publishable_key = settings.supabase_publishable_key.strip()

    if not url or not publishable_key:
        raise SupabaseConfigError(
            "Supabase credentials are missing. Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in backend/.env."
        )

    return url, publishable_key


@lru_cache(maxsize=1)
def get_supabase_client() -> Client:
    """
    Create and cache a reusable Supabase client using the publishable key.
    Session persistence is disabled so backend requests never share auth state.
    """
    url, publishable_key = _validate_supabase_config()

    try:
        options = ClientOptions(
            auto_refresh_token=False,
            persist_session=False,
        )
        return create_client(url, publishable_key, options=options)
    except Exception as exc:
        raise SupabaseInitError(
            f"Unable to initialize Supabase client: {exc}"
        ) from exc


def get_authenticated_supabase_client(access_token: str) -> Client:
    """
    Create a fresh, per-request Supabase client scoped to the user's JWT.
    Uses the publishable key so PostgreSQL Row Level Security (RLS) stays active,
    and avoids mutating a shared client across concurrent requests.
    """
    url, publishable_key = _validate_supabase_config()

    try:
        options = ClientOptions(
            headers={"Authorization": f"Bearer {access_token}"},
            auto_refresh_token=False,
            persist_session=False,
        )
        return create_client(url, publishable_key, options=options)
    except Exception as exc:
        raise SupabaseInitError(
            f"Unable to initialize authenticated Supabase client: {exc}"
        ) from exc


def get_supabase_admin_client() -> Client:
    """
    Create a server-side Supabase client using the secret key.
    Used strictly by the backend for storage bucket file operations and signed URL generation.
    """
    url = settings.supabase_url.strip()
    secret_key = settings.supabase_secret_key.strip()

    if not url or not secret_key:
        raise SupabaseConfigError(
            "Supabase secret key is missing. Set SUPABASE_SECRET_KEY in backend/.env."
        )

    try:
        options = ClientOptions(
            auto_refresh_token=False,
            persist_session=False,
        )
        return create_client(url, secret_key, options=options)
    except Exception as exc:
        raise SupabaseInitError(
            f"Unable to initialize admin Supabase client: {exc}"
        ) from exc


def clear_supabase_client_cache() -> None:
    """Clear the cached Supabase client (useful when settings change in tests)."""
    get_supabase_client.cache_clear()
