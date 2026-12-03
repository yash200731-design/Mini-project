from typing import Any
from fastapi import APIRouter, Depends, HTTPException, Response, status

from app.core.security import AuthenticatedUser, get_current_user
from app.schemas import (
    GitHubAnalyzePayload,
    GitHubFullAnalysisResponse,
    GitHubHistoryItem,
    GitHubReportCreateResponse,
)
from app.services.pdf_report_service import (
    PDFGenerationError,
    build_pdf_filename,
    generate_repository_pdf_report,
)
from app.services.repository_analyzer import (
    download_report_pdf,
    generate_and_store_report,
    get_user_analysis_by_id,
    list_user_github_history,
    run_repository_analysis,
)

router = APIRouter(prefix="/api/github", tags=["GitHub Repository Analyzer"])


def _pdf_response(pdf_bytes: bytes, filename: str) -> Response:
    """Return a validated binary PDF Response with proper download headers."""
    if not pdf_bytes or not pdf_bytes.startswith(b"%PDF-"):
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Generated PDF failed integrity verification.",
        )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.post(
    "/analyze",
    response_model=GitHubFullAnalysisResponse,
    status_code=status.HTTP_200_OK,
    summary="Analyze a public GitHub repository for quality, security, docs, health, and AI insights",
)
def api_github_analyze(
    payload: GitHubAnalyzePayload,
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    """
    Validate a public GitHub repository URL, fetch metadata & prioritized source files,
    run automated structure/quality/security/documentation/health checks, synthesize AI insights
    via Gemini, and persist results to the authenticated user's history.
    """
    return run_repository_analysis(
        repo_url=payload.repo_url,
        user_id=current_user.id,
        access_token=current_user.access_token,
        project_id=payload.project_id,
        branch=payload.branch,
        max_files=payload.max_files,
        include_file_functions=payload.include_file_functions,
        auto_add_to_projects=payload.auto_add_to_projects,
    )


@router.post(
    "/report/direct-download",
    status_code=status.HTTP_200_OK,
    summary="Render and download a PDF directly from an authenticated user's active analysis payload",
)
def api_github_direct_download_report(
    analysis_payload: dict[str, Any],
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    """
    Fallback PDF download endpoint when history persistence is pending SQL migration
    or server memory reset between analysis and download.
    """
    _ = current_user
    try:
        pdf_bytes = generate_repository_pdf_report(analysis_payload)
    except PDFGenerationError as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=str(exc),
        ) from exc

    repo_name = str(analysis_payload.get("repo_name") or "Repository")
    filename = build_pdf_filename(repo_name)
    return _pdf_response(pdf_bytes, filename)


@router.post(
    "/report/{analysis_id}",
    response_model=GitHubReportCreateResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Generate and store a professional PDF report for an existing GitHub analysis",
)
def api_github_create_report(
    analysis_id: str,
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    """
    Generate a ReportLab PDF report for an analysis owned by the current user,
    validate the PDF output, and store it in private Supabase Storage.
    """
    return generate_and_store_report(
        analysis_id=analysis_id,
        user_id=current_user.id,
        access_token=current_user.access_token,
    )


@router.get(
    "/history",
    response_model=list[GitHubHistoryItem],
    status_code=status.HTTP_200_OK,
    summary="List the authenticated user's GitHub repository analysis history",
)
def api_github_history(
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    """
    Return previous GitHub analyses belonging strictly to the authenticated user.
    """
    return list_user_github_history(
        user_id=current_user.id,
        access_token=current_user.access_token,
    )


@router.get(
    "/history/{analysis_id}",
    response_model=GitHubFullAnalysisResponse,
    status_code=status.HTTP_200_OK,
    summary="Fetch full details for a single saved GitHub repository analysis",
)
def api_github_history_detail(
    analysis_id: str,
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    """
    Retrieve the complete analysis payload for a history item owned by the current user.
    """
    return get_user_analysis_by_id(
        analysis_id=analysis_id,
        user_id=current_user.id,
        access_token=current_user.access_token,
    )


@router.get(
    "/report/{report_id}/download",
    status_code=status.HTTP_200_OK,
    summary="Download the generated PDF report for an owned GitHub analysis",
)
def api_github_download_report(
    report_id: str,
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    """
    Enforce user ownership and return the validated PDF report with filename:
    ProjectMentor_GitHub_Report_<RepositoryName>.pdf
    """
    pdf_bytes, filename = download_report_pdf(
        report_id=report_id,
        user_id=current_user.id,
        access_token=current_user.access_token,
    )
    return _pdf_response(pdf_bytes, filename)
