from fastapi import APIRouter

from app.core.config import settings
from app.schemas import HealthResponse

router = APIRouter(prefix="/api", tags=["Health"])


@router.get("/health", response_model=HealthResponse)
def health_check():
    """
    Health-check endpoint.
    Must always succeed even when Supabase credentials are unavailable.
    """
    return HealthResponse(
        status="healthy",
        application=settings.app_name,
    )
