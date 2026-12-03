from datetime import datetime, timezone
import logging
import re
from typing import Any, Optional
import uuid

from fastapi import HTTPException, status
from postgrest.exceptions import APIError

from app.core.config import settings
from app.database.supabase_client import (
    get_authenticated_supabase_client,
    get_supabase_admin_client,
)
from app.schemas import (
    format_description_with_tech_stack,
    parse_description_and_tech_stack,
)
from app.services.ai_tools_service import _verify_project_ownership
from app.services.code_quality_service import (
    analyze_code_quality,
    analyze_documentation,
    analyze_repository_health,
    analyze_structure,
)
from app.services.gemini_analysis_service import generate_full_repository_ai_analysis
from app.services.gemini_service import (
    GeminiNotConfiguredError,
    GeminiQuotaError,
    GeminiServiceError,
)
from app.services.github_service import fetch_github_repo_contents, parse_github_url
from app.services.pdf_report_service import (
    PDFGenerationError,
    build_pdf_filename,
    generate_repository_pdf_report,
)
from app.services.security_analyzer import analyze_security

logger = logging.getLogger(__name__)

# Bounded per-user ephemeral cache used only when `github_analyses` table
# has not yet been migrated in Supabase (never shared across users).
_MAX_CACHE_ENTRIES = 50
_EPHEMERAL_ANALYSIS_CACHE: dict[tuple[str, str], dict[str, Any]] = {}
_EPHEMERAL_PDF_CACHE: dict[tuple[str, str], tuple[bytes, str]] = {}


def _cache_put(cache: dict, key: tuple[str, str], value: Any) -> None:
    if len(cache) >= _MAX_CACHE_ENTRIES:
        oldest_key = next(iter(cache))
        cache.pop(oldest_key, None)
    cache[key] = value


def _get_db_client(access_token: Optional[str]):
    """Prefer JWT-scoped RLS client when possible, falling back to admin client."""
    if access_token and access_token != "mock-valid-jwt-token":
        try:
            return get_authenticated_supabase_client(access_token)
        except Exception:
            pass
    return get_supabase_admin_client()


def _build_repo_knowledge_document(
    payload: dict[str, Any],
    repo_data: dict[str, Any],
) -> str:
    """
    Build a structured plain-text knowledge document summarizing the GitHub repository
    so Viva Prep, Requirement Analyzer, Paper/Doc Summarizer, and RAG Chat can inspect
    its full architecture, quality, security, and per-file functions.
    """
    ov = payload.get("overview") or {}
    st = payload.get("structure") or {}
    cq = payload.get("code_quality") or {}
    sec = payload.get("security") or {}
    doc = payload.get("documentation") or {}
    health = payload.get("health") or {}
    ai = payload.get("ai_analysis") or {}
    overall = ai.get("overall_assessment") or {}

    lines = [
        f"GITHUB REPOSITORY TECHNICAL ANALYSIS: {ov.get('owner')}/{ov.get('repo_name')}",
        f"Repository URL: {ov.get('repo_url')}",
        f"Branch: {ov.get('branch')} | Primary Language: {ov.get('primary_language') or 'Mixed'}",
        f"Description: {ov.get('description') or 'Not specified'}",
        f"Stars: {ov.get('stars', 0)} | Forks: {ov.get('forks', 0)} | Open Issues: {ov.get('open_issues', 0)}",
        "",
        "=== EXECUTIVE SUMMARY ===",
        ai.get("executive_summary") or "",
        "",
        "=== ARCHITECTURE OVERVIEW ===",
        ai.get("architecture_summary") or "",
        "",
        "=== EXECUTION & DATA FLOW ===",
    ]
    for idx, step in enumerate(ai.get("architecture_flow") or [], start=1):
        lines.append(f"{idx}. {step}")

    lines.extend([
        "",
        "=== TECHNOLOGY STACK & DEPENDENCIES ===",
        "Tech Stack: " + ", ".join(ai.get("tech_stack") or []),
        "Languages: " + ", ".join(f"{k} ({v}%)" for k, v in (st.get("languages") or {}).items()),
        "Parsed Dependencies: " + ", ".join(st.get("frameworks_and_dependencies") or []),
        "Configuration Files: " + ", ".join(st.get("config_files") or []),
        "",
        "=== REPOSITORY STRUCTURE & ORGANIZATION ===",
        st.get("project_organization") or "",
        "Important Files: " + ", ".join(st.get("important_files") or []),
        "",
        "=== CODE QUALITY & SECURITY SUMMARY ===",
        f"Code Quality Score: {cq.get('quality_score', 'N/A')}/100",
        f"Error Handling: {cq.get('error_handling') or ''}",
        f"Maintainability: {cq.get('maintainability') or ''}",
        f"Documentation Score: {doc.get('documentation_score', 'N/A')}/100 | README Present: {doc.get('has_readme')}",
        f"Maintenance: {health.get('maintenance_indicators') or ''}",
        f"Security Scan Note: {sec.get('security_disclaimer') or ''}",
        "",
        "=== IMPORTANT FINDINGS & RECOMMENDATIONS ===",
    ])
    for item in ai.get("important_findings") or []:
        lines.append(f"- Finding: {item}")
    for rec in ai.get("recommendations") or []:
        lines.append(f"- Recommendation: {rec}")

    lines.extend([
        "",
        f"=== OVERALL ASSESSMENT (Grade {overall.get('grade', 'B')} - {overall.get('readiness', '')}) ===",
        overall.get("verdict") or "",
        "",
        "=== FILE-BY-FILE FUNCTION BREAKDOWN ===",
    ])
    for ff in payload.get("file_functions") or []:
        lines.append(f"File: {ff.get('file_path')} [{ff.get('category')}]")
        lines.append(f"Purpose: {ff.get('purpose')}")
        for fn in ff.get("key_functions") or []:
            lines.append(f"  * {fn}")
        lines.append("")

    readme_excerpt = (repo_data.get("readme_content") or "").strip()
    if readme_excerpt:
        lines.extend([
            "=== README EXCERPT ===",
            readme_excerpt[:3500],
        ])

    return "\n".join(lines).strip()


