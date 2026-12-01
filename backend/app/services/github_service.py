from concurrent.futures import ThreadPoolExecutor, as_completed
import logging
import re
from typing import Any, Optional
from urllib.parse import urlparse

from fastapi import HTTPException, status
import httpx

from app.core.config import settings

logger = logging.getLogger(__name__)

# Directories and lockfiles/binaries to ignore during repo code scanning
IGNORED_DIR_PARTS = {
    "node_modules",
    "venv",
    ".venv",
    "env",
    "__pycache__",
    ".git",
    ".github",
    "dist",
    "build",
    ".next",
    ".nuxt",
    "coverage",
    "target",
    "vendor",
    ".idea",
    ".vscode",
    ".pytest_cache",
    ".mypy_cache",
}

IGNORED_FILENAMES = {
    "package-lock.json",
    "yarn.lock",
    "pnpm-lock.yaml",
    "poetry.lock",
    "cargo.lock",
    "composer.lock",
    ".ds_store",
    "thumbs.db",
}

IGNORED_EXTENSIONS = {
    ".png",
    ".jpg",
    ".jpeg",
    ".gif",
    ".webp",
    ".ico",
    ".svg",
    ".bmp",
    ".pdf",
    ".docx",
    ".doc",
    ".xlsx",
    ".pptx",
    ".zip",
    ".tar",
    ".gz",
    ".rar",
    ".7z",
    ".woff",
    ".woff2",
    ".ttf",
    ".eot",
    ".otf",
    ".exe",
    ".dll",
    ".so",
    ".dylib",
    ".pyc",
    ".pyo",
    ".class",
    ".jar",
    ".mp4",
    ".mp3",
    ".wav",
    ".avi",
    ".mov",
    ".db",
    ".sqlite",
    ".sqlite3",
    ".bin",
}

# Priority weight for ordering files when a repo exceeds max_files
PRIORITY_EXTENSIONS = {
    ".py": 1,
    ".js": 1,
    ".jsx": 1,
    ".ts": 1,
    ".tsx": 1,
    ".java": 1,
    ".go": 1,
    ".rs": 1,
    ".cpp": 1,
    ".c": 1,
    ".cs": 1,
    ".php": 1,
    ".rb": 1,
    ".sql": 2,
    ".html": 2,
    ".css": 3,
    ".json": 3,
    ".yaml": 3,
    ".yml": 3,
    ".toml": 3,
    ".md": 4,
}


def parse_github_url(repo_url: str) -> tuple[str, str, Optional[str]]:
    """
    Parse a GitHub repository URL or 'owner/repo' shorthand.
    Supports:
    - https://github.com/owner/repo
    - https://github.com/owner/repo.git
    - https://github.com/owner/repo/tree/branch-name
    - owner/repo
    Returns (owner, repo_name, optional_branch).
    """
    cleaned = (repo_url or "").strip().rstrip("/")
    if not cleaned:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please provide a valid GitHub repository URL.",
        )

    # Support shorthand "owner/repo"
    if "://" not in cleaned and not cleaned.lower().startswith("github.com"):
        parts = [p for p in cleaned.split("/") if p]
        if len(parts) == 2 and all(re.match(r"^[A-Za-z0-9_.-]+$", p) for p in parts):
            owner, repo = parts[0], parts[1].removesuffix(".git")
            return owner, repo, None

    if "://" not in cleaned:
        cleaned = f"https://{cleaned}"

    parsed = urlparse(cleaned)
    host = (parsed.netloc or "").lower()
    if host not in {"github.com", "www.github.com"}:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="URL must point to a valid GitHub repository (github.com/owner/repo).",
        )

    path_parts = [p for p in parsed.path.split("/") if p]
    if len(path_parts) < 2:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid GitHub repository URL. Expected format: https://github.com/owner/repo",
        )

    owner = path_parts[0]
    repo = path_parts[1].removesuffix(".git")

    branch = None
    if len(path_parts) >= 4 and path_parts[2] == "tree":
        branch = "/".join(path_parts[3:])

    if not re.match(r"^[A-Za-z0-9_.-]+$", owner) or not re.match(r"^[A-Za-z0-9_.-]+$", repo):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Repository owner or name contains invalid characters.",
        )

    return owner, repo, branch


def _should_ignore_path(path: str) -> bool:
    """Determine if a repository file path should be skipped (binaries, vendor dirs, lockfiles)."""
    lower_path = path.lower()
    parts = lower_path.split("/")

    # Ignore files inside vendor/build directories
    if any(part in IGNORED_DIR_PARTS for part in parts[:-1]):
        return True

    filename = parts[-1]
    if filename in IGNORED_FILENAMES:
        return True

    # Ignore minified assets & sourcemaps
    if filename.endswith(".min.js") or filename.endswith(".min.css") or filename.endswith(".map"):
        return True

    # Ignore binary extensions
    dot_idx = filename.rfind(".")
    if dot_idx != -1:
        ext = filename[dot_idx:]
        if ext in IGNORED_EXTENSIONS:
            return True

    return False


