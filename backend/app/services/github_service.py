from concurrent.futures import ThreadPoolExecutor, as_completed
import logging
import re
from typing import Any, Optional
from urllib.parse import urlparse

from fastapi import HTTPException, status
import httpx

from app.core.config import settings

logger = logging.getLogger(__name__)

# Maximum repository size allowed for inspection (500 MB in KB)
MAX_REPO_SIZE_KB = 512_000
# Maximum cumulative text downloaded across source files to keep memory bounded
MAX_TOTAL_DOWNLOAD_CHARS = 240_000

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


def _validate_identifier(value: str, label: str) -> None:
    """Validate GitHub owner, repo, or branch segment against path traversal and SSRF."""
    if not value or ".." in value or "\\" in value:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid GitHub {label}: path traversal or illegal characters detected.",
        )
    if not re.match(r"^[A-Za-z0-9._-]+$", value):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Repository {label} contains invalid characters.",
        )


def parse_github_url(repo_url: str) -> tuple[str, str, Optional[str]]:
    """
    Strictly parse a public GitHub repository URL or 'owner/repo' shorthand.
    Prevents SSRF, arbitrary hosts, private IP access, and path traversal.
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

    if "\\" in cleaned or ".." in cleaned or "@" in cleaned:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid GitHub repository URL format.",
        )

    # Support shorthand "owner/repo"
    if "://" not in cleaned and not cleaned.lower().startswith(("github.com", "www.github.com")):
        parts = [p for p in cleaned.split("/") if p]
        if len(parts) == 2:
            owner, repo = parts[0], parts[1].removesuffix(".git")
            _validate_identifier(owner, "owner")
            _validate_identifier(repo, "name")
            return owner, repo, None
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="URL must point to a valid GitHub repository (https://github.com/owner/repo).",
        )

    if "://" not in cleaned:
        cleaned = f"https://{cleaned}"

    parsed = urlparse(cleaned)
    if parsed.scheme not in {"https", "http"}:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only HTTP/HTTPS GitHub repository URLs are permitted.",
        )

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
    _validate_identifier(owner, "owner")
    _validate_identifier(repo, "name")

    branch = None
    if len(path_parts) >= 4 and path_parts[2] == "tree":
        branch = "/".join(path_parts[3:])
        if ".." in branch or not re.match(r"^[A-Za-z0-9._/-]+$", branch):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Branch name contains invalid characters.",
            )

    return owner, repo, branch


def _should_ignore_path(path: str) -> bool:
    """Determine if a repository file path should be skipped (binaries, vendor dirs, lockfiles)."""
    lower_path = path.lower()
    parts = lower_path.split("/")

    if any(part in IGNORED_DIR_PARTS for part in parts[:-1]):
        return True

    filename = parts[-1]
    if filename in IGNORED_FILENAMES:
        return True

    if filename.endswith(".min.js") or filename.endswith(".min.css") or filename.endswith(".map"):
        return True

    dot_idx = filename.rfind(".")
    if dot_idx != -1:
        ext = filename[dot_idx:]
        if ext in IGNORED_EXTENSIONS:
            return True

    return False


def _file_priority_key(path: str) -> tuple[int, int, str]:
    """Rank files so README, configs, entry points, and core source code are inspected first."""
    lower = path.lower()
    filename = lower.split("/")[-1]

    if filename in {
        "readme.md",
        "package.json",
        "requirements.txt",
        "pyproject.toml",
        "dockerfile",
        "contributing.md",
    }:
        return (0, len(path), path)
    if filename in {
        "main.py",
        "app.py",
        "index.js",
        "index.ts",
        "app.jsx",
        "app.tsx",
        "server.js",
        "manage.py",
    }:
        return (0, len(path), path)

    dot_idx = filename.rfind(".")
    ext = filename[dot_idx:] if dot_idx != -1 else ""
    weight = PRIORITY_EXTENSIONS.get(ext, 5)
    return (weight, len(path), path)


def _github_headers() -> dict[str, str]:
    """Build headers for GitHub REST API requests, including optional token."""
    headers = {
        "Accept": "application/vnd.github+json",
        "User-Agent": "ProjectMentorAI-RepoAnalyzer/2.0",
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
    max_chars: int = 3500,
) -> tuple[str, str, int]:
    """Download a single raw file from GitHub and return (path, content_snippet, raw_line_count)."""
    if ".." in path or path.startswith("/"):
        return path, "", 0
    raw_url = f"https://raw.githubusercontent.com/{owner}/{repo}/{branch}/{path}"
    try:
        resp = client.get(raw_url)
        if resp.status_code != 200:
            return path, "", 0
        text = resp.content.decode("utf-8", errors="replace").strip()
        line_count = len(text.splitlines()) if text else 0
        if len(text) > max_chars:
            text = text[:max_chars] + "\n... [truncated for analysis]"
        return path, text, line_count
    except Exception as exc:
        logger.debug("Failed to fetch raw file %s: %s", path, exc)
        return path, "", 0


def _safe_github_get_json(client: httpx.Client, url: str) -> tuple[Optional[Any], bool]:
    """
    Fetch auxiliary GitHub metadata cleanly.
    Returns (parsed_json, available_flag) so missing/rate-limited metrics are reported
    as unavailable rather than misrepresented as negative findings.
    """
    try:
        resp = client.get(url)
        if resp.status_code == 200:
            return resp.json(), True
        return None, False
    except Exception:
        return None, False


def fetch_github_repo_contents(
    owner: str,
    repo: str,
    branch: Optional[str] = None,
    max_files: int = 60,
) -> dict[str, Any]:
    """
    Fetch comprehensive repository metadata, language breakdown, health signals,
    complete file tree, README content, and source file snippets for a public GitHub repository.
    """
    _validate_identifier(owner, "owner")
    _validate_identifier(repo, "name")

    headers = _github_headers()
    timeout = httpx.Timeout(20.0, connect=10.0)

    try:
        with httpx.Client(headers=headers, timeout=timeout, follow_redirects=False) as client:
            # 1. Fetch repository metadata
            repo_resp = client.get(f"https://api.github.com/repos/{owner}/{repo}")
            if repo_resp.status_code == 404:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"GitHub repository '{owner}/{repo}' was not found or is private.",
                )
            if repo_resp.status_code in (401, 403, 429):
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail="GitHub API rate limit exceeded or access restricted. Configure GITHUB_TOKEN or try again shortly.",
                )
            if repo_resp.status_code >= 400:
                raise HTTPException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    detail=f"GitHub API returned unexpected error ({repo_resp.status_code}).",
                )

            repo_meta = repo_resp.json()
            if repo_meta.get("private") is True:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Private GitHub repositories are not supported. Only public repositories can be analyzed.",
                )

            repo_size_kb = int(repo_meta.get("size") or 0)
            if repo_size_kb > MAX_REPO_SIZE_KB:
                raise HTTPException(
                    status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                    detail=f"Repository size ({repo_size_kb // 1024} MB) exceeds the 500 MB safety analysis limit.",
                )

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
            tree_truncated = bool(tree_data.get("truncated", False))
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

            # 3. Auxiliary GitHub API metadata (languages, commits, contributors, branches)
            langs_raw, langs_ok = _safe_github_get_json(
                client, f"https://api.github.com/repos/{owner}/{repo}/languages"
            )
            commits_raw, commits_ok = _safe_github_get_json(
                client, f"https://api.github.com/repos/{owner}/{repo}/commits?sha={resolved_branch}&per_page=10"
            )
            contributors_raw, contributors_ok = _safe_github_get_json(
                client, f"https://api.github.com/repos/{owner}/{repo}/contributors?per_page=10"
            )
            branches_raw, branches_ok = _safe_github_get_json(
                client, f"https://api.github.com/repos/{owner}/{repo}/branches?per_page=20"
            )

            languages_breakdown: dict[str, float] = {}
            if langs_ok and isinstance(langs_raw, dict) and langs_raw:
                total_bytes = sum(int(v) for v in langs_raw.values() if isinstance(v, (int, float)))
                if total_bytes > 0:
                    languages_breakdown = {
                        k: round((int(v) / total_bytes) * 100, 1)
                        for k, v in sorted(langs_raw.items(), key=lambda x: x[1], reverse=True)
                    }

            recent_commits: list[dict[str, str]] = []
            if commits_ok and isinstance(commits_raw, list):
                for c in commits_raw[:10]:
                    commit_obj = c.get("commit") or {}
                    author_obj = commit_obj.get("author") or {}
                    recent_commits.append({
                        "sha": str(c.get("sha") or "")[:7],
                        "message": str(commit_obj.get("message") or "").splitlines()[0][:120],
                        "date": str(author_obj.get("date") or ""),
                    })

            contributor_count = (
                len(contributors_raw)
                if contributors_ok and isinstance(contributors_raw, list)
                else None
            )
            branch_names = (
                [str(b.get("name")) for b in branches_raw if b.get("name")]
                if branches_ok and isinstance(branches_raw, list)
                else None
            )

            # 4. Filter out vendor directories, binaries, and lockfiles
            eligible_paths = [p for p in all_blobs if not _should_ignore_path(p)]
            eligible_paths.sort(key=_file_priority_key)

            selected_paths = eligible_paths[:max_files]
            skipped_count = len(all_blobs) - len(selected_paths)

            # Ensure README is included even if repo has unusual naming/depth
            readme_candidates = [
                p
                for p in all_blobs
                if p.lower().split("/")[-1] in {"readme.md", "readme.rst", "readme.txt", "readme"}
            ]
            readme_path = readme_candidates[0] if readme_candidates else None
            paths_to_download = list(selected_paths)
            if readme_path and readme_path not in paths_to_download:
                paths_to_download.insert(0, readme_path)

            # 5. Concurrently fetch raw contents of selected files (bounded total chars)
            file_contents: dict[str, str] = {}
            file_lines: dict[str, int] = {}
            with ThreadPoolExecutor(max_workers=8) as pool:
                futures = [
                    pool.submit(
                        _fetch_raw_file,
                        client,
                        owner,
                        repo,
                        resolved_branch,
                        path,
                        6000 if path == readme_path else 3500,
                    )
                    for path in paths_to_download
                ]
                for fut in as_completed(futures):
                    fpath, content, lines_cnt = fut.result()
                    if content:
                        file_contents[fpath] = content
                        file_lines[fpath] = lines_cnt

            ordered_files = []
            running_chars = 0
            for path in selected_paths:
                if path in file_contents:
                    snippet = file_contents[path]
                    if running_chars + len(snippet) > MAX_TOTAL_DOWNLOAD_CHARS and len(ordered_files) >= 5:
                        break
                    running_chars += len(snippet)
                    ordered_files.append({
                        "path": path,
                        "content": snippet,
                        "line_count": file_lines.get(path, 0),
                    })

            readme_content = file_contents.get(readme_path, "") if readme_path else ""
            license_info = (repo_meta.get("license") or {}).get("spdx_id") or (repo_meta.get("license") or {}).get("name")

            return {
                "owner": owner,
                "repo_name": repo_meta.get("name", repo),
                "branch": resolved_branch,
                "repo_url": repo_meta.get("html_url", f"https://github.com/{owner}/{repo}"),
                "description": repo_meta.get("description"),
                "primary_language": repo_meta.get("language"),
                "languages_breakdown": languages_breakdown,
                "stars": int(repo_meta.get("stargazers_count") or 0),
                "forks": int(repo_meta.get("forks_count") or 0),
                "open_issues": int(repo_meta.get("open_issues_count") or 0),
                "last_updated": repo_meta.get("pushed_at") or repo_meta.get("updated_at"),
                "license_name": license_info,
                "size_kb": repo_size_kb,
                "tree_truncated": tree_truncated,
                "total_repo_files": len(all_blobs),
                "all_paths": all_blobs,
                "eligible_files": eligible_paths,
                "files": ordered_files,
                "skipped_files_count": len(all_blobs) - len(ordered_files),
                "readme_path": readme_path,
                "readme_content": readme_content,
                "health_raw": {
                    "recent_commits": recent_commits,
                    "commits_available": commits_ok,
                    "contributor_count": contributor_count,
                    "contributors_available": contributors_ok,
                    "branch_names": branch_names,
                    "branches_available": branches_ok,
                },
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
