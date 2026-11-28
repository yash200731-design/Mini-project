import io
from types import SimpleNamespace
from fastapi.testclient import TestClient
import docx
import pymupdf

from app.core.security import AuthenticatedUser, get_current_user
from app.main import app
from app.services.text_extractor import (
    extract_text,
    extract_text_from_docx,
    extract_text_from_pdf,
    extract_text_from_txt,
)

client = TestClient(app)

MOCK_USER_ID = "11111111-1111-1111-1111-111111111111"
OTHER_USER_ID = "22222222-2222-2222-2222-222222222222"


def mock_auth_user():
    return AuthenticatedUser(
        id=MOCK_USER_ID,
        email="student@college.edu",
        full_name="Aarav Sharma",
        access_token="valid-token",
    )


# ==========================================
# 1. Text Extractor Unit Tests
# ==========================================


def test_extract_text_from_txt():
    content = "This is a test academic abstract for ProjectMentor AI.".encode("utf-8")
    result = extract_text_from_txt(content)
    assert "ProjectMentor AI" in result


def test_extract_text_from_pdf():
    # Create an in-memory PDF using PyMuPDF
    doc = pymupdf.open()
    page = doc.new_page()
    page.insert_text((50, 50), "Hello Academic Project Mentor PDF Text")
    pdf_bytes = doc.tobytes()
    doc.close()

    result = extract_text_from_pdf(pdf_bytes)
    assert "Academic Project Mentor" in result


def test_extract_text_from_docx():
    # Create an in-memory DOCX using python-docx
    doc = docx.Document()
    doc.add_paragraph("College Mini Project System Architecture Document")
    docx_stream = io.BytesIO()
    doc.save(docx_stream)
    docx_bytes = docx_stream.getvalue()

    result = extract_text_from_docx(docx_bytes)
    assert "College Mini Project System Architecture" in result


def test_extract_text_dispatcher():
    content = "Simple sample text".encode("utf-8")
    assert extract_text("notes.txt", content) == "Simple sample text"


# ==========================================
# 2. Project Management API Tests
# ==========================================


def test_projects_endpoints_require_authentication():
    # Missing token returns 401
    assert client.get("/api/projects").status_code == 401
    assert client.post("/api/projects", json={"title": "Test"}).status_code == 401
    assert client.get("/api/projects/proj-123").status_code == 401
    assert client.put("/api/projects/proj-123", json={"title": "Test"}).status_code == 401
    assert client.delete("/api/projects/proj-123").status_code == 401


def test_create_and_list_projects(monkeypatch):
    stored_projects = []

    class FakeQuery:
        def __init__(self, table_name):
            self.table_name = table_name

        def select(self, *_args):
            return self

        def eq(self, col, val):
            return self

        def order(self, _col, desc=True):
            return self

        def limit(self, _n):
            return self

        def insert(self, data):
            record = dict(data)
            record["id"] = "proj-1"
            record["created_at"] = "2026-11-28T10:00:00Z"
            record["updated_at"] = "2026-11-28T10:00:00Z"
            self.last_inserted = record
            stored_projects.append(record)
            return self

        def execute(self):
            if hasattr(self, "last_inserted"):
                return SimpleNamespace(data=[self.last_inserted])
            if self.table_name == "projects":
                return SimpleNamespace(data=stored_projects)
            if self.table_name == "documents":
                return SimpleNamespace(data=[])
            return SimpleNamespace(data=[])

    class FakeUserClient:
        def table(self, name):
            return FakeQuery(name)

    app.dependency_overrides[get_current_user] = mock_auth_user
    monkeypatch.setattr(
        "app.routers.projects.get_authenticated_supabase_client",
        lambda token: FakeUserClient(),
    )

    try:
        # Create project
        create_res = client.post(
            "/api/projects",
            json={
                "title": "Smart Attendance System",
                "description": "Facial recognition based attendance",
                "tech_stack": "Python, OpenCV, FastAPI",
            },
        )
        assert create_res.status_code == 201
        data = create_res.json()
        assert data["title"] == "Smart Attendance System"
        assert data["user_id"] == MOCK_USER_ID
        assert data["tech_stack"] == "Python, OpenCV, FastAPI"

        # List projects
        list_res = client.get("/api/projects")
        assert list_res.status_code == 200
        items = list_res.json()
        assert len(items) == 1
        assert items[0]["title"] == "Smart Attendance System"
        assert items[0]["document_count"] == 0
    finally:
        app.dependency_overrides.clear()