def _file_priority_key(path: str) -> tuple[int, int, str]:
    """Rank files so entry points, README, configs, and source code are inspected first."""
    lower = path.lower()
    filename = lower.split("/")[-1]

    if filename in {"readme.md", "package.json", "requirements.txt", "pyproject.toml", "dockerfile"}:
        return (0, len(path), path)
    if filename in {"main.py", "app.py", "index.js", "index.ts", "app.jsx", "app.tsx", "server.js"}:
        return (0, len(path), path)

    dot_idx = filename.rfind(".")
    ext = filename[dot_idx:] if dot_idx != -1 else ""
    weight = PRIORITY_EXTENSIONS.get(ext, 5)
    return (weight, len(path), path)


def _github_headers() -> dict[str, str]:
    """Build headers for GitHub REST API requests, including optional token."""
    headers = {
        "Accept": "application/vnd.github+json",
        "User-Agent": "ProjectMentorAI-RepoAnalyzer/1.0",
    }
    if settings.github_token.strip():
        headers["Authorization"] = f"Bearer {settings.github_token.strip()}"
    return headers


def _fetch_raw_file(
    client: httpx.Client,
    owner: str,
    repo: str,
    branch: str,
    path: str,
    max_chars: int = 2500,
) -> tuple[str, str]:
    """Download a single raw file from GitHub and return (path, truncated_content)."""
    raw_url = f"https://raw.githubusercontent.com/{owner}/{repo}/{branch}/{path}"
    try:
        resp = client.get(raw_url)
        if resp.status_code != 200:
            return path, ""
        # Decode safely as UTF-8 text
        text = resp.content.decode("utf-8", errors="replace").strip()
        if len(text) > max_chars:
            text = text[:max_chars] + "\n... [truncated for analysis]"
        return path, text
    except Exception as exc:
        logger.debug("Failed to fetch raw file %s: %s", path, exc)
        return path, ""


def fetch_github_repo_contents(
    owner: str,
    repo: str,
    branch: Optional[str] = None,
    max_files: int = 60,
) -> dict[str, Any]:
    """
    Fetch repository metadata, complete file tree, and source file snippets
    for all relevant non-binary files in a public GitHub repository.
    """
    headers = _github_headers()
    timeout = httpx.Timeout(20.0, connect=10.0)

    try:
        with httpx.Client(headers=headers, timeout=timeout, follow_redirects=True) as client:
            # 1. Fetch repository metadata
            repo_resp = client.get(f"https://api.github.com/repos/{owner}/{repo}")
            if repo_resp.status_code == 404:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"GitHub repository '{owner}/{repo}' was not found or is private.",
                )
            if repo_resp.status_code in (403, 429):
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail="GitHub API rate limit exceeded. Configure GITHUB_TOKEN or try again shortly.",
                )
            if repo_resp.status_code >= 400:
                raise HTTPException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    detail=f"GitHub API returned unexpected error ({repo_resp.status_code}).",
                )

            repo_meta = repo_resp.json()
            resolved_branch = branch or repo_meta.get("default_branch") or "main"

            # 2. Fetch recursive git tree for the branch
            tree_resp = client.get(
                f"https://api.github.com/repos/{owner}/{repo}/git/trees/{resolved_branch}?recursive=1"
            )
            if tree_resp.status_code == 404:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"Branch '{resolved_branch}' not found in '{owner}/{repo}'.",
                )
            if tree_resp.status_code in (403, 429):
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail="GitHub API rate limit exceeded while reading repository tree.",
                )
            if tree_resp.status_code >= 400:
                raise HTTPException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    detail=f"Failed to read GitHub repository tree ({tree_resp.status_code}).",
                )

            tree_data = tree_resp.json()
            all_blobs = [
                item["path"]
                for item in tree_data.get("tree", [])
                if item.get("type") == "blob" and item.get("path")
            ]

            if not all_blobs:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="The repository appears to be empty (no files found).",
                )

            # 3. Filter out vendor directories, binaries, and lockfiles
            eligible_paths = [p for p in all_blobs if not _should_ignore_path(p)]
            eligible_paths.sort(key=_file_priority_key)

            selected_paths = eligible_paths[:max_files]
            skipped_count = len(all_blobs) - len(selected_paths)

            # 4. Concurrently fetch raw contents of selected files
            file_contents: dict[str, str] = {}
            with ThreadPoolExecutor(max_workers=8) as pool:
                futures = [
                    pool.submit(_fetch_raw_file, client, owner, repo, resolved_branch, path)
                    for path in selected_paths
                ]
                for fut in as_completed(futures):
                    fpath, content = fut.result()
                    if content:
                        file_contents[fpath] = content

            ordered_files = [
                {"path": path, "content": file_contents[path]}
                for path in selected_paths
                if path in file_contents
            ]

            return {
                "owner": owner,
                "repo_name": repo_meta.get("name", repo),
                "branch": resolved_branch,
                "repo_url": repo_meta.get("html_url", f"https://github.com/{owner}/{repo}"),
                "description": repo_meta.get("description"),
                "primary_language": repo_meta.get("language"),
                "stars": int(repo_meta.get("stargazers_count") or 0),
                "total_repo_files": len(all_blobs),
                "eligible_files": eligible_paths,
                "files": ordered_files,
                "skipped_files_count": skipped_count,
            }

    except HTTPException:
        raise
    except httpx.TimeoutException as exc:
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail="Timed out while fetching repository contents from GitHub.",
        ) from exc
    except httpx.RequestError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Network error while contacting GitHub: {exc}",
        ) from exc
