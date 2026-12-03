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


# ====================================================================
# New GitHub Analyzer + PDF Report Generation & Security Tests
# ====================================================================

OTHER_USER_ID = "990e8400-e29b-41d4-a716-446655440999"


def _sample_multi_lang_repo(with_readme: bool = True, with_secret: bool = False):
    files = [
        {
            "path": "backend/main.py",
            "line_count": 40,
            "content": (
                "from fastapi import FastAPI\n"
                "app = FastAPI()\n"
                "def get_items():\n"
                "    try:\n"
                "        return []\n"
                "    except Exception:\n"
                "        return []\n"
            ),
        },
        {
            "path": "backend/requirements.txt",
            "line_count": 3,
            "content": "fastapi==0.165.0\nuvicorn\n",
        },
        {
            "path": "frontend/src/App.jsx",
            "line_count": 30,
            "content": "export default function App() { return <div>Hello</div> }\n",
        },
        {
            "path": "frontend/package.json",
            "line_count": 10,
            "content": '{"name": "web", "dependencies": {"react": "^19.0.0", "axios": "^1.0.0"}}',
        },
    ]
    if with_secret:
        files.append({
            "path": "backend/leak.py",
            "line_count": 3,
            "content": 'API_TOKEN = "AIzaSyD1234567890ABCDEFGHIJKLMNOPQ"\neval("1+1")\n',
        })
    if with_readme:
        files.append({
            "path": "README.md",
            "line_count": 10,
            "content": "# Demo App\n## Installation\npip install -r requirements.txt\n## Usage\nuvicorn main:app\n## API\nGET /api/items\n",
        })

    all_paths = [f["path"] for f in files] + ["backend/tests/test_main.py"]
    return {
        "owner": "demo-org",
        "repo_name": "smart-campus",
        "branch": "main",
        "repo_url": "https://github.com/demo-org/smart-campus",
        "description": "Multi-language campus portal",
        "primary_language": "Python",
        "languages_breakdown": {"Python": 62.5, "JavaScript": 37.5},
        "stars": 18,
        "forks": 4,
        "open_issues": 2,
        "last_updated": "2026-12-01T10:00:00Z",
        "license_name": "MIT",
        "size_kb": 1200,
        "tree_truncated": False,
        "total_repo_files": len(all_paths),
        "all_paths": all_paths,
        "eligible_files": all_paths,
        "files": files,
        "skipped_files_count": 1,
        "readme_path": "README.md" if with_readme else None,
        "readme_content": files[-1]["content"] if with_readme else "",
        "health_raw": {
            "recent_commits": [
                {"sha": "abc1234", "message": "Initial commit", "date": "2026-12-01T09:00:00Z"}
            ],
            "commits_available": True,
            "contributor_count": 3,
            "contributors_available": True,
            "branch_names": ["main", "dev"],
            "branches_available": True,
        },
    }


def _sample_ai_synthesis():
    return {
        "executive_summary": "Well-structured FastAPI and React project with modular layout.",
        "architecture_summary": "Client-server split with FastAPI backend and React SPA frontend.",
        "project_alignment": None,
        "tech_stack": ["Python", "FastAPI", "React", "Axios"],
        "architecture_flow": ["React calls FastAPI REST endpoints."],
        "important_findings": ["Automated test file present in backend/tests/."],
        "improvement_opportunities": ["Pin uvicorn version in requirements.txt."],
        "recommendations": ["Add CI linting and pin all dependencies."],
        "overall_assessment": {
            "grade": "B+",
            "readiness": "Well-Structured Academic Project",
            "verdict": "Clean structure with strong modular separation.",
        },
        "viva_highlights": ["Explain REST separation between frontend and backend."],
        "file_functions": [
            {
                "file_path": "backend/main.py",
                "category": "Entry Point",
                "purpose": "Defines FastAPI application and item route.",
                "key_functions": ["get_items(): Returns item list with try/except fallback."],
                "dependencies": ["fastapi"],
            }
        ],
    }


def test_parse_github_url_prevents_ssrf_and_traversal():
    """Reject internal IPs, localhost, path traversal, and non-GitHub hosts."""
    for bad_url in [
        "http://127.0.0.1:8000/owner/repo",
        "http://localhost/owner/repo",
        "https://github.com/../etc/passwd",
        "https://github.com/owner/repo\\..\\secret",
        "https://user@github.com/owner/repo",
        "ftp://github.com/owner/repo",
    ]:
        with pytest.raises(HTTPException) as exc:
            parse_github_url(bad_url)
        assert exc.value.status_code == 400


