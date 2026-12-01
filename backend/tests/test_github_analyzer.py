from unittest.mock import patch
from fastapi import HTTPException
from fastapi.testclient import TestClient
import pytest

from app.core.config import settings
from app.core.security import AuthenticatedUser, get_current_user
from app.main import app
from app.services.github_service import _should_ignore_path, parse_github_url

client = TestClient(app)

MOCK_USER_ID = "550e8400-e29b-41d4-a716-446655440000"
MOCK_PROJECT_ID = "660e8400-e29b-41d4-a716-446655440001"


def override_get_current_user():
    return AuthenticatedUser(
        id=MOCK_USER_ID,
        email="student@college.edu",
        full_name="College Student",
        access_token="mock-valid-jwt-token",
    )


@pytest.fixture(autouse=True)
def apply_auth_override():
    app.dependency_overrides[get_current_user] = override_get_current_user
    yield
    app.dependency_overrides.clear()


def test_parse_github_url_formats():
    """Verify valid GitHub URLs and shorthands parse accurately."""
    assert parse_github_url("https://github.com/yash200731-design/Mini-project") == (
        "yash200731-design",
        "Mini-project",
        None,
    )
    assert parse_github_url("https://github.com/octocat/Hello-World.git") == (
        "octocat",
        "Hello-World",
        None,
    )
    assert parse_github_url("https://github.com/octocat/Hello-World/tree/feature/rag") == (
        "octocat",
        "Hello-World",
        "feature/rag",
    )
    assert parse_github_url("octocat/Hello-World") == (
        "octocat",
        "Hello-World",
        None,
    )


def test_parse_github_url_rejects_invalid():
    """Verify non-GitHub URLs and malformed paths raise HTTPException 400."""
    with pytest.raises(HTTPException) as exc1:
        parse_github_url("https://gitlab.com/user/repo")
    assert exc1.value.status_code == 400

    with pytest.raises(HTTPException) as exc2:
        parse_github_url("https://github.com/only-owner")
    assert exc2.value.status_code == 400


def test_should_ignore_path_filters_noise():
    """Verify vendor folders, binaries, and lockfiles are ignored while source files pass."""
    assert _should_ignore_path("frontend/node_modules/react/index.js") is True
    assert _should_ignore_path("backend/venv/Lib/site.py") is True
    assert _should_ignore_path("assets/logo.png") is True
    assert _should_ignore_path("frontend/package-lock.json") is True

    assert _should_ignore_path("backend/app/main.py") is False
    assert _should_ignore_path("frontend/src/App.jsx") is False
    assert _should_ignore_path("README.md") is False


def test_github_analyzer_requires_auth():
    """Verify GitHub analyzer endpoints reject unauthenticated requests."""
    app.dependency_overrides.clear()
    with patch.object(settings, "supabase_url", "https://mock.supabase.co"), patch.object(
        settings, "supabase_publishable_key", "mock-pub-key"
    ):
        res1 = client.post(
            "/api/ai/github-analyze",
            json={"repo_url": "https://github.com/octocat/Hello-World"},
        )
        assert res1.status_code == 401

        res2 = client.post(
            f"/api/projects/{MOCK_PROJECT_ID}/ai/github-analyze",
            json={"repo_url": "https://github.com/octocat/Hello-World"},
        )
        assert res2.status_code == 401


def test_github_analyzer_unconfigured_gemini_returns_503():
    """Verify explicit 503 error when Gemini API is not configured (never fake AI)."""
    with patch.object(settings, "gemini_api_key", ""):
        res = client.post(
            "/api/ai/github-analyze",
            json={"repo_url": "https://github.com/octocat/Hello-World"},
        )
        assert res.status_code == 503
        assert "Gemini API" in res.json()["detail"]


