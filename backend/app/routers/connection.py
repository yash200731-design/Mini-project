import httpx
from fastapi import APIRouter, status
from fastapi.responses import JSONResponse
from postgrest.exceptions import APIError

from app.core.config import settings
from app.database.supabase_client import (
    SupabaseConfigError,
    SupabaseInitError,
    get_supabase_client,
)
from app.schemas import SupabaseConnectionChecks, SupabaseConnectionResponse

router = APIRouter(prefix="/api/connection", tags=["Supabase Connection"])


def _error_response(
    http_status: int,
    error_type: str,
    message: str,
    credentials_configured: bool,
    client_initialized: bool,
) -> JSONResponse:
    """Build a consistent JSON error payload without exposing secrets."""
    payload = SupabaseConnectionResponse(
        connected=False,
        error_type=error_type,
        checks=SupabaseConnectionChecks(
            credentials_configured=credentials_configured,
            client_initialized=client_initialized,
            query_executed=False,
        ),
        message=message,
    )
    return JSONResponse(status_code=http_status, content=payload.model_dump())


def _classify_api_error(exc: APIError) -> tuple[int, str, str]:
    """
    Distinguish invalid credentials, RLS/permission errors, and general DB errors
    so authorization issues are never misreported as network failures.
    """
    code = (exc.code or "").upper()
    msg = (exc.message or str(exc)).lower()

    if (
        code in {"401", "PGRST301", "PGRST302"}
        or "invalid api key" in msg
        or "invalid jwt" in msg
        or "apikey" in msg
        or "unauthorized" in msg
    ):
        return (
            status.HTTP_401_UNAUTHORIZED,
            "invalid_credentials",
            "Supabase rejected the provided credentials (invalid API key or token).",
        )

    if (
        code in {"42501", "403"}
        or "permission denied" in msg
        or "row-level security" in msg
        or "insufficient_privilege" in msg
        or "forbidden" in msg
    ):
        return (
            status.HTTP_403_FORBIDDEN,
            "permission_error",
            "Connected to Supabase, but database permissions or RLS policies blocked this query.",
        )

    return (
        status.HTTP_502_BAD_GATEWAY,
        "database_error",
        f"Supabase query failed: {exc.message or 'Unexpected database error.'}",
    )


@router.get("/supabase", response_model=SupabaseConnectionResponse)
def check_supabase_connection():
    """
    Verify backend connectivity to Supabase using a minimal read-only query
    against the `profiles` table without retrieving student data or inserting rows.
    """
    credentials_configured = settings.is_supabase_configured()

    if not credentials_configured:
        return _error_response(
            http_status=status.HTTP_503_SERVICE_UNAVAILABLE,
            error_type="missing_configuration",
            message="Supabase credentials are not configured in backend/.env.",
            credentials_configured=False,
            client_initialized=False,
        )

    try:
        client = get_supabase_client()
    except SupabaseConfigError as exc:
        return _error_response(
            http_status=status.HTTP_503_SERVICE_UNAVAILABLE,
            error_type="missing_configuration",
            message=str(exc),
            credentials_configured=False,
            client_initialized=False,
        )
    except SupabaseInitError as exc:
        return _error_response(
            http_status=status.HTTP_503_SERVICE_UNAVAILABLE,
            error_type="initialization_error",
            message=str(exc),
            credentials_configured=True,
            client_initialized=False,
        )

    try:
        # Minimal read-only query; never returns row data or inserts dummy records
        client.table("profiles").select("id").limit(1).execute()
        return SupabaseConnectionResponse(
            connected=True,
            error_type=None,
            checks=SupabaseConnectionChecks(
                credentials_configured=True,
                client_initialized=True,
                query_executed=True,
            ),
            message="Connected to Supabase successfully (safe read-only query executed).",
        )
    except APIError as exc:
        http_status, error_type, message = _classify_api_error(exc)
        return _error_response(
            http_status=http_status,
            error_type=error_type,
            message=message,
            credentials_configured=True,
            client_initialized=True,
        )
    except (httpx.RequestError, OSError) as exc:
        return _error_response(
            http_status=status.HTTP_503_SERVICE_UNAVAILABLE,
            error_type="network_error",
            message=f"Network error while contacting Supabase: {exc.__class__.__name__}",
            credentials_configured=True,
            client_initialized=True,
        )
    except Exception as exc:
        return _error_response(
            http_status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            error_type="unexpected_error",
            message=f"Unexpected error during Supabase check: {exc.__class__.__name__}",
            credentials_configured=True,
            client_initialized=True,
        )
