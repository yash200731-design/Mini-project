from unittest.mock import MagicMock, patch
import pytest
from fastapi.testclient import TestClient

from app.core.config import settings
from app.core.security import AuthenticatedUser, get_current_user
from app.main import app
from app.services.chunker import chunk_document_pages, split_text_into_chunks
from app.services.gemini_service import (
    GeminiNotConfiguredError,
    generate_rag_response,
    get_batch_embeddings,
    get_embedding,
)
from app.services.rag_service import (
    chat_with_mentor,
    index_document,
    search_similar_chunks,
)

client = TestClient(app)

MOCK_USER = AuthenticatedUser(
    id="user-111-rag",
    email="student.rag@example.com",
    access_token="mock-valid-rag-token",
)


def mock_auth_dependency():
    return MOCK_USER


# ==========================================
# 1. Chunker Unit Tests
# ==========================================


def test_chunker_empty_and_short_text():
    assert split_text_into_chunks("") == []
    assert split_text_into_chunks("   ") == []

    short = "This is a single short sentence."
    chunks = split_text_into_chunks(short, chunk_size=500, chunk_overlap=100)
    assert len(chunks) == 1
    assert chunks[0] == short


def test_chunker_paragraphs_and_overlap():
    p1 = "Paragraph 1 is about introductory computer science principles and software engineering concepts."
    p2 = "Paragraph 2 dives deeper into backend API design using Python, FastAPI, and asynchronous request handling."
    p3 = "Paragraph 3 discusses relational databases, PostgreSQL, pgvector embeddings, and retrieval-augmented generation."
    text = f"{p1}\n\n{p2}\n\n{p3}"

    chunks = split_text_into_chunks(text, chunk_size=120, chunk_overlap=30)
    assert len(chunks) >= 2
    # Check that sentences aren't chopped abruptly
    assert any("Paragraph 1" in c for c in chunks)
    assert any("Paragraph 2" in c for c in chunks)


def test_chunk_document_pages_preserves_metadata():
    pages = [
        (1, "Page 1 content discussing project objectives and scope."),
        (2, "Page 2 content discussing database architecture and Supabase setup."),
    ]
    chunks = chunk_document_pages(
        pages=pages,
        document_id="doc-123",
        project_id="proj-456",
        user_id="user-789",
        chunk_size=100,
        chunk_overlap=20,
    )
    assert len(chunks) >= 2
    assert chunks[0].document_id == "doc-123"
    assert chunks[0].project_id == "proj-456"
    assert chunks[0].user_id == "user-789"
    assert chunks[0].chunk_index == 0
    assert chunks[0].page_number == 1


# ==========================================
# 2. Gemini Service Unit Tests
# ==========================================


def test_get_embedding_unconfigured_raises():
    with patch.object(settings, "gemini_api_key", ""):
        with pytest.raises(GeminiNotConfiguredError):
            get_embedding("Test text")


@patch("app.services.gemini_service.get_gemini_client")
def test_get_embedding_success(mock_client_factory):
    mock_genai_client = MagicMock()
    mock_response = MagicMock()
    mock_item = MagicMock()
    mock_item.values = [0.1, 0.2, 0.3]
    mock_response.embeddings = [mock_item]
    mock_genai_client.models.embed_content.return_value = mock_response
    mock_client_factory.return_value = mock_genai_client

    with patch.object(settings, "gemini_api_key", "valid-fake-key"):
        emb = get_embedding("Hello Gemini")
        assert emb == [0.1, 0.2, 0.3]


@patch("app.services.gemini_service.get_gemini_client")
def test_get_batch_embeddings_success(mock_client_factory):
    mock_genai_client = MagicMock()
    mock_response = MagicMock()
    mock_e1 = MagicMock()
    mock_e1.values = [0.1, 0.1]
    mock_e2 = MagicMock()
    mock_e2.values = [0.2, 0.2]
    mock_response.embeddings = [mock_e1, mock_e2]
    mock_genai_client.models.embed_content.return_value = mock_response
    mock_client_factory.return_value = mock_genai_client

    with patch.object(settings, "gemini_api_key", "valid-fake-key"):
        embeddings = get_batch_embeddings(["Chunk 1", "Chunk 2"])
        assert len(embeddings) == 2
        assert embeddings[0] == [0.1, 0.1]
        assert embeddings[1] == [0.2, 0.2]


