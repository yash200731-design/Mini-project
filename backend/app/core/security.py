from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel

from app.core.config import settings
from app.database.supabase_client import (
    SupabaseConfigError,
    SupabaseInitError,
    get_supabase_client,
)

# Extracts `Authorization: Bearer <access_token>` from incoming HTTP requests
bearer_scheme = HTTPBearer(auto_error=False)


class AuthenticatedUser(BaseModel):
    """Represents a verified Supabase Auth user attached to the current request."""

    id: str
    email: str | None = None
    full_name: str | None = None
    access_token: str


def _unauthorized(detail: str) -> HTTPException:
    """Create a standard HTTP 401 Unauthorized exception with Bearer challenge."""
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=detail,
        headers={"WWW-Authenticate": "Bearer"},
    )


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> AuthenticatedUser:
    """
    Verify the Bearer access token with Supabase Auth (`get_user`) and return
    the authenticated user's identity.

    - Rejects missing, malformed, invalid, or expired JWTs with HTTP 401.
    - Never trusts user IDs sent by the frontend.
    - Never logs tokens or exposes secret keys.
    """
    if not settings.is_supabase_configured():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase authentication is not configured on the backend.",
        )

    if (
        credentials is None
        or credentials.scheme.lower() != "bearer"
        or not credentials.credentials.strip()
    ):
        raise _unauthorized("Authentication bearer token is required.")

    access_token = credentials.credentials.strip()

    try:
        client = get_supabase_client()
        # Ask Supabase Auth to validate the JWT signature, expiry, and active session
        user_response = client.auth.get_user(jwt=access_token)
    except (SupabaseConfigError, SupabaseInitError) as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    except Exception:
        raise _unauthorized("Invalid or expired authentication token.")

    user = getattr(user_response, "user", None)
    if user is None or not getattr(user, "id", None):
        raise _unauthorized("Invalid or expired authentication token.")

    metadata = getattr(user, "user_metadata", None) or {}
    full_name = metadata.get("full_name") if isinstance(metadata, dict) else None

    return AuthenticatedUser(
        id=str(user.id),
        email=getattr(user, "email", None),
        full_name=full_name,
        access_token=access_token,
    )
