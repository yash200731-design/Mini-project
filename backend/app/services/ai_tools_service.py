import logging
from typing import Any, Optional
from fastapi import HTTPException, status
from postgrest.exceptions import APIError

from app.core.config import settings
from app.database.supabase_client import get_supabase_admin_client
from app.schemas import parse_description_and_tech_stack
from app.services.gemini_service import (
    GeminiNotConfiguredError,
    GeminiQuotaError,
    GeminiServiceError,
    generate_github_repo_analysis,
    generate_requirement_analysis,
    generate_research_summary,
    generate_viva_qa,
)
from app.services.github_service import fetch_github_repo_contents, parse_github_url
from app.services.rag_service import search_similar_chunks

logger = logging.getLogger(__name__)


def _verify_project_ownership(project_id: str, user_id: str) -> dict[str, Any]:
    """Retrieve project record and ensure it belongs to the authenticated user."""
    admin_client = get_supabase_admin_client()
    try:
        res = (
            admin_client.table("projects")
            .select("id, user_id, title, description, created_at, updated_at")
            .eq("id", project_id)
            .eq("user_id", user_id)
            .limit(1)
            .execute()
        )
    except APIError as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Database error while querying project: {exc.message}",
        ) from exc

    if not res.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found or you do not have permission to access it.",
        )

    return res.data[0]


def analyze_project_requirements(project_id: str, user_id: str) -> dict[str, Any]:
    """
    Orchestrate Requirement Analysis:
    1. Fetch project details and parse description/tech stack.
    2. Retrieve relevant document chunks (objectives, requirements, scope, architecture).
    3. Run Gemini Requirement Analyzer.
    """
    if not settings.is_gemini_configured():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Google Gemini API is not configured on the backend.",
        )

    project = _verify_project_ownership(project_id, user_id)
    title = project.get("title", "Project")
    raw_desc = project.get("description", "")
    clean_desc, tech_stack = parse_description_and_tech_stack(raw_desc)

    # Search for requirement-relevant chunks across project documents
    context_chunks = []
    try:
        # Search using targeted requirement queries
        chunks_req = search_similar_chunks(
            query="project objectives functional non-functional requirements architecture scope methodology",
            project_id=project_id,
            user_id=user_id,
            match_count=8,
            similarity_threshold=0.0,
        )
        context_chunks.extend(chunks_req)
    except Exception as exc:
        logger.info("Semantic chunk search not available for requirement analyzer, falling back to direct chunks: %s", exc)
        # Direct fallback to first chunks of documents if vector search fails or empty
        admin_client = get_supabase_admin_client()
        try:
            direct_res = (
                admin_client.table("document_chunks")
                .select("id, document_id, chunk_index, content, page_number")
                .eq("project_id", project_id)
                .eq("user_id", user_id)
                .order("chunk_index")
                .limit(8)
                .execute()
            )
            context_chunks = direct_res.data or []
        except Exception:
            context_chunks = []

    analysis_data, sources = generate_requirement_analysis(
        project_title=title,
        project_description=clean_desc,
        project_tech_stack=tech_stack,
        context_chunks=context_chunks,
    )

    return {
        "project_id": project_id,
        "project_title": title,
        "summary": analysis_data.get("summary", ""),
        "completeness_score": int(analysis_data.get("completeness_score", 70)),
        "objectives": analysis_data.get("objectives", []),
        "functional_requirements": analysis_data.get("functional_requirements", []),
        "non_functional_requirements": analysis_data.get("non_functional_requirements", []),
        "technical_requirements": analysis_data.get("technical_requirements", []),
        "missing_requirements": analysis_data.get("missing_requirements", []),
        "unclear_statements": analysis_data.get("unclear_statements", []),
        "recommendations": analysis_data.get("recommendations", []),
        "sources": sources,
    }