def test_new_github_endpoints_require_auth():
    """Verify all /api/github/* endpoints reject unauthenticated callers with 401."""
    app.dependency_overrides.clear()
    with patch.object(settings, "supabase_url", "https://mock.supabase.co"), patch.object(
        settings, "supabase_publishable_key", "mock-pub-key"
    ):
        assert client.post("/api/github/analyze", json={"repo_url": "octocat/Hello-World"}).status_code == 401
        assert client.post("/api/github/report/some-id").status_code == 401
        assert client.get("/api/github/history").status_code == 401
        assert client.get("/api/github/report/some-id/download").status_code == 401


def test_github_analyze_nonexistent_private_and_large_repo_errors():
    """Verify clear HTTP error propagation for 404, 403 private, and 413 oversized repos."""
    with patch.object(settings, "gemini_api_key", "fake-key"), patch.object(
        settings, "supabase_url", ""
    ):
        with patch(
            "app.services.repository_analyzer.fetch_github_repo_contents",
            side_effect=HTTPException(status_code=404, detail="GitHub repository 'x/y' was not found."),
        ):
            r404 = client.post("/api/github/analyze", json={"repo_url": "https://github.com/x/y"})
            assert r404.status_code == 404

        with patch(
            "app.services.repository_analyzer.fetch_github_repo_contents",
            side_effect=HTTPException(status_code=403, detail="Private GitHub repositories are not supported."),
        ):
            r403 = client.post("/api/github/analyze", json={"repo_url": "https://github.com/x/priv"})
            assert r403.status_code == 403

        with patch(
            "app.services.repository_analyzer.fetch_github_repo_contents",
            side_effect=HTTPException(status_code=413, detail="Repository size exceeds 500 MB limit."),
        ):
            r413 = client.post("/api/github/analyze", json={"repo_url": "https://github.com/x/huge"})
            assert r413.status_code == 413


def test_github_analyze_missing_readme_and_multilang_and_security_redaction():
    """
    Verify missing README handling, multi-language breakdown, unsafe/secret detection,
    and strict redaction (raw secret value must NEVER appear in API JSON or PDF!).
    """
    raw_secret_value = "AIzaSyD1234567890ABCDEFGHIJKLMNOPQ"
    repo_data = _sample_multi_lang_repo(with_readme=False, with_secret=True)

    with patch.object(settings, "gemini_api_key", "fake-key"), patch.object(
        settings, "supabase_url", ""
    ), patch(
        "app.services.repository_analyzer.fetch_github_repo_contents",
        return_value=repo_data,
    ), patch(
        "app.services.repository_analyzer.generate_full_repository_ai_analysis",
        return_value=_sample_ai_synthesis(),
    ):
        res = client.post(
            "/api/github/analyze",
            json={"repo_url": "https://github.com/demo-org/smart-campus"},
        )
        assert res.status_code == 200
        body_text = res.text
        data = res.json()

        # Secret must NEVER leak in response
        assert raw_secret_value not in body_text
        assert data["security"]["total_findings"] >= 2
        assert len(data["security"]["secret_findings"]) >= 1
        assert len(data["security"]["unsafe_patterns"]) >= 1

        # Missing README accurately reflected
        assert data["documentation"]["has_readme"] is False
        assert data["documentation"]["documentation_score"] < 50

        # Multiple languages preserved
        assert data["structure"]["languages"]["Python"] == 62.5
        assert data["structure"]["languages"]["JavaScript"] == 37.5


def test_github_analyze_gemini_failure_returns_502():
    """Verify explicit 502 error when Gemini API fails (never returns fake AI data)."""
    from app.services.gemini_service import GeminiServiceError

    repo_data = _sample_multi_lang_repo(with_readme=True, with_secret=False)
    with patch.object(settings, "gemini_api_key", "fake-key"), patch.object(
        settings, "supabase_url", ""
    ), patch(
        "app.services.repository_analyzer.fetch_github_repo_contents",
        return_value=repo_data,
    ), patch(
        "app.services.repository_analyzer.generate_full_repository_ai_analysis",
        side_effect=GeminiServiceError("Upstream Gemini failure"),
    ):
        res = client.post(
            "/api/github/analyze",
            json={"repo_url": "https://github.com/demo-org/smart-campus"},
        )
        assert res.status_code == 502
        assert "Upstream Gemini failure" in res.json()["detail"]


