import re
from datetime import datetime
from pydantic import BaseModel, Field


class HealthResponse(BaseModel):
    """Response schema for GET /api/health."""

    status: str
    application: str


class SupabaseConnectionChecks(BaseModel):
    """Individual checks reported by GET /api/connection/supabase."""

    credentials_configured: bool
    client_initialized: bool
    query_executed: bool


class SupabaseConnectionResponse(BaseModel):
    """Response schema for GET /api/connection/supabase."""

    connected: bool
    error_type: str | None = None
    checks: SupabaseConnectionChecks
    message: str


class AuthUserResponse(BaseModel):
    """Response schema for GET /api/auth/me."""

    id: str
    email: str | None = None
    full_name: str | None = None


class ProfileResponse(BaseModel):
    """Response schema for GET /api/auth/profile."""

    id: str
    full_name: str | None = None
    email: str | None = None
    created_at: datetime | str | None = None


class LogoutResponse(BaseModel):
    """Response schema for POST /api/auth/logout."""

    message: str


# ==========================================
# Step 5: Project Schemas
# ==========================================


class ProjectCreate(BaseModel):
    """Payload to create a new project."""

    title: str = Field(..., min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=2000)
    tech_stack: str | None = Field(default=None, max_length=500)


class ProjectUpdate(BaseModel):
    """Payload to update an existing project."""

    title: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=2000)
    tech_stack: str | None = Field(default=None, max_length=500)


class DocumentResponse(BaseModel):
    """Document record metadata."""

    id: str
    user_id: str
    project_id: str
    filename: str
    storage_path: str
    file_type: str
    status: str
    created_at: datetime | str | None = None
    extracted_characters: int | None = None


class ProjectResponse(BaseModel):
    """Project list summary response."""

    id: str
    user_id: str
    title: str
    description: str | None = None
    tech_stack: str | None = None
    created_at: datetime | str | None = None
    updated_at: datetime | str | None = None
    document_count: int = 0


class ProjectDetailResponse(BaseModel):
    """Project detail response with attached documents."""

    id: str
    user_id: str
    title: str
    description: str | None = None
    tech_stack: str | None = None
    created_at: datetime | str | None = None
    updated_at: datetime | str | None = None
    documents: list[DocumentResponse] = []


class DocumentDownloadResponse(BaseModel):
    """Secure signed URL response for downloading a document."""

    id: str
    filename: str
    download_url: str
    expires_in: int


def parse_description_and_tech_stack(raw_desc: str | None) -> tuple[str | None, str | None]:
    """Helper to parse tech stack tag if embedded inside project description."""
    if not raw_desc:
        return None, None
    match = re.search(r"\[Tech Stack:\s*(.*?)\]$", raw_desc, flags=re.DOTALL)
    if match:
        tech_stack = match.group(1).strip()
        clean_desc = raw_desc[: match.start()].strip()
        return (clean_desc or None), (tech_stack or None)
    return raw_desc, None


def format_description_with_tech_stack(desc: str | None, tech_stack: str | None) -> str | None:
    """Helper to embed tech stack into description cleanly."""
    clean_desc, _ = parse_description_and_tech_stack(desc)
    ts = (tech_stack or "").strip()
    if ts:
        if clean_desc:
            return f"{clean_desc}\n\n[Tech Stack: {ts}]"
        return f"[Tech Stack: {ts}]"
    return clean_desc


# ==========================================
# Step 7 & Step 8: RAG & Chat Schemas
# ==========================================


class ChatSourceItem(BaseModel):
    """Source reference citation for an AI response."""

    document_id: str
    filename: str
    page_number: int | None = None
    similarity: float = 0.0
    snippet: str


class ChatMessageRequest(BaseModel):
    """Payload to send a message to the AI Mentor."""

    message: str = Field(..., min_length=1, max_length=4000)
    chat_id: str | None = None


class ChatMessageResponse(BaseModel):
    """Response containing AI answer and citations."""

    id: str | None = None
    chat_id: str
    role: str
    content: str
    created_at: datetime | str | None = None
    sources: list[ChatSourceItem] = []


class ChatSessionCreate(BaseModel):
    """Payload to create a new chat conversation."""

    title: str | None = Field(default=None, max_length=100)


class ChatSessionResponse(BaseModel):
    """Summary of a chat session."""

    id: str
    project_id: str
    title: str
    created_at: datetime | str | None = None


class RAGStatusResponse(BaseModel):
    """Status of the RAG pipeline for a project."""

    is_ai_configured: bool
    documents_total: int
    chunks_total: int
    message: str


class DocumentIndexResponse(BaseModel):
    """Result of document chunking and vector indexing."""

    document_id: str
    filename: str
    chunks_indexed: int
    status: str
    message: str


# ==========================================
# Step 9 & Step 10: Additional AI Modules & Dashboard
# ==========================================