def summarize_project_document(project_id: str, user_id: str, document_id: str) -> dict[str, Any]:
    """
    Orchestrate Research Paper / Document Summarization:
    1. Verify project and document ownership.
    2. Retrieve chunks for the specified document in chronological order.
    3. Generate structured academic summary via Gemini.
    """
    if not settings.is_gemini_configured():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Google Gemini API is not configured on the backend.",
        )

    _verify_project_ownership(project_id, user_id)

    admin_client = get_supabase_admin_client()
    doc_res = (
        admin_client.table("documents")
        .select("id, filename, file_type, status")
        .eq("id", document_id)
        .eq("project_id", project_id)
        .eq("user_id", user_id)
        .limit(1)
        .execute()
    )

    if not doc_res.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Document not found or does not belong to this project.",
        )

    doc = doc_res.data[0]
    filename = doc.get("filename", "Document")

    # Fetch document chunks
    chunks_res = (
        admin_client.table("document_chunks")
        .select("id, chunk_index, content, page_number")
        .eq("document_id", document_id)
        .eq("user_id", user_id)
        .order("chunk_index")
        .limit(15)  # Up to 15 chunks (~7,500 words covers typical papers / synopses)
        .execute()
    )

    chunks = chunks_res.data or []
    summary_data = generate_research_summary(
        document_title=filename,
        context_chunks=chunks,
    )

    return {
        "document_id": document_id,
        "filename": filename,
        "title": summary_data.get("title", filename),
        "abstract_summary": summary_data.get("abstract_summary", ""),
        "problem_statement": summary_data.get("problem_statement", ""),
        "methodology": summary_data.get("methodology", ""),
        "technologies_used": summary_data.get("technologies_used", []),
        "key_findings": summary_data.get("key_findings", []),
        "limitations": summary_data.get("limitations", []),
        "future_scope": summary_data.get("future_scope", ""),
        "missing_information": summary_data.get("missing_information", []),
        "overall_summary": summary_data.get("overall_summary", ""),
        "source_chunk_count": len(chunks),
    }


def generate_viva_for_project(
    project_id: str,
    user_id: str,
    difficulty: str = "all",
    focus_topic: Optional[str] = None,
) -> dict[str, Any]:
    """
    Generate viva defense questions and model answers for a project.
    """
    if not settings.is_gemini_configured():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Google Gemini API is not configured on the backend.",
        )

    project = _verify_project_ownership(project_id, user_id)
    title = project.get("title", "Project")
    raw_desc = project.get("description", "")
    clean_desc, tech_stack = parse_description_and_tech_stack(raw_desc)

    # Retrieve representative chunks
    context_chunks = []
    try:
        chunks_viva = search_similar_chunks(
            query=f"system architecture database design AI pipeline methodology {focus_topic or ''}",
            project_id=project_id,
            user_id=user_id,
            match_count=8,
            similarity_threshold=0.0,
        )
        context_chunks.extend(chunks_viva)
    except Exception:
        admin_client = get_supabase_admin_client()
        try:
            direct_res = (
                admin_client.table("document_chunks")
                .select("id, document_id, chunk_index, content, page_number")
                .eq("project_id", project_id)
                .eq("user_id", user_id)
                .order("chunk_index")
                .limit(8)
                .execute()
            )
            context_chunks = direct_res.data or []
        except Exception:
            context_chunks = []

    questions = generate_viva_qa(
        project_title=title,
        project_description=clean_desc,
        project_tech_stack=tech_stack,
        context_chunks=context_chunks,
        difficulty=difficulty,
        focus_topic=focus_topic,
    )

    return {
        "project_id": project_id,
        "project_title": title,
        "difficulty_filter": difficulty,
        "total_questions": len(questions),
        "questions": questions,
    }


def analyze_github_repository(
    repo_url: str,
    user_id: str,
    project_id: Optional[str] = None,
    branch: Optional[str] = None,
    max_files: int = 60,
) -> dict[str, Any]:
    """
    Orchestrate GitHub Repository Analysis:
    1. Validate Gemini configuration.
    2. If project_id is provided, verify project ownership and extract context.
    3. Parse GitHub URL and fetch repository tree & source file contents.
    4. Analyze repository architecture and every file's functions via Gemini.
    """
    if not settings.is_gemini_configured():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Google Gemini API is not configured on the backend.",
        )

    project_title = None
    project_desc = None
    project_tech_stack = None

    if project_id:
        project = _verify_project_ownership(project_id, user_id)
        project_title = project.get("title")
        project_desc, project_tech_stack = parse_description_and_tech_stack(
            project.get("description")
        )

    owner, repo, url_branch = parse_github_url(repo_url)
    effective_branch = (branch or "").strip() or url_branch

    repo_data = fetch_github_repo_contents(
        owner=owner,
        repo=repo,
        branch=effective_branch,
        max_files=max_files,
    )

    try:
        ai_result = generate_github_repo_analysis(
            owner=repo_data["owner"],
            repo_name=repo_data["repo_name"],
            branch=repo_data["branch"],
            repo_description=repo_data.get("description"),
            primary_language=repo_data.get("primary_language"),
            eligible_files=repo_data.get("eligible_files", []),
            files=repo_data.get("files", []),
            project_title=project_title,
            project_description=project_desc,
            project_tech_stack=project_tech_stack,
        )
    except GeminiNotConfiguredError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    except GeminiQuotaError as exc:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=str(exc),
        ) from exc
    except GeminiServiceError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=str(exc),
        ) from exc

    return {
        "owner": repo_data["owner"],
        "repo_name": repo_data["repo_name"],
        "branch": repo_data["branch"],
        "repo_url": repo_data["repo_url"],
        "description": repo_data.get("description"),
        "primary_language": repo_data.get("primary_language"),
        "stars": repo_data.get("stars", 0),
        "project_id": project_id,
        "project_title": project_title,
        "total_repo_files": repo_data.get("total_repo_files", 0),
        "analyzed_files_count": len(repo_data.get("files", [])),
        "skipped_files_count": repo_data.get("skipped_files_count", 0),
        "architecture_summary": ai_result.get("architecture_summary", ""),
        "project_alignment": ai_result.get("project_alignment"),
        "tech_stack": ai_result.get("tech_stack", []),
        "architecture_flow": ai_result.get("architecture_flow", []),
        "file_functions": ai_result.get("file_functions", []),
        "viva_highlights": ai_result.get("viva_highlights", []),
    }