def test_pdf_generation_download_history_and_user_isolation():
    """
    End-to-end verification of:
    - POST /api/github/analyze
    - GET /api/github/history
    - POST /api/github/report/{analysis_id}
    - GET /api/github/report/{report_id}/download (valid %PDF- header + filename)
    - Cross-user authorization isolation (other user receives 404)
    """
    repo_data = _sample_multi_lang_repo(with_readme=True, with_secret=True)
    raw_secret_value = "AIzaSyD1234567890ABCDEFGHIJKLMNOPQ"

    with patch.object(settings, "gemini_api_key", "fake-key"), patch.object(
        settings, "supabase_url", ""
    ), patch(
        "app.services.repository_analyzer.fetch_github_repo_contents",
        return_value=repo_data,
    ), patch(
        "app.services.repository_analyzer.generate_full_repository_ai_analysis",
        return_value=_sample_ai_synthesis(),
    ):
        analyze_res = client.post(
            "/api/github/analyze",
            json={"repo_url": "https://github.com/demo-org/smart-campus"},
        )
        assert analyze_res.status_code == 200
        analysis_id = analyze_res.json()["analysis_id"]

        # 1. History lists the newly run analysis
        hist_res = client.get("/api/github/history")
        assert hist_res.status_code == 200
        ids = [item["id"] for item in hist_res.json()]
        assert analysis_id in ids

        # 2. Generate ReportLab PDF
        rep_res = client.post(f"/api/github/report/{analysis_id}")
        assert rep_res.status_code == 201
        rep_data = rep_res.json()
        assert rep_data["filename"] == "ProjectMentor_GitHub_Report_smart-campus.pdf"
        assert rep_data["size_bytes"] > 1000

        # 3. Download PDF and verify %PDF- header and Content-Disposition
        dl_res = client.get(f"/api/github/report/{rep_data['report_id']}/download")
        assert dl_res.status_code == 200
        assert dl_res.headers["content-type"] == "application/pdf"
        assert "ProjectMentor_GitHub_Report_smart-campus.pdf" in dl_res.headers["content-disposition"]
        assert dl_res.content.startswith(b"%PDF-")
        assert raw_secret_value.encode("utf-8") not in dl_res.content

        # 4. Cross-user authorization check: User B must NOT access or download User A's report
        app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(
            id=OTHER_USER_ID,
            email="other@college.edu",
            full_name="Other Student",
            access_token="mock-other-token",
        )
        assert client.get(f"/api/github/report/{rep_data['report_id']}/download").status_code == 404
        assert client.post(f"/api/github/report/{analysis_id}").status_code == 404
        assert client.get(f"/api/github/history/{analysis_id}").status_code == 404

        # 5. Direct download fallback renders validated PDF cleanly
        direct_res = client.post("/api/github/report/direct-download", json=analyze_res.json())
        assert direct_res.status_code == 200
        assert direct_res.headers["content-type"] == "application/pdf"
        assert "ProjectMentor_GitHub_Report_smart-campus.pdf" in direct_res.headers["content-disposition"]
        assert direct_res.content.startswith(b"%PDF-")


def test_github_analyze_auto_adds_project_and_indexes_context():
    """
    Verify POST /api/github/analyze with auto_add_to_projects=True automatically
    provisions the project, indexes repo context for Viva/SRS/RAG, and returns metadata.
    """
    repo_data = _sample_multi_lang_repo(with_readme=True, with_secret=False)

    with patch.object(settings, "gemini_api_key", "fake-key"), patch.object(
        settings, "supabase_url", ""
    ), patch(
        "app.services.repository_analyzer.fetch_github_repo_contents",
        return_value=repo_data,
    ), patch(
        "app.services.repository_analyzer.generate_full_repository_ai_analysis",
        return_value=_sample_ai_synthesis(),
    ), patch(
        "app.services.repository_analyzer._sync_analysis_to_project",
        return_value=(MOCK_PROJECT_ID, "smart-campus", True, "doc-123", 6),
    ) as mock_sync:
        res = client.post(
            "/api/github/analyze",
            json={
                "repo_url": "https://github.com/demo-org/smart-campus",
                "auto_add_to_projects": True,
            },
        )
        assert res.status_code == 200
        data = res.json()

        mock_sync.assert_called_once()
        assert data["project_id"] == MOCK_PROJECT_ID
        assert data["project_title"] == "smart-campus"
        assert data["auto_created_project"] is True
        assert data["indexed_document_id"] == "doc-123"
        assert data["indexed_chunks_count"] == 6