def test_github_analyzer_standalone_success():
    """Verify standalone GitHub repo analysis returns architecture and per-file functions."""
    mock_repo_data = {
        "owner": "octocat",
        "repo_name": "Hello-World",
        "branch": "main",
        "repo_url": "https://github.com/octocat/Hello-World",
        "description": "Sample repository",
        "primary_language": "Python",
        "stars": 42,
        "total_repo_files": 4,
        "eligible_files": ["main.py", "utils.py", "README.md"],
        "files": [
            {"path": "main.py", "content": "def run():\n    return greet()"},
            {"path": "utils.py", "content": "def greet():\n    return 'hi'"},
        ],
        "skipped_files_count": 2,
    }

    mock_ai_result = {
        "architecture_summary": "A lightweight modular Python CLI application.",
        "project_alignment": None,
        "tech_stack": ["Python"],
        "architecture_flow": ["main.py calls greet() in utils.py"],
        "viva_highlights": ["Clean separation between entry point and utilities."],
        "file_functions": [
            {
                "file_path": "main.py",
                "category": "Entry Point",
                "purpose": "Application entry point that invokes greeting logic.",
                "key_functions": ["run(): Executes the primary greeting routine."],
                "dependencies": ["utils.py"],
            },
            {
                "file_path": "utils.py",
                "category": "Utility",
                "purpose": "Provides reusable helper functions.",
                "key_functions": ["greet(): Returns a greeting string."],
                "dependencies": [],
            },
        ],
    }

    with patch.object(settings, "gemini_api_key", "fake-key-for-test"), patch(
        "app.services.ai_tools_service.fetch_github_repo_contents",
        return_value=mock_repo_data,
    ), patch(
        "app.services.ai_tools_service.generate_github_repo_analysis",
        return_value=mock_ai_result,
    ):
        res = client.post(
            "/api/ai/github-analyze",
            json={"repo_url": "https://github.com/octocat/Hello-World"},
        )
        assert res.status_code == 200
        data = res.json()

        assert data["owner"] == "octocat"
        assert data["repo_name"] == "Hello-World"
        assert data["analyzed_files_count"] == 2
        assert len(data["file_functions"]) == 2
        assert data["file_functions"][0]["file_path"] == "main.py"
        assert "run()" in data["file_functions"][0]["key_functions"][0]


def test_github_analyzer_project_scoped_success():
    """Verify project-linked GitHub repo analysis verifies ownership and returns alignment."""
    mock_project = {
        "id": MOCK_PROJECT_ID,
        "user_id": MOCK_USER_ID,
        "title": "ProjectMentor AI",
        "description": "AI academic assistant [Tech Stack: FastAPI, React]",
    }

    mock_repo_data = {
        "owner": "yash200731-design",
        "repo_name": "Mini-project",
        "branch": "main",
        "repo_url": "https://github.com/yash200731-design/Mini-project",
        "description": "College Mini Project",
        "primary_language": "Python",
        "stars": 5,
        "total_repo_files": 20,
        "eligible_files": ["backend/app/main.py"],
        "files": [{"path": "backend/app/main.py", "content": "app = FastAPI()"}],
        "skipped_files_count": 19,
    }

    mock_ai_result = {
        "architecture_summary": "Full-stack FastAPI + React application.",
        "project_alignment": "Directly implements the FastAPI and React architecture specified in ProjectMentor AI.",
        "tech_stack": ["Python", "FastAPI", "React"],
        "architecture_flow": ["React frontend sends authenticated JWT requests to FastAPI."],
        "viva_highlights": ["Explain CORS middleware and modular router separation."],
        "file_functions": [
            {
                "file_path": "backend/app/main.py",
                "category": "Entry Point",
                "purpose": "Initializes FastAPI app, CORS middleware, and mounts routers.",
                "key_functions": ["read_root(): Health status root endpoint."],
                "dependencies": ["fastapi", "app.routers"],
            }
        ],
    }

    with patch.object(settings, "gemini_api_key", "fake-key-for-test"), patch(
        "app.services.ai_tools_service._verify_project_ownership",
        return_value=mock_project,
    ), patch(
        "app.services.ai_tools_service.fetch_github_repo_contents",
        return_value=mock_repo_data,
    ), patch(
        "app.services.ai_tools_service.generate_github_repo_analysis",
        return_value=mock_ai_result,
    ):
        res = client.post(
            f"/api/projects/{MOCK_PROJECT_ID}/ai/github-analyze",
            json={"repo_url": "https://github.com/yash200731-design/Mini-project"},
        )
        assert res.status_code == 200
        data = res.json()

        assert data["project_id"] == MOCK_PROJECT_ID
        assert data["project_title"] == "ProjectMentor AI"
        assert "FastAPI and React" in data["project_alignment"]
        assert data["file_functions"][0]["category"] == "Entry Point"