def get_user_dashboard_stats(user_id: str) -> dict[str, Any]:
    """
    Aggregate statistics for student SaaS dashboard:
    - Total projects
    - Total documents
    - Total AI chats
    - Recent projects (up to 5)
    - Recent chats (up to 5)
    - Recent activity timeline
    """
    admin_client = get_supabase_admin_client()

    # 1. Fetch projects
    projects_res = (
        admin_client.table("projects")
        .select("id, user_id, title, description, created_at, updated_at")
        .eq("user_id", user_id)
        .order("created_at", desc=True)
        .execute()
    )
    all_projects = projects_res.data or []
    total_projects = len(all_projects)

    # 2. Fetch documents
    docs_res = (
        admin_client.table("documents")
        .select("id, project_id, filename, created_at")
        .eq("user_id", user_id)
        .order("created_at", desc=True)
        .execute()
    )
    all_docs = docs_res.data or []
    total_documents = len(all_docs)

    # Document count per project
    doc_counts: dict[str, int] = {}
    for d in all_docs:
        pid = str(d.get("project_id", ""))
        doc_counts[pid] = doc_counts.get(pid, 0) + 1

    # 3. Fetch chats
    chats_res = (
        admin_client.table("chats")
        .select("id, project_id, title, created_at")
        .eq("user_id", user_id)
        .order("created_at", desc=True)
        .execute()
    )
    all_chats = chats_res.data or []
    total_chats = len(all_chats)

    # Format recent projects
    recent_projects = []
    for p in all_projects[:5]:
        desc, tech = parse_description_and_tech_stack(p.get("description"))
        recent_projects.append({
            "id": p["id"],
            "user_id": p["user_id"],
            "title": p["title"],
            "description": desc,
            "tech_stack": tech,
            "created_at": p.get("created_at"),
            "updated_at": p.get("updated_at"),
            "document_count": doc_counts.get(str(p["id"]), 0),
        })

    # Format recent chats
    recent_chats = []
    for c in all_chats[:5]:
        recent_chats.append({
            "id": c["id"],
            "project_id": c["project_id"],
            "title": c.get("title") or "Mentor Conversation",
            "created_at": c.get("created_at"),
        })

    # Activity timeline assembly
    recent_activity = []
    for p in all_projects[:3]:
        recent_activity.append({
            "type": "project_created",
            "title": f"Created project '{p.get('title')}'",
            "description": "Academic project initialized",
            "timestamp": p.get("created_at"),
        })
    for d in all_docs[:3]:
        recent_activity.append({
            "type": "document_uploaded",
            "title": f"Uploaded '{d.get('filename')}'",
            "description": "Document text extracted and vectorized",
            "timestamp": d.get("created_at"),
        })
    for c in all_chats[:3]:
        recent_activity.append({
            "type": "chat_message",
            "title": f"Consulted mentor: '{c.get('title', 'Project Chat')}'",
            "description": "RAG-grounded conversation",
            "timestamp": c.get("created_at"),
        })

    # Sort activity by timestamp desc
    recent_activity.sort(key=lambda x: str(x.get("timestamp") or ""), reverse=True)

    return {
        "total_projects": total_projects,
        "total_documents": total_documents,
        "total_chats": total_chats,
        "recent_projects": recent_projects,
        "recent_chats": recent_chats,
        "recent_activity": recent_activity[:8],
    }