@patch("app.services.gemini_service.get_gemini_client")
def test_generate_rag_response_with_sources(mock_client_factory):
    mock_genai_client = MagicMock()
    mock_response = MagicMock()
    mock_response.text = "Based on your report (Source: report.pdf, Page 1), the system uses FastAPI."
    mock_genai_client.models.generate_content.return_value = mock_response
    mock_client_factory.return_value = mock_genai_client

    chunks = [
        {
            "document_id": "doc-01",
            "filename": "report.pdf",
            "page_number": 1,
            "similarity": 0.88,
            "content": "The backend is implemented in Python and FastAPI.",
        }
    ]

    with patch.object(settings, "gemini_api_key", "valid-fake-key"):
        answer, sources = generate_rag_response("What backend is used?", chunks)
        assert "FastAPI" in answer
        assert len(sources) == 1
        assert sources[0]["filename"] == "report.pdf"
        assert sources[0]["page_number"] == 1


# ==========================================
# 3. RAG Pipeline Service Tests
# ==========================================


class MockTable:
    def __init__(self, data=None):
        self._data = data or []

    def select(self, *args, **kwargs):
        return self

    def insert(self, payload):
        import uuid
        if isinstance(payload, list):
            items = []
            for item in payload:
                d = dict(item)
                if "id" not in d:
                    d["id"] = str(uuid.uuid4())
                items.append(d)
            self._data.extend(items)
            self._last = items
        else:
            d = dict(payload)
            if "id" not in d:
                d["id"] = str(uuid.uuid4())
            self._data.append(d)
            self._last = [d]
        return self

    def update(self, payload):
        self._last = [payload]
        return self

    def delete(self):
        return self

    def eq(self, *args, **kwargs):
        return self

    def in_(self, *args, **kwargs):
        return self

    def order(self, *args, **kwargs):
        return self

    def limit(self, *args, **kwargs):
        return self

    def execute(self):
        return MagicMock(data=getattr(self, "_last", self._data))


@patch("app.services.rag_service.get_supabase_admin_client")
@patch("app.services.rag_service.get_batch_embeddings")
def test_index_document_flow(mock_batch_emb, mock_admin_client):
    mock_batch_emb.return_value = [[0.1] * 768]
    mock_supabase = MagicMock()
    mock_supabase.table.return_value = MockTable([{"id": "doc-1"}])
    mock_admin_client.return_value = mock_supabase

    with patch.object(settings, "gemini_api_key", "fake-key"):
        sample_txt = b"This is the project mentor AI documentation."
        count = index_document(
            document_id="doc-1",
            project_id="proj-1",
            user_id="user-1",
            filename="notes.txt",
            file_bytes=sample_txt,
        )
        assert count >= 1


@patch("app.services.rag_service.get_supabase_admin_client")
@patch("app.services.rag_service.get_embedding")
def test_search_similar_chunks_flow(mock_get_emb, mock_admin_client):
    mock_get_emb.return_value = [0.1] * 768
    mock_supabase = MagicMock()

    # Mock RPC result
    mock_rpc = MagicMock()
    mock_rpc.execute.return_value = MagicMock(
        data=[
            {
                "id": "chunk-1",
                "document_id": "doc-1",
                "project_id": "proj-1",
                "user_id": "user-1",
                "chunk_index": 0,
                "content": "FastAPI is our API server.",
                "page_number": 1,
                "similarity": 0.92,
            }
        ]
    )
    mock_supabase.rpc.return_value = mock_rpc

    # Mock documents table lookup
    mock_doc_table = MockTable([{"id": "doc-1", "filename": "spec.pdf"}])
    mock_supabase.table.return_value = mock_doc_table

    mock_admin_client.return_value = mock_supabase

    with patch.object(settings, "gemini_api_key", "fake-key"):
        results = search_similar_chunks("FastAPI", "proj-1", "user-1")
        assert len(results) == 1
        assert results[0]["filename"] == "spec.pdf"
        assert results[0]["similarity"] == 0.92


