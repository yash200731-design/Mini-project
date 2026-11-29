from unittest.mock import MagicMock, patch
import pytest
from fastapi.testclient import TestClient

from app.core.config import settings
from app.core.security import AuthenticatedUser, get_current_user
from app.main import app

client = TestClient(app)

MOCK_USER_ID = "550e8400-e29b-41d4-a716-446655440000"
MOCK_PROJECT_ID = "660e8400-e29b-41d4-a716-446655440001"
MOCK_DOC_ID = "770e8400-e29b-41d4-a716-446655440002"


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


def test_ai_features_require_auth():
    """Verify all AI endpoints reject unauthenticated requests."""
    app.dependency_overrides.clear()
    with patch.object(settings, "supabase_url", "https://mock.supabase.co"), patch.object(
        settings, "supabase_publishable_key", "mock-pub-key"
    ):
        res1 = client.post(f"/api/projects/{MOCK_PROJECT_ID}/ai/analyze-requirements")
        assert res1.status_code == 401

        res2 = client.post(f"/api/projects/{MOCK_PROJECT_ID}/documents/{MOCK_DOC_ID}/summarize")
        assert res2.status_code == 401

        res3 = client.post(f"/api/projects/{MOCK_PROJECT_ID}/ai/viva-questions")
        assert res3.status_code == 401

        res4 = client.get("/api/dashboard/stats")
        assert res4.status_code == 401


def test_analyze_requirements_endpoint_success():
    """Verify Requirement Analyzer returns structured report with objectives, requirements, and recommendations."""
    mock_project = {
        "id": MOCK_PROJECT_ID,
        "user_id": MOCK_USER_ID,
        "title": "Smart Campus Navigation",
        "description": "An indoor positioning system for college campuses. [Tech Stack: Flutter, Python, FastAPI]",
    }

    mock_analysis = {
        "summary": "Solid project foundation with well-defined indoor tracking scope.",
        "completeness_score": 88,
        "objectives": ["Build BLE beacon-based indoor positioning"],
        "functional_requirements": [
            {"title": "Map Rendering", "description": "Display campus floor plans", "priority": "High"}
        ],
        "non_functional_requirements": [
            {"category": "Performance", "description": "Positioning latency under 200ms"}
        ],
        "technical_requirements": [
            {"area": "Mobile", "detail": "Flutter SDK 3.x"}
        ],
        "missing_requirements": [
            {"issue": "Offline map caching", "importance": "Moderate", "impact": "No guidance in network dead zones"}
        ],
        "unclear_statements": [
            {"statement": "Sub-meter accuracy", "ambiguity": "Hardware specs not specified", "clarification_needed": "Specify beacon count"}
        ],
        "recommendations": ["Conduct empirical RF fingerprinting trials."],
    }

    with patch("app.services.ai_tools_service._verify_project_ownership", return_value=mock_project), \
         patch("app.services.ai_tools_service.search_similar_chunks", return_value=[]), \
         patch("app.services.ai_tools_service.generate_requirement_analysis", return_value=(mock_analysis, [])):

        res = client.post(f"/api/projects/{MOCK_PROJECT_ID}/ai/analyze-requirements")
        assert res.status_code == 200
        data = res.json()

        assert data["project_id"] == MOCK_PROJECT_ID
        assert data["completeness_score"] == 88
        assert len(data["objectives"]) == 1
        assert len(data["functional_requirements"]) == 1
        assert len(data["missing_requirements"]) == 1
        assert len(data["recommendations"]) == 1


def test_summarize_research_paper_endpoint_success():
    """Verify Research Paper Summarizer generates structured synthesis with methodology and findings."""
    mock_project = {"id": MOCK_PROJECT_ID, "user_id": MOCK_USER_ID, "title": "AI Project"}
    mock_doc = {"id": MOCK_DOC_ID, "filename": "attention_is_all_you_need.pdf", "file_type": "PDF"}

    mock_summary = {
        "title": "Attention Is All You Need",
        "abstract_summary": "Introduces the Transformer model based solely on self-attention mechanisms.",
        "problem_statement": "Sequential computation limitations in recurrent models (RNNs/LSTMs).",
        "methodology": "Multi-head scaled dot-product self-attention with positional encodings.",
        "technologies_used": ["TensorFlow", "Python"],
        "key_findings": ["Achieves 28.4 BLEU on WMT 2014 English-to-German."],
        "limitations": ["Quadratic memory complexity with sequence length."],
        "future_scope": "Extend attention to other modalities such as vision and audio.",
        "missing_information": [],
        "overall_summary": "Landmark paper introducing the foundational Transformer architecture.",
    }

    mock_admin = MagicMock()
    # Mock documents query
    mock_doc_table = MagicMock()
    mock_doc_table.select.return_value.eq.return_value.eq.return_value.eq.return_value.limit.return_value.execute.return_value.data = [mock_doc]
    
    # Mock chunks query
    mock_chunk_table = MagicMock()
    mock_chunk_table.select.return_value.eq.return_value.eq.return_value.order.return_value.limit.return_value.execute.return_value.data = [
        {"id": "chunk-1", "chunk_index": 0, "content": "The Transformer model architecture...", "page_number": 1}
    ]

    def table_router(table_name):
        if table_name == "documents":
            return mock_doc_table
        if table_name == "document_chunks":
            return mock_chunk_table
        return MagicMock()

    mock_admin.table.side_effect = table_router

    with patch("app.services.ai_tools_service._verify_project_ownership", return_value=mock_project), \
         patch("app.services.ai_tools_service.get_supabase_admin_client", return_value=mock_admin), \
         patch("app.services.ai_tools_service.generate_research_summary", return_value=mock_summary):

        res = client.post(f"/api/projects/{MOCK_PROJECT_ID}/documents/{MOCK_DOC_ID}/summarize")
        assert res.status_code == 200
        data = res.json()

        assert data["document_id"] == MOCK_DOC_ID
        assert data["title"] == "Attention Is All You Need"
        assert "self-attention" in data["methodology"].lower()
        assert len(data["key_findings"]) == 1
        assert len(data["limitations"]) == 1
        assert data["source_chunk_count"] == 1


