from fastapi.testclient import TestClient

from app.core.config import settings
from app.database.supabase_client import clear_supabase_client_cache
from app.main import app

client = TestClient(app)


def test_application_initialization():
    """Verify the FastAPI application initializes with expected metadata and routes."""
    assert app.title == settings.app_name
    route_paths = set(app.openapi()["paths"].keys())
    assert "/" in route_paths
    assert "/api/health" in route_paths
    assert "/api/connection/supabase" in route_paths


def test_root_endpoint():
    """Verify GET / returns the expected running status payload."""
    response = client.get("/")
    assert response.status_code == 200
    assert response.json() == {
        "message": "Welcome to ProjectMentor AI API",
        "status": "running",
    }


def test_health_endpoint():
    """Verify GET /api/health returns healthy status."""
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {
        "status": "healthy",
        "application": settings.app_name,
    }


def test_health_endpoint_without_supabase_credentials(monkeypatch):
    """Verify GET /api/health remains healthy even when Supabase credentials are missing."""
    monkeypatch.setattr(settings, "supabase_url", "")
    monkeypatch.setattr(settings, "supabase_publishable_key", "")
    clear_supabase_client_cache()

    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {
        "status": "healthy",
        "application": settings.app_name,
    }


def test_supabase_connection_without_credentials(monkeypatch):
    """Verify GET /api/connection/supabase reports missing configuration cleanly."""
    monkeypatch.setattr(settings, "supabase_url", "")
    monkeypatch.setattr(settings, "supabase_publishable_key", "")
    clear_supabase_client_cache()

    response = client.get("/api/connection/supabase")
    assert response.status_code == 503
    data = response.json()
    assert data["connected"] is False
    assert data["error_type"] == "missing_configuration"
    assert data["checks"]["credentials_configured"] is False