def test_user_cannot_access_other_users_project(monkeypatch):
    class FakeQuery:
        def select(self, *_args):
            return self

        def eq(self, col, val):
            # If querying project not matching user, return empty data
            return self

        def limit(self, _n):
            return self

        def execute(self):
            return SimpleNamespace(data=[])

    class FakeUserClient:
        def table(self, name):
            return FakeQuery()

    app.dependency_overrides[get_current_user] = mock_auth_user
    monkeypatch.setattr(
        "app.routers.projects.get_authenticated_supabase_client",
        lambda token: FakeUserClient(),
    )

    try:
        res = client.get("/api/projects/other-user-project-id")
        assert res.status_code == 404
    finally:
        app.dependency_overrides.clear()


# ==========================================
# 3. Document Upload & Processing Tests
# ==========================================


def test_upload_rejects_invalid_file_extension():
    app.dependency_overrides[get_current_user] = mock_auth_user
    try:
        res = client.post(
            "/api/projects/proj-1/documents/upload",
            files={"file": ("virus.exe", b"binarycontent", "application/octet-stream")},
        )
        assert res.status_code == 400
        assert "Only .pdf, .docx, and .txt" in res.json()["detail"]
    finally:
        app.dependency_overrides.clear()


def test_upload_rejects_file_over_10mb():
    app.dependency_overrides[get_current_user] = mock_auth_user
    try:
        huge_content = b"A" * (10 * 1024 * 1024 + 10)  # > 10 MB
        res = client.post(
            "/api/projects/proj-1/documents/upload",
            files={"file": ("large.txt", huge_content, "text/plain")},
        )
        assert res.status_code == 413
        assert "10 MB" in res.json()["detail"]
    finally:
        app.dependency_overrides.clear()


def test_upload_txt_document_success(monkeypatch):
    class FakeQuery:
        def __init__(self, table_name):
            self.table_name = table_name

        def select(self, *_args):
            return self

        def eq(self, col, val):
            return self

        def limit(self, _n):
            return self

        def insert(self, data):
            record = dict(data)
            record["id"] = "doc-123"
            record["created_at"] = "2026-11-28T10:00:00Z"
            self.last_inserted = record
            return self

        def execute(self):
            if hasattr(self, "last_inserted"):
                return SimpleNamespace(data=[self.last_inserted])
            # Project check returns owner match
            return SimpleNamespace(data=[{"id": "proj-1"}])

    class FakeUserClient:
        def table(self, name):
            return FakeQuery(name)

    class FakeStorage:
        def from_(self, _bucket):
            return self

        def upload(self, path, file, file_options=None):
            return {"Key": path}

        def remove(self, _paths):
            return []

    class FakeAdminClient:
        storage = FakeStorage()

    app.dependency_overrides[get_current_user] = mock_auth_user
    monkeypatch.setattr(
        "app.routers.documents.get_authenticated_supabase_client",
        lambda token: FakeUserClient(),
    )
    monkeypatch.setattr(
        "app.routers.documents.get_supabase_admin_client",
        lambda: FakeAdminClient(),
    )

    try:
        content = "College project requirement specification text".encode("utf-8")
        res = client.post(
            "/api/projects/proj-1/documents/upload",
            files={"file": ("requirements.txt", content, "text/plain")},
        )
        assert res.status_code == 201
        data = res.json()
        assert data["filename"] == "requirements.txt"
        assert data["file_type"] == "TXT"
        assert data["status"] == "processed"
        assert data["extracted_characters"] == len("College project requirement specification text")
    finally:
        app.dependency_overrides.clear()


def test_document_download_url_and_deletion(monkeypatch):
    class FakeQuery:
        def select(self, *_args):
            return self

        def eq(self, col, val):
            return self

        def limit(self, _n):
            return self

        def delete(self):
            return self

        def execute(self):
            return SimpleNamespace(
                data=[
                    {
                        "id": "doc-123",
                        "filename": "thesis.pdf",
                        "storage_path": f"{MOCK_USER_ID}/proj-1/thesis.pdf",
                    }
                ]
            )

    class FakeUserClient:
        def table(self, _name):
            return FakeQuery()

    class FakeStorage:
        def from_(self, _bucket):
            return self

        def create_signed_url(self, path, expires_in):
            return {"signedURL": f"https://supabase.co/storage/v1/object/sign/{path}?token=xyz"}

        def remove(self, _paths):
            return []

    class FakeAdminClient:
        storage = FakeStorage()

    app.dependency_overrides[get_current_user] = mock_auth_user
    monkeypatch.setattr(
        "app.routers.documents.get_authenticated_supabase_client",
        lambda token: FakeUserClient(),
    )
    monkeypatch.setattr(
        "app.routers.documents.get_supabase_admin_client",
        lambda: FakeAdminClient(),
    )

    try:
        # Download signed URL
        dl_res = client.get("/api/documents/doc-123/download")
        assert dl_res.status_code == 200
        assert "token=xyz" in dl_res.json()["download_url"]

        # Delete document
        del_res = client.delete("/api/documents/doc-123")
        assert del_res.status_code == 200
        assert "deleted successfully" in del_res.json()["message"]
    finally:
        app.dependency_overrides.clear()