def _sync_analysis_to_project(
    payload: dict[str, Any],
    repo_data: dict[str, Any],
    user_id: str,
    access_token: Optional[str],
    existing_project_id: Optional[str],
    existing_project_title: Optional[str],
) -> tuple[Optional[str], Optional[str], bool, Optional[str], int]:
    """
    Create (or link to) an academic project in `public.projects` and upload + vector-index
    the repository knowledge document so Viva Prep, Requirement Analyzer, Paper Summarizer,
    and AI Mentor Chat can all work directly from the analyzed GitHub repository.
    Returns (project_id, project_title, auto_created_project, doc_id, chunks_count).
    """
    if not settings.is_supabase_configured():
        return existing_project_id, existing_project_title, False, None, 0

    db = _get_db_client(access_token)
    project_id = existing_project_id
    project_title = existing_project_title
    auto_created_project = False

    repo_name = str(payload.get("repo_name") or "GitHub Project").strip()
    owner = str(payload.get("owner") or "").strip()
    ai = payload.get("ai_analysis") or {}
    st = payload.get("structure") or {}

    tech_items = list(ai.get("tech_stack") or [])
    for lang in (st.get("languages") or {}).keys():
        if lang not in tech_items:
            tech_items.append(lang)
    tech_stack_str = ", ".join(tech_items[:10]) or payload.get("overview", {}).get("primary_language")

    # 1. Auto-create or reuse matching academic project when no project_id was selected
    if not project_id:
        candidate_title = repo_name[:180]
        try:
            existing_res = (
                db.table("projects")
                .select("id, title")
                .eq("user_id", user_id)
                .eq("title", candidate_title)
                .limit(1)
                .execute()
            )
            if existing_res.data:
                project_id = str(existing_res.data[0]["id"])
                project_title = existing_res.data[0]["title"]
            else:
                base_desc = (
                    f"GitHub Repository: {payload.get('repo_url')}\n\n"
                    f"{(ai.get('executive_summary') or payload.get('overview', {}).get('description') or '').strip()}"
                ).strip()
                formatted_desc = format_description_with_tech_stack(
                    base_desc[:1400], tech_stack_str
                )
                created_res = (
                    db.table("projects")
                    .insert({
                        "user_id": user_id,
                        "title": candidate_title,
                        "description": formatted_desc,
                    })
                    .execute()
                )
                if created_res.data:
                    project_id = str(created_res.data[0]["id"])
                    project_title = created_res.data[0]["title"]
                    auto_created_project = True
        except Exception as exc:
            logger.warning("Failed to auto-create project for GitHub repo %s/%s: %s", owner, repo_name, exc)
            return None, None, False, None, 0

    if not project_id:
        return None, None, False, None, 0

    # 2. Upload & vector-index structured repository knowledge document into the project
    doc_id: Optional[str] = None
    chunks_count = 0
    try:
        knowledge_text = _build_repo_knowledge_document(payload, repo_data)
        knowledge_bytes = knowledge_text.encode("utf-8")
        safe_repo = re.sub(r"[^A-Za-z0-9._-]", "_", repo_name).strip("._") or "repo"
        doc_filename = f"github_repo_{safe_repo}_context.txt"
        storage_path = f"{user_id}/{project_id}/{uuid.uuid4().hex[:12]}_{doc_filename}"

        # Clean up previous auto-generated repo context doc for the same repo in this project
        try:
            old_docs = (
                db.table("documents")
                .select("id, storage_path")
                .eq("project_id", project_id)
                .eq("user_id", user_id)
                .eq("filename", doc_filename)
                .execute()
            )
            old_paths = [d["storage_path"] for d in (old_docs.data or []) if d.get("storage_path")]
            if old_paths and settings.supabase_secret_key.strip():
                try:
                    get_supabase_admin_client().storage.from_(settings.storage_bucket).remove(old_paths)
                except Exception:
                    pass
            if old_docs.data:
                db.table("documents").delete().eq("project_id", project_id).eq(
                    "user_id", user_id
                ).eq("filename", doc_filename).execute()
        except Exception:
            pass

        if settings.supabase_secret_key.strip():
            get_supabase_admin_client().storage.from_(settings.storage_bucket).upload(
                path=storage_path,
                file=knowledge_bytes,
                file_options={"content-type": "text/plain", "upsert": "true"},
            )

        doc_insert = (
            db.table("documents")
            .insert({
                "user_id": user_id,
                "project_id": project_id,
                "filename": doc_filename,
                "storage_path": storage_path,
                "file_type": "TXT",
                "status": "processed",
            })
            .execute()
        )
        if doc_insert.data:
            doc_id = str(doc_insert.data[0]["id"])
            if settings.supabase_secret_key.strip():
                try:
                    from app.services.rag_service import index_document

                    chunks_count = index_document(
                        document_id=doc_id,
                        project_id=project_id,
                        user_id=user_id,
                        filename=doc_filename,
                        file_bytes=knowledge_bytes,
                    )
                except Exception as idx_exc:
                    logger.warning("Repo knowledge doc %s indexing deferred/skipped: %s", doc_id, idx_exc)
    except Exception as exc:
        logger.warning("Could not attach repo knowledge document to project %s: %s", project_id, exc)

    return project_id, project_title, auto_created_project, doc_id, chunks_count


