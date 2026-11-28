from types import SimpleNamespace
from fastapi.testclient import TestClient

from app.core.config import settings
from app.core.security import AuthenticatedUser, get_current_user
from app.database.supabase_client import clear_supabase_client_cache
from app.main import app

client = TestClient(app)


def test_auth_routes_registered():
    """Verify authentication routes are registered in OpenAPI."""
    paths = set(app.openapi()["paths"].keys())
    assert "/api/auth/me" in paths
    assert "/api/auth/profile" in paths
    assert "/api/auth/logout" in paths


def test_protected_endpoints_reject_missing_token():
    """Protected routes must return HTTP 401 when no Bearer token is provided."""
    for method, path in [
        ("GET", "/api/auth/me"),
        ("GET", "/api/auth/profile"),
        ("POST", "/api/auth/logout"),
    ]:
        response = client.request(method, path)
        assert response.status_code == 401


def test_get_current_user_rejects_invalid_jwt(monkeypatch):
    """Invalid JWTs rejected by Supabase Auth must result in HTTP 401."""

    class FakeAuth:
        def get_user(self, jwt: str):
            raise ValueError("Invalid JWT signature")

    class FakeClient:
        auth = FakeAuth()

    monkeypatch.setattr(settings, "supabase_url", "https://example.supabase.co")
    monkeypatch.setattr(settings, "supabase_publishable_key", "sb_publishable_test")
    clear_supabase_client_cache()
    monkeypatch.setattr("app.core.security.get_supabase_client", lambda: FakeClient())

    response = client.get(
        "/api/auth/me",
        headers={"Authorization": "Bearer invalid.jwt.token"},
    )
    assert response.status_code == 401
    assert response.json()["detail"] == "Invalid or expired authentication token."


def test_get_current_user_rejects_expired_jwt(monkeypatch):
    """Expired JWTs (where Supabase returns no user or raises error) must return HTTP 401."""

    class FakeAuth:
        def get_user(self, jwt: str):
            return SimpleNamespace(user=None)

    class FakeClient:
        auth = FakeAuth()

    monkeypatch.setattr(settings, "supabase_url", "https://example.supabase.co")
    monkeypatch.setattr(settings, "supabase_publishable_key", "sb_publishable_test")
    clear_supabase_client_cache()
    monkeypatch.setattr("app.core.security.get_supabase_client", lambda: FakeClient())

    response = client.get(
        "/api/auth/me",
        headers={"Authorization": "Bearer expired.jwt.token"},
    )
    assert response.status_code == 401


def test_get_me_with_valid_token(monkeypatch):
    """Valid Supabase user returned by get_user populates GET /api/auth/me."""

    class FakeAuth:
        def get_user(self, jwt: str):
            assert jwt == "valid-token"
            return SimpleNamespace(
                user=SimpleNamespace(
                    id="11111111-1111-1111-1111-111111111111",
                    email="student@college.edu",
                    user_metadata={"full_name": "Aarav Sharma"},
                )
            )

    class FakeClient:
        auth = FakeAuth()

    monkeypatch.setattr(settings, "supabase_url", "https://example.supabase.co")
    monkeypatch.setattr(settings, "supabase_publishable_key", "sb_publishable_test")
    clear_supabase_client_cache()
    monkeypatch.setattr("app.core.security.get_supabase_client", lambda: FakeClient())

    response = client.get(
        "/api/auth/me",
        headers={"Authorization": "Bearer valid-token"},
    )
    assert response.status_code == 200
    assert response.json() == {
        "id": "11111111-1111-1111-1111-111111111111",
        "email": "student@college.edu",
        "full_name": "Aarav Sharma",
    }


def test_profile_always_uses_verified_user_id_not_frontend_params(monkeypatch):
    """
    Even if query parameters attempt to specify another user_id,
    GET /api/auth/profile only queries the verified user's own UUID.
    """
    queried_filters: list[tuple[str, str]] = []

    class FakeQuery:
        def select(self, *_args):
            return self

        def eq(self, column: str, value: str):
            queried_filters.append((column, value))
            return self

        def limit(self, _n: int):
            return self

        def execute(self):
            return SimpleNamespace(
                data=[
                    {
                        "id": "11111111-1111-1111-1111-111111111111",
                        "full_name": "Aarav Sharma",
                        "created_at": "2026-11-28T07:00:00+00:00",
                    }
                ]
            )

    class FakeUserClient:
        def table(self, name: str):
            assert name == "profiles"
            return FakeQuery()

    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(
        id="11111111-1111-1111-1111-111111111111",
        email="student@college.edu",
        full_name="Aarav Sharma",
        access_token="valid-token",
    )
    monkeypatch.setattr(
        "app.routers.auth.get_authenticated_supabase_client",
        lambda token: FakeUserClient(),
    )

    try:
        response = client.get(
            "/api/auth/profile?user_id=99999999-9999-9999-9999-999999999999",
            headers={"Authorization": "Bearer valid-token"},
        )
        assert response.status_code == 200
        assert response.json()["id"] == "11111111-1111-1111-1111-111111111111"
        assert queried_filters == [("id", "11111111-1111-1111-1111-111111111111")]
    finally:
        app.dependency_overrides.clear()


def test_logout_revokes_server_session(monkeypatch):
    """POST /api/auth/logout calls Supabase server-side sign_out."""
    sign_out_calls: list[tuple[str, str]] = []

    class FakeAdmin:
        def sign_out(self, jwt: str, scope: str = "global"):
            sign_out_calls.append((jwt, scope))

    class FakeAuth:
        admin = FakeAdmin()

    class FakeClient:
        auth = FakeAuth()

    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(
        id="11111111-1111-1111-1111-111111111111",
        email="student@college.edu",
        full_name="Aarav Sharma",
        access_token="valid-token",
    )
    monkeypatch.setattr("app.routers.auth.get_supabase_client", lambda: FakeClient())

    try:
        response = client.post(
            "/api/auth/logout",
            headers={"Authorization": "Bearer valid-token"},
        )
        assert response.status_code == 200
        assert sign_out_calls == [("valid-token", "global")]
        assert "revoked" in response.json()["message"].lower()
    finally:
        app.dependency_overrides.clear()
