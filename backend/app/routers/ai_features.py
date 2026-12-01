import logging
from fastapi import APIRouter, Depends, status

from app.core.security import AuthenticatedUser, get_current_user
from app.schemas import (
    DashboardStatsResponse,
    GitHubRepoAnalyzeRequest,
    GitHubRepoAnalyzeResponse,
    RequirementAnalysisResponse,
    ResearchPaperSummaryResponse,
    VivaQuestionRequest,
    VivaQuestionsResponse,
)
from app.services.ai_tools_service import (
    analyze_github_repository,
    analyze_project_requirements,
    get_user_dashboard_stats,
    generate_viva_for_project,
    summarize_project_document,
)

logger = logging.getLogger(__name__)

router = APIRouter(tags=["AI Features & Dashboard"])


@router.post(
    "/api/projects/{project_id}/ai/analyze-requirements",
    response_model=RequirementAnalysisResponse,
    status_code=status.HTTP_200_OK,
    summary="Analyze project requirements, objectives, and detect gaps",
)
def api_analyze_requirements(
    project_id: str,
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    """
    Step 9A: Requirement Analyzer.
    Examines project metadata and uploaded documentation to extract objectives,
    functional & non-functional requirements, technical requirements, missing gaps,
    unclear statements, and actionable recommendations.
    """
    return analyze_project_requirements(
        project_id=project_id,
        user_id=current_user.id,
    )


@router.post(
    "/api/projects/{project_id}/documents/{document_id}/summarize",
    response_model=ResearchPaperSummaryResponse,
    status_code=status.HTTP_200_OK,
    summary="Summarize an academic research paper or project report",
)
def api_summarize_document(
    project_id: str,
    document_id: str,
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    """
    Step 9B: Research Paper Summarizer.
    Analyzes an uploaded document to extract title, abstract summary, problem statement,
    methodology, technologies used, key findings, limitations, future scope,
    and flags missing information.
    """
    return summarize_project_document(
        project_id=project_id,
        user_id=current_user.id,
        document_id=document_id,
    )


@router.post(
    "/api/projects/{project_id}/ai/viva-questions",
    response_model=VivaQuestionsResponse,
    status_code=status.HTTP_200_OK,
    summary="Generate project-specific viva voce defense questions and answers",
)
def api_generate_viva_questions(
    project_id: str,
    payload: VivaQuestionRequest | None = None,
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    """
    Step 9C: Viva Question Generator.
    Produces authentic examiner questions across Beginner, Intermediate, and Advanced tiers,
    covering Architecture, Database/Backend, AI/Implementation, and Technical concepts,
    complete with in-depth model answers.
    """
    difficulty = payload.difficulty if payload else "all"
    focus_topic = payload.focus_topic if payload else None
    return generate_viva_for_project(
        project_id=project_id,
        user_id=current_user.id,
        difficulty=difficulty,
        focus_topic=focus_topic,
    )


@router.get(
    "/api/dashboard/stats",
    response_model=DashboardStatsResponse,
    status_code=status.HTTP_200_OK,
    summary="Get user dashboard metrics, recent projects, and activity",
)
def api_get_dashboard_stats(
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    """
    Step 10: Unified dashboard metrics, project counts, chat sessions, and activity timeline.
    """
    return get_user_dashboard_stats(user_id=current_user.id)


@router.post(
    "/api/ai/github-analyze",
    response_model=GitHubRepoAnalyzeResponse,
    status_code=status.HTTP_200_OK,
    summary="Analyze a GitHub repository and explain the function of each file",
)
def api_analyze_github_repo(
    payload: GitHubRepoAnalyzeRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    """
    GitHub Repository Analyzer:
    Fetches repository structure and source files, analyzes overall architecture
    (and alignment with an optional academic project), and returns a file-by-file
    breakdown of purposes and key functions.
    """
    return analyze_github_repository(
        repo_url=payload.repo_url,
        user_id=current_user.id,
        project_id=payload.project_id,
        branch=payload.branch,
        max_files=payload.max_files,
    )


@router.post(
    "/api/projects/{project_id}/ai/github-analyze",
    response_model=GitHubRepoAnalyzeResponse,
    status_code=status.HTTP_200_OK,
    summary="Analyze a GitHub repository in context of a specific project",
)
def api_analyze_project_github_repo(
    project_id: str,
    payload: GitHubRepoAnalyzeRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    """
    Project-scoped GitHub Repository Analyzer:
    Analyzes the provided GitHub repository and evaluates its architecture,
    file functions, and alignment with the selected project.
    """
    return analyze_github_repository(
        repo_url=payload.repo_url,
        user_id=current_user.id,
        project_id=project_id,
        branch=payload.branch,
        max_files=payload.max_files,
    )