def run_repository_analysis(
    repo_url: str,
    user_id: str,
    access_token: Optional[str] = None,
    project_id: Optional[str] = None,
    branch: Optional[str] = None,
    max_files: int = 45,
    include_file_functions: bool = True,
    auto_add_to_projects: bool = True,
) -> dict[str, Any]:
    """
    Execute the complete GitHub repository analysis pipeline:
    1. Validate Gemini API availability and optional academic project ownership.
    2. Parse & validate GitHub URL (SSRF / path traversal protection).
    3. Fetch repository metadata, health signals, tree, and source file snippets.
    4. Run deterministic code structure, quality, security, documentation, and health checks.
    5. Synthesize executive summary, recommendations, and per-file functions via Gemini.
    6. Persist result into Supabase `github_analyses` (scoped to user_id).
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

    # Automated deterministic inspections
    structure = analyze_structure(repo_data)
    documentation = analyze_documentation(repo_data)
    health = analyze_repository_health(repo_data, structure)
    code_quality = analyze_code_quality(repo_data, structure, documentation)
    security = analyze_security(repo_data)

    # AI synthesis (strictly separated from deterministic checks)
    try:
        ai_raw = generate_full_repository_ai_analysis(
            repo_data=repo_data,
            structure=structure,
            code_quality=code_quality,
            security=security,
            documentation=documentation,
            health=health,
            project_title=project_title,
            project_description=project_desc,
            project_tech_stack=project_tech_stack,
            include_file_functions=include_file_functions,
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

    analysis_id = str(uuid.uuid4())
    analyzed_at = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")

    overview = {
        "repo_name": repo_data["repo_name"],
        "owner": repo_data["owner"],
        "description": repo_data.get("description"),
        "primary_language": repo_data.get("primary_language"),
        "stars": repo_data.get("stars", 0),
        "forks": repo_data.get("forks", 0),
        "open_issues": repo_data.get("open_issues", 0),
        "last_updated": repo_data.get("last_updated"),
        "branch": repo_data["branch"],
        "repo_url": repo_data["repo_url"],
        "license_name": repo_data.get("license_name"),
        "total_repo_files": repo_data.get("total_repo_files", 0),
        "analyzed_files_count": len(repo_data.get("files", [])),
        "skipped_files_count": repo_data.get("skipped_files_count", 0),
    }

    ai_analysis = {
        "executive_summary": ai_raw.get("executive_summary", ""),
        "architecture_summary": ai_raw.get("architecture_summary", ""),
        "project_alignment": ai_raw.get("project_alignment"),
        "tech_stack": ai_raw.get("tech_stack", []),
        "architecture_flow": ai_raw.get("architecture_flow", []),
        "important_findings": ai_raw.get("important_findings", []),
        "improvement_opportunities": ai_raw.get("improvement_opportunities", []),
        "recommendations": ai_raw.get("recommendations", []),
        "overall_assessment": ai_raw.get("overall_assessment", {}),
        "viva_highlights": ai_raw.get("viva_highlights", []),
    }

    full_payload: dict[str, Any] = {
        "analysis_id": analysis_id,
        "saved_to_history": False,
        "report_storage_path": None,
        "analyzed_at": analyzed_at,
        "owner": repo_data["owner"],
        "repo_name": repo_data["repo_name"],
        "repo_url": repo_data["repo_url"],
        "project_id": project_id,
        "project_title": project_title,
        "auto_created_project": False,
        "indexed_document_id": None,
        "indexed_chunks_count": 0,
        "overview": overview,
        "structure": structure,
        "code_quality": code_quality,
        "security": security,
        "documentation": documentation,
        "health": health,
        "ai_analysis": ai_analysis,
        "file_functions": ai_raw.get("file_functions", []),
    }

    # Automatically add analyzed repository to user's projects and index context
    # so Viva Prep, Requirement Analyzer, Paper Summarizer, and AI Mentor Chat work on it.
    if auto_add_to_projects or project_id:
        (
            synced_project_id,
            synced_project_title,
            auto_created,
            doc_id,
            chunks_count,
        ) = _sync_analysis_to_project(
            payload=full_payload,
            repo_data=repo_data,
            user_id=user_id,
            access_token=access_token,
            existing_project_id=project_id,
            existing_project_title=project_title,
        )
        if synced_project_id:
            project_id = synced_project_id
            project_title = synced_project_title
            full_payload["project_id"] = synced_project_id
            full_payload["project_title"] = synced_project_title
            full_payload["auto_created_project"] = auto_created
            full_payload["indexed_document_id"] = doc_id
            full_payload["indexed_chunks_count"] = chunks_count

    # Attempt Supabase persistence into github_analyses
    if settings.is_supabase_configured():
        try:
            db = _get_db_client(access_token)
            insert_row = {
                "id": analysis_id,
                "user_id": user_id,
                "project_id": project_id,
                "repo_url": repo_data["repo_url"],
                "repository_name": repo_data["repo_name"],
                "owner": repo_data["owner"],
                "analysis_results": full_payload,
            }
            res = db.table("github_analyses").insert(insert_row).execute()
            if res.data:
                full_payload["saved_to_history"] = True
        except Exception as exc:
            logger.warning(
                "Could not persist analysis %s to github_analyses (migration pending or DB offline): %s",
                analysis_id,
                exc,
            )

    _cache_put(_EPHEMERAL_ANALYSIS_CACHE, (user_id, analysis_id), full_payload)
    return full_payload


def _fetch_owned_analysis(
    analysis_id: str,
    user_id: str,
    access_token: Optional[str] = None,
) -> tuple[dict[str, Any], Optional[str], bool]:
    """
    Retrieve an analysis record strictly owned by `user_id`.
    Returns (analysis_results_dict, report_storage_path, from_database).
    Raises HTTP 404 if not found or owned by another user.
    """
    if settings.is_supabase_configured():
        try:
            db = _get_db_client(access_token)
            res = (
                db.table("github_analyses")
                .select("id, user_id, analysis_results, report_storage_path, created_at")
                .eq("id", analysis_id)
                .eq("user_id", user_id)
                .limit(1)
                .execute()
            )
            if res.data:
                row = res.data[0]
                payload = dict(row.get("analysis_results") or {})
                payload["analysis_id"] = str(row["id"])
                payload["saved_to_history"] = True
                payload["report_storage_path"] = row.get("report_storage_path")
                return payload, row.get("report_storage_path"), True
        except APIError as exc:
            if "github_analyses" not in str(exc.message):
                logger.warning("Database error loading github_analyses: %s", exc.message)
        except Exception as exc:
            logger.warning("Supabase error loading github_analyses: %s", exc)

    cached = _EPHEMERAL_ANALYSIS_CACHE.get((user_id, analysis_id))
    if cached:
        return cached, cached.get("report_storage_path"), False

    raise HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail="Analysis not found or you do not have permission to access it.",
    )


def generate_and_store_report(
    analysis_id: str,
    user_id: str,
    access_token: Optional[str] = None,
) -> dict[str, Any]:
    """
    Generate a ReportLab PDF for an owned GitHub analysis, validate it,
    store it privately in Supabase Storage, and update `report_storage_path`.
    """
    analysis_data, _, from_db = _fetch_owned_analysis(
        analysis_id=analysis_id,
        user_id=user_id,
        access_token=access_token,
    )

    try:
        pdf_bytes = generate_repository_pdf_report(analysis_data)
    except PDFGenerationError as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=str(exc),
        ) from exc

    repo_name = analysis_data.get("repo_name") or "Repository"
    filename = build_pdf_filename(repo_name)
    storage_path = f"{user_id}/github-reports/{analysis_id}/{filename}"
    stored_in_supabase = False

    if settings.is_supabase_configured() and settings.supabase_secret_key.strip():
        try:
            admin_client = get_supabase_admin_client()
            admin_client.storage.from_(settings.storage_bucket).upload(
                path=storage_path,
                file=pdf_bytes,
                file_options={"content-type": "application/pdf", "upsert": "true"},
            )
            stored_in_supabase = True

            if from_db:
                db = _get_db_client(access_token)
                db.table("github_analyses").update(
                    {"report_storage_path": storage_path}
                ).eq("id", analysis_id).eq("user_id", user_id).execute()
        except Exception as exc:
            logger.warning("Supabase Storage upload skipped/failed for PDF report %s: %s", analysis_id, exc)
            stored_in_supabase = False

    _cache_put(_EPHEMERAL_PDF_CACHE, (user_id, analysis_id), (pdf_bytes, filename))
    if (user_id, analysis_id) in _EPHEMERAL_ANALYSIS_CACHE:
        _EPHEMERAL_ANALYSIS_CACHE[(user_id, analysis_id)]["report_storage_path"] = (
            storage_path if stored_in_supabase else None
        )

    return {
        "report_id": analysis_id,
        "analysis_id": analysis_id,
        "filename": filename,
        "storage_path": storage_path if stored_in_supabase else None,
        "stored_in_supabase": stored_in_supabase,
        "size_bytes": len(pdf_bytes),
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
    }


def download_report_pdf(
    report_id: str,
    user_id: str,
    access_token: Optional[str] = None,
) -> tuple[bytes, str]:
    """
    Download a previously generated PDF report strictly for its owner (`user_id`).
    Fetches from private Supabase Storage if available, or validates/renders from the
    user's owned analysis record.
    """
    analysis_data, storage_path, _ = _fetch_owned_analysis(
        analysis_id=report_id,
        user_id=user_id,
        access_token=access_token,
    )
    filename = build_pdf_filename(analysis_data.get("repo_name") or "Repository")

    # 1. Try downloading from private Supabase Storage
    if (
        storage_path
        and settings.is_supabase_configured()
        and settings.supabase_secret_key.strip()
    ):
        try:
            admin_client = get_supabase_admin_client()
            raw = admin_client.storage.from_(settings.storage_bucket).download(storage_path)
            if isinstance(raw, (bytes, bytearray)) and raw.startswith(b"%PDF-"):
                return bytes(raw), filename
        except Exception as exc:
            logger.warning("Could not download PDF from Storage (%s), falling back: %s", storage_path, exc)

    # 2. Check user-scoped ephemeral PDF cache
    cached_pdf = _EPHEMERAL_PDF_CACHE.get((user_id, report_id))
    if cached_pdf and cached_pdf[0].startswith(b"%PDF-"):
        return cached_pdf

    # 3. Regenerate cleanly from user's verified owned analysis_results
    try:
        pdf_bytes = generate_repository_pdf_report(analysis_data)
    except PDFGenerationError as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=str(exc),
        ) from exc

    _cache_put(_EPHEMERAL_PDF_CACHE, (user_id, report_id), (pdf_bytes, filename))
    return pdf_bytes, filename


def list_user_github_history(
    user_id: str,
    access_token: Optional[str] = None,
) -> list[dict[str, Any]]:
    """
    Return previous GitHub repository analyses owned by `user_id` (newest first).
    """
    items: list[dict[str, Any]] = []

    if settings.is_supabase_configured():
        try:
            db = _get_db_client(access_token)
            res = (
                db.table("github_analyses")
                .select("id, repo_url, repository_name, owner, project_id, analysis_results, report_storage_path, created_at")
                .eq("user_id", user_id)
                .order("created_at", desc=True)
                .limit(30)
                .execute()
            )
            for row in res.data or []:
                ar = row.get("analysis_results") or {}
                overview = ar.get("overview") or {}
                quality = ar.get("code_quality") or {}
                sec = ar.get("security") or {}
                overall = (ar.get("ai_analysis") or {}).get("overall_assessment") or {}

                items.append({
                    "id": str(row["id"]),
                    "repo_url": row.get("repo_url", ""),
                    "repository_name": row.get("repository_name", "Repository"),
                    "owner": row.get("owner") or overview.get("owner", ""),
                    "project_id": row.get("project_id"),
                    "primary_language": overview.get("primary_language"),
                    "grade": overall.get("grade"),
                    "quality_score": quality.get("quality_score"),
                    "security_findings_count": sec.get("total_findings"),
                    "has_report": bool(row.get("report_storage_path")),
                    "created_at": row.get("created_at"),
                })
            return items
        except Exception as exc:
            logger.warning("Could not query github_analyses history (migration pending or offline): %s", exc)

    # Fallback: return user's own ephemeral analyses from current process
    for (uid, aid), ar in reversed(list(_EPHEMERAL_ANALYSIS_CACHE.items())):
        if uid != user_id:
            continue
        overview = ar.get("overview") or {}
        quality = ar.get("code_quality") or {}
        sec = ar.get("security") or {}
        overall = (ar.get("ai_analysis") or {}).get("overall_assessment") or {}
        items.append({
            "id": aid,
            "repo_url": ar.get("repo_url", ""),
            "repository_name": ar.get("repo_name", "Repository"),
            "owner": ar.get("owner", ""),
            "project_id": ar.get("project_id"),
            "primary_language": overview.get("primary_language"),
            "grade": overall.get("grade"),
            "quality_score": quality.get("quality_score"),
            "security_findings_count": sec.get("total_findings"),
            "has_report": bool(ar.get("report_storage_path") or (uid, aid) in _EPHEMERAL_PDF_CACHE),
            "created_at": ar.get("analyzed_at"),
        })

    return items


def get_user_analysis_by_id(
    analysis_id: str,
    user_id: str,
    access_token: Optional[str] = None,
) -> dict[str, Any]:
    """Fetch full analysis results for a specific history item owned by `user_id`."""
    payload, _, _ = _fetch_owned_analysis(
        analysis_id=analysis_id,
        user_id=user_id,
        access_token=access_token,
    )
    return payload