@patch("app.services.rag_service.search_similar_chunks")
@patch("app.services.rag_service.generate_rag_response")
@patch("app.services.rag_service.get_supabase_admin_client")
def test_chat_with_mentor_flow(mock_admin_client, mock_gen_rag, mock_search):
    mock_search.return_value = [
        {
            "document_id": "doc-1",
            "filename": "spec.pdf",
            "page_number": 1,
            "similarity": 0.9,
            "content": "Project uses React and FastAPI.",
        }
    ]
    mock_gen_rag.return_value = (
        "Your project utilizes React for UI and FastAPI for backend.",
        [{"filename": "spec.pdf", "page_number": 1}],
    )

    mock_supabase = MagicMock()
    # Mock project, chats, messages
    mock_supabase.table.side_effect = lambda t: MockTable(
        [{"id": "obj-1", "title": "Project", "role": "user", "content": "Hi"}]
    )
    mock_admin_client.return_value = mock_supabase

    res = chat_with_mentor("proj-1", "user-1", "What tech stack is used?")
    assert "FastAPI" in res["content"]
    assert len(res["sources"]) == 1


# ==========================================
# 4. API Endpoint Integration Tests
# ==========================================


def test_rag_endpoints_require_auth():
    app.dependency_overrides.clear()
    r1 = client.get("/api/projects/proj-123/rag/status")
    assert r1.status_code == 401

    r2 = client.post("/api/projects/proj-123/chat", json={"message": "Hello"})
    assert r2.status_code == 401


def test_rag_status_endpoint():
    app.dependency_overrides[get_current_user] = mock_auth_dependency

    with patch("app.routers.chat.get_authenticated_supabase_client") as mock_user_client:
        mock_cli = MagicMock()
        mock_cli.table.side_effect = lambda t: MockTable([{"id": "p-1"}])
        mock_user_client.return_value = mock_cli

        with patch("app.routers.chat.get_supabase_admin_client") as mock_admin_client:
            mock_admin = MagicMock()
            mock_admin.table.side_effect = lambda t: MockTable([{"id": "c-1"}])
            mock_admin_client.return_value = mock_admin

            resp = client.get(
                "/api/projects/proj-123/rag/status",
                headers={"Authorization": "Bearer mock-valid-rag-token"},
            )
            assert resp.status_code == 200
            data = resp.json()
            assert "is_ai_configured" in data
            assert "documents_total" in data

    app.dependency_overrides.clear()


def test_chat_endpoint_validates_empty_message():
    app.dependency_overrides[get_current_user] = mock_auth_dependency

    resp = client.post(
        "/api/projects/proj-123/chat",
        json={"message": "   "},
        headers={"Authorization": "Bearer mock-valid-rag-token"},
    )
    assert resp.status_code == 422 or resp.status_code == 400

    app.dependency_overrides.clear()


@patch("app.routers.chat.chat_with_mentor")
def test_chat_endpoint_success(mock_chat_mentor):
    app.dependency_overrides[get_current_user] = mock_auth_dependency

    mock_chat_mentor.return_value = {
        "id": "msg-999",
        "chat_id": "chat-888",
        "role": "assistant",
        "content": "According to your project documentation, the database is PostgreSQL.",
        "created_at": "2026-11-28T12:00:00Z",
        "sources": [
            {
                "document_id": "doc-777",
                "filename": "Design.pdf",
                "page_number": 2,
                "similarity": 0.85,
                "snippet": "We use PostgreSQL with pgvector for embeddings.",
            }
        ],
    }

    resp = client.post(
        "/api/projects/proj-123/chat",
        json={"message": "What database is used?", "chat_id": "chat-888"},
        headers={"Authorization": "Bearer mock-valid-rag-token"},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["role"] == "assistant"
    assert "PostgreSQL" in data["content"]
    assert len(data["sources"]) == 1
    assert data["sources"][0]["filename"] == "Design.pdf"
    assert data["sources"][0]["page_number"] == 2

    app.dependency_overrides.clear()