def test_viva_question_generator_endpoint_success():
    """Verify Viva Question Generator returns categorized questions with model answers."""
    mock_project = {
        "id": MOCK_PROJECT_ID,
        "user_id": MOCK_USER_ID,
        "title": "Autonomous Delivery Drone",
        "description": "Obstacle detection and waypoint navigation. [Tech Stack: ROS, Python, OpenCV]",
    }

    mock_questions = [
        {
            "id": 1,
            "category": "Technical",
            "difficulty": "Beginner",
            "question": "What sensor suite are you using for obstacle detection?",
            "answer": "We utilize stereo vision cameras paired with ultrasonic sensors for proximity detection.",
            "key_points": ["Stereo cameras for depth mapping", "Ultrasonic for blind spots"],
            "source_reference": "Sensor Architecture",
        },
        {
            "id": 2,
            "category": "Architecture",
            "difficulty": "Advanced",
            "question": "How do you handle latency during high-speed obstacle avoidance maneuvers?",
            "answer": "The control loop operates at 50Hz using ROS node pub-sub over shared memory IPC.",
            "key_points": ["50Hz control cycle", "IPC shared memory"],
            "source_reference": "System Methodology",
        },
    ]

    with patch("app.services.ai_tools_service._verify_project_ownership", return_value=mock_project), \
         patch("app.services.ai_tools_service.search_similar_chunks", return_value=[]), \
         patch("app.services.ai_tools_service.generate_viva_qa", return_value=mock_questions):

        payload = {"difficulty": "all", "focus_topic": "Navigation"}
        res = client.post(f"/api/projects/{MOCK_PROJECT_ID}/ai/viva-questions", json=payload)
        assert res.status_code == 200
        data = res.json()

        assert data["project_id"] == MOCK_PROJECT_ID
        assert data["total_questions"] == 2
        assert data["questions"][0]["category"] == "Technical"
        assert len(data["questions"][0]["key_points"]) == 2
        assert data["questions"][1]["difficulty"] == "Advanced"


def test_dashboard_stats_endpoint():
    """Verify GET /api/dashboard/stats returns aggregate metrics and activity timeline."""
    mock_admin = MagicMock()

    # Projects
    mock_proj_table = MagicMock()
    mock_proj_table.select.return_value.eq.return_value.order.return_value.execute.return_value.data = [
        {"id": MOCK_PROJECT_ID, "user_id": MOCK_USER_ID, "title": "Project Alpha", "description": "Test", "created_at": "2026-11-28T10:00:00Z", "updated_at": "2026-11-28T10:00:00Z"}
    ]

    # Documents
    mock_doc_table = MagicMock()
    mock_doc_table.select.return_value.eq.return_value.order.return_value.execute.return_value.data = [
        {"id": MOCK_DOC_ID, "project_id": MOCK_PROJECT_ID, "filename": "synopsis.pdf", "created_at": "2026-11-28T11:00:00Z"}
    ]

    # Chats
    mock_chat_table = MagicMock()
    mock_chat_table.select.return_value.eq.return_value.order.return_value.execute.return_value.data = [
        {"id": "chat-1", "project_id": MOCK_PROJECT_ID, "title": "Architecture discussion", "created_at": "2026-11-28T12:00:00Z"}
    ]

    def table_router(table_name):
        if table_name == "projects":
            return mock_proj_table
        if table_name == "documents":
            return mock_doc_table
        if table_name == "chats":
            return mock_chat_table
        return MagicMock()

    mock_admin.table.side_effect = table_router

    with patch("app.services.ai_tools_service.get_supabase_admin_client", return_value=mock_admin):
        res = client.get("/api/dashboard/stats")
        assert res.status_code == 200
        data = res.json()

        assert data["total_projects"] == 1
        assert data["total_documents"] == 1
        assert data["total_chats"] == 1
        assert len(data["recent_projects"]) == 1
        assert len(data["recent_chats"]) == 1
        assert len(data["recent_activity"]) >= 1