class FunctionalRequirement(BaseModel):
    """A functional requirement item with priority."""

    title: str
    description: str
    priority: str = "High"


class NonFunctionalRequirement(BaseModel):
    """A non-functional requirement item categorized by quality attribute."""

    category: str
    description: str


class TechnicalRequirement(BaseModel):
    """Technical architecture and stack requirement item."""

    area: str
    detail: str


class MissingRequirement(BaseModel):
    """Critical gap or missing requirement identified by AI."""

    issue: str
    importance: str = "Moderate"
    impact: str


class UnclearStatement(BaseModel):
    """Vague or ambiguous requirement needing clarification."""

    statement: str
    ambiguity: str
    clarification_needed: str


class RequirementAnalysisResponse(BaseModel):
    """Structured report returned by the Requirement Analyzer."""

    project_id: str
    project_title: str
    summary: str
    completeness_score: int
    objectives: list[str] = []
    functional_requirements: list[FunctionalRequirement] = []
    non_functional_requirements: list[NonFunctionalRequirement] = []
    technical_requirements: list[TechnicalRequirement] = []
    missing_requirements: list[MissingRequirement] = []
    unclear_statements: list[UnclearStatement] = []
    recommendations: list[str] = []
    sources: list[ChatSourceItem] = []


class ResearchPaperSummaryResponse(BaseModel):
    """Structured academic summary returned by the Research Paper Summarizer."""

    document_id: str
    filename: str
    title: str
    abstract_summary: str
    problem_statement: str
    methodology: str
    technologies_used: list[str] = []
    key_findings: list[str] = []
    limitations: list[str] = []
    future_scope: str
    missing_information: list[str] = []
    overall_summary: str
    source_chunk_count: int = 0


class VivaQuestionItem(BaseModel):
    """A single viva defense question with detailed model answer."""

    id: int
    category: str  # Technical, Architecture, Database & Backend, AI & Implementation
    difficulty: str  # Beginner, Intermediate, Advanced
    question: str
    answer: str
    key_points: list[str] = []
    source_reference: str | None = None


class VivaQuestionRequest(BaseModel):
    """Request payload to generate viva questions."""

    difficulty: str = "all"  # all, beginner, intermediate, advanced
    focus_topic: str | None = None


class VivaQuestionsResponse(BaseModel):
    """List of generated viva questions with answers."""

    project_id: str
    project_title: str
    difficulty_filter: str
    total_questions: int
    questions: list[VivaQuestionItem] = []


class ActivityItem(BaseModel):
    """Recent student activity item."""

    type: str  # "project_created", "document_uploaded", "chat_message", "analysis_run"
    title: str
    description: str
    timestamp: datetime | str | None = None


class DashboardStatsResponse(BaseModel):
    """Dashboard statistics and activity summary."""

    total_projects: int
    total_documents: int
    total_chats: int
    recent_projects: list[ProjectResponse] = []
    recent_chats: list[ChatSessionResponse] = []
    recent_activity: list[ActivityItem] = []


# ==========================================
# GitHub Repository Analyzer Schemas
# ==========================================


class GitHubRepoAnalyzeRequest(BaseModel):
    """Request payload to analyze a public GitHub repository."""

    repo_url: str = Field(..., min_length=3, max_length=500)
    project_id: str | None = None
    branch: str | None = Field(default=None, max_length=150)
    max_files: int = Field(default=60, ge=5, le=120)


class GitHubFileFunctionItem(BaseModel):
    """Detailed analysis of a single repository file and its functions."""

    file_path: str
    category: str = "Source File"
    purpose: str
    key_functions: list[str] = []
    dependencies: list[str] = []


class GitHubRepoAnalyzeResponse(BaseModel):
    """Structured analysis of a GitHub repository with per-file breakdown."""

    owner: str
    repo_name: str
    branch: str
    repo_url: str
    description: str | None = None
    primary_language: str | None = None
    stars: int = 0
    project_id: str | None = None
    project_title: str | None = None
    total_repo_files: int = 0
    analyzed_files_count: int = 0
    skipped_files_count: int = 0
    architecture_summary: str
    project_alignment: str | None = None
    tech_stack: list[str] = []
    architecture_flow: list[str] = []
    file_functions: list[GitHubFileFunctionItem] = []
    viva_highlights: list[str] = []


# ==========================================
# Full GitHub Repository Analyzer & PDF Reports
# ==========================================


class GitHubAnalyzePayload(BaseModel):
    """Payload for POST /api/github/analyze."""

    repo_url: str = Field(..., min_length=3, max_length=500)
    project_id: str | None = None
    branch: str | None = Field(default=None, max_length=150)
    max_files: int = Field(default=45, ge=5, le=100)
    include_file_functions: bool = True
    auto_add_to_projects: bool = True


