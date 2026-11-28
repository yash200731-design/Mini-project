from fastapi import APIRouter, Depends, HTTPException, status
from postgrest.exceptions import APIError

from app.core.security import AuthenticatedUser, get_current_user
from app.database.supabase_client import (
    get_authenticated_supabase_client,
    get_supabase_client,
)
from app.schemas import AuthUserResponse, LogoutResponse, ProfileResponse

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


@router.get("/me", response_model=AuthUserResponse)
def get_me(current_user: AuthenticatedUser = Depends(get_current_user)):
    """Return basic verified identity details for the currently signed-in student."""
    return AuthUserResponse(
        id=current_user.id,
        email=current_user.email,
        full_name=current_user.full_name,
    )


@router.get("/profile", response_model=ProfileResponse)
def get_my_profile(current_user: AuthenticatedUser = Depends(get_current_user)):
    """
    Fetch the authenticated user's row from `public.profiles`.

    Uses a per-request Supabase client authenticated with the user's JWT so
    PostgreSQL Row Level Security (RLS) enforces ownership (`auth.uid() = id`).
    """
    try:
        client = get_authenticated_supabase_client(current_user.access_token)
        response = (
            client.table("profiles")
            .select("id, full_name, created_at")
            .eq("id", current_user.id)
            .limit(1)
            .execute()
        )
    except APIError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Failed to query user profile: {exc.message or 'Database error.'}",
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Unable to reach Supabase while fetching profile: {exc.__class__.__name__}",
        ) from exc

    rows = getattr(response, "data", None) or []
    if not rows:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Profile record not found for the authenticated user.",
        )

    profile = rows[0]
    return ProfileResponse(
        id=str(profile["id"]),
        full_name=profile.get("full_name"),
        email=current_user.email,
        created_at=profile.get("created_at"),
    )


@router.post("/logout", response_model=LogoutResponse)
def logout(current_user: AuthenticatedUser = Depends(get_current_user)):
    """
    Revoke the authenticated user's active session on the Supabase Auth server.
    """
    try:
        client = get_supabase_client()
        client.auth.admin.sign_out(current_user.access_token, "global")
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Failed to revoke server session: {exc.__class__.__name__}",
        ) from exc

    return LogoutResponse(message="Logged out successfully. Server session revoked.")