class GitHubOverviewSchema(BaseModel):
    """Repository overview metadata fetched from GitHub API."""

    repo_name: str
    owner: str
    description: str | None = None
    primary_language: str | None = None
    stars: int = 0
    forks: int = 0
    open_issues: int = 0
    last_updated: str | None = None
    branch: str = "main"
    repo_url: str
    license_name: str | None = None
    total_repo_files: int = 0
    analyzed_files_count: int = 0
    skipped_files_count: int = 0


class GitHubDirCount(BaseModel):
    name: str
    file_count: int


class GitHubStructureSchema(BaseModel):
    top_level_dirs: list[GitHubDirCount] = []
    root_files: list[str] = []
    important_files: list[str] = []
    config_files: list[str] = []
    test_files_count: int = 0
    languages: dict[str, float] = {}
    frameworks_and_dependencies: list[str] = []
    dependency_notes: list[str] = []
    project_organization: str = ""


class GitHubQualitySmell(BaseModel):
    category: str
    severity: str
    finding: str
    evidence: str


class GitHubCodeQualitySchema(BaseModel):
    quality_score: int = 0
    inspected_code_files: int = 0
    code_organization: str = ""
    naming_conventions: str = ""
    duplicate_code_indicators: str = ""
    error_handling: str = ""
    maintainability: str = ""
    potential_code_smells: list[GitHubQualitySmell] = []


class GitHubSecurityFinding(BaseModel):
    type: str
    severity: str
    file_path: str | None = None
    line_number: int | None = None
    detail: str


class GitHubSecuritySchema(BaseModel):
    total_findings: int = 0
    inspected_files_count: int = 0
    secret_findings: list[GitHubSecurityFinding] = []
    unsafe_patterns: list[GitHubSecurityFinding] = []
    insecure_configs: list[GitHubSecurityFinding] = []
    dependency_warnings: list[str] = []
    security_disclaimer: str = ""


class GitHubDocumentationSchema(BaseModel):
    has_readme: bool = False
    readme_path: str | None = None
    has_project_description: bool = False
    has_install_instructions: bool = False
    has_usage_instructions: bool = False
    has_api_docs: bool = False
    has_contributing_guidelines: bool = False
    documentation_score: int = 0
    notes: list[str] = []


class GitHubCommitSummary(BaseModel):
    sha: str = ""
    message: str = ""
    date: str = ""


class GitHubHealthSchema(BaseModel):
    commit_activity: str = ""
    recent_commits: list[GitHubCommitSummary] = []
    commits_available: bool = False
    contributors: str = ""
    contributor_count: int | None = None
    contributors_available: bool = False
    branch_info: str = ""
    branches_available: bool = False
    maintenance_indicators: str = ""
    dependency_management: str = ""
    license_name: str = ""


class GitHubOverallAssessmentSchema(BaseModel):
    grade: str = "B"
    readiness: str = "Evaluated"
    verdict: str = ""


class GitHubAIAnalysisSchema(BaseModel):
    executive_summary: str = ""
    architecture_summary: str = ""
    project_alignment: str | None = None
    tech_stack: list[str] = []
    architecture_flow: list[str] = []
    important_findings: list[str] = []
    improvement_opportunities: list[str] = []
    recommendations: list[str] = []
    overall_assessment: GitHubOverallAssessmentSchema = Field(
        default_factory=GitHubOverallAssessmentSchema
    )
    viva_highlights: list[str] = []


class GitHubFullAnalysisResponse(BaseModel):
    """Complete analysis payload combining deterministic checks and Gemini insights."""

    analysis_id: str
    saved_to_history: bool = False
    report_storage_path: str | None = None
    analyzed_at: str
    owner: str
    repo_name: str
    repo_url: str
    project_id: str | None = None
    project_title: str | None = None
    auto_created_project: bool = False
    indexed_document_id: str | None = None
    indexed_chunks_count: int = 0
    overview: GitHubOverviewSchema
    structure: GitHubStructureSchema
    code_quality: GitHubCodeQualitySchema
    security: GitHubSecuritySchema
    documentation: GitHubDocumentationSchema
    health: GitHubHealthSchema
    ai_analysis: GitHubAIAnalysisSchema
    file_functions: list[GitHubFileFunctionItem] = []


class GitHubReportCreateResponse(BaseModel):
    """Metadata returned after generating a PDF report for an analysis."""

    report_id: str
    analysis_id: str
    filename: str
    storage_path: str | None = None
    stored_in_supabase: bool = False
    size_bytes: int
    generated_at: str


class GitHubHistoryItem(BaseModel):
    """Summary entry for a stored GitHub analysis in user history."""

    id: str
    repo_url: str
    repository_name: str
    owner: str = ""
    project_id: str | None = None
    primary_language: str | None = None
    grade: str | None = None
    quality_score: int | None = None
    security_findings_count: int | None = None
    has_report: bool = False
    created_at: datetime | str | None = None
