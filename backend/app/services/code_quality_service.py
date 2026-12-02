from collections import Counter, defaultdict
from datetime import datetime, timezone
import json
import re
from typing import Any, Optional


CONFIG_FILENAMES = {
    "package.json",
    "requirements.txt",
    "pyproject.toml",
    "setup.py",
    "pipfile",
    "go.mod",
    "cargo.toml",
    "pom.xml",
    "build.gradle",
    "dockerfile",
    "docker-compose.yml",
    "docker-compose.yaml",
    ".env.example",
    "vite.config.js",
    "vite.config.ts",
    "tsconfig.json",
    "next.config.js",
    "next.config.mjs",
    "vercel.json",
    ".gitignore",
}

ENTRY_FILENAMES = {
    "main.py",
    "app.py",
    "manage.py",
    "server.py",
    "index.js",
    "index.ts",
    "app.jsx",
    "app.tsx",
    "main.jsx",
    "main.tsx",
    "server.js",
    "main.go",
    "main.java",
}


def _extract_dependencies_from_files(files: list[dict[str, Any]]) -> tuple[list[str], list[str]]:
    """
    Parse real dependencies and config files strictly from inspected repository files.
    Returns (frameworks_and_dependencies, dependency_notes).
    """
    deps: list[str] = []
    notes: list[str] = []

    for item in files:
        path = item.get("path", "")
        content = item.get("content", "")
        fname = path.lower().split("/")[-1]

        if fname == "package.json":
            try:
                pkg = json.loads(content)
                pkg_deps = list((pkg.get("dependencies") or {}).keys())
                pkg_dev = list((pkg.get("devDependencies") or {}).keys())
                for d in pkg_deps[:15]:
                    deps.append(f"{d} (npm)")
                for d in pkg_dev[:6]:
                    deps.append(f"{d} (npm dev)")
                notes.append(f"{path}: {len(pkg_deps)} runtime dependencies, {len(pkg_dev)} devDependencies")
            except Exception:
                notes.append(f"{path}: present (partial or unparseable JSON snippet)")

        elif fname == "requirements.txt":
            lines = [
                ln.strip()
                for ln in content.splitlines()
                if ln.strip() and not ln.strip().startswith("#")
            ]
            pinned = sum(1 for ln in lines if "==" in ln)
            for ln in lines[:18]:
                pkg_name = re.split(r"[=<>!~;\s]", ln)[0].strip()
                if pkg_name:
                    deps.append(f"{pkg_name} (PyPI)")
            notes.append(f"{path}: {len(lines)} Python packages listed ({pinned} exact-pinned with ==)")

        elif fname == "pyproject.toml":
            notes.append(f"{path}: Python project metadata/dependencies file present")
        elif fname == "go.mod":
            notes.append(f"{path}: Go module manifest present")
        elif fname == "cargo.toml":
            notes.append(f"{path}: Rust Cargo manifest present")
        elif fname in {"pom.xml", "build.gradle"}:
            notes.append(f"{path}: JVM build manifest present")

    # Deduplicate while preserving order
    seen: set[str] = set()
    unique_deps: list[str] = []
    for d in deps:
        if d not in seen:
            seen.add(d)
            unique_deps.append(d)

    return unique_deps[:25], notes


def analyze_structure(repo_data: dict[str, Any]) -> dict[str, Any]:
    """Analyze folder organization, important files, configs, and dependencies."""
    all_paths: list[str] = repo_data.get("all_paths") or repo_data.get("eligible_files") or []
    files: list[dict[str, Any]] = repo_data.get("files") or []

    top_dirs_counter: Counter[str] = Counter()
    root_files: list[str] = []
    important_files: list[str] = []
    config_files: list[str] = []
    test_files: list[str] = []

    for path in all_paths:
        parts = path.split("/")
        fname = parts[-1].lower()
        if len(parts) == 1:
            root_files.append(path)
        else:
            top_dirs_counter[parts[0]] += 1

        if fname in CONFIG_FILENAMES:
            config_files.append(path)
        if fname in ENTRY_FILENAMES or fname.startswith("readme"):
            important_files.append(path)
        if (
            "test" in parts[:-1]
            or "tests" in parts[:-1]
            or "__tests__" in parts[:-1]
            or fname.startswith("test_")
            or ".test." in fname
            or ".spec." in fname
        ):
            test_files.append(path)

    top_level_dirs = [
        {"name": d, "file_count": cnt}
        for d, cnt in top_dirs_counter.most_common(15)
    ]

    deps, dep_notes = _extract_dependencies_from_files(files)
    languages = repo_data.get("languages_breakdown") or {}
    if not languages and repo_data.get("primary_language"):
        languages = {repo_data["primary_language"]: 100.0}

    has_tests = len(test_files) > 0
    has_separation = len(top_dirs_counter) >= 2
    org_summary_parts = []
    if has_separation:
        org_summary_parts.append(
            f"Modular layout organized across {len(top_dirs_counter)} top-level directories ({', '.join(d['name'] for d in top_level_dirs[:5])})."
        )
    else:
        org_summary_parts.append("Flat or minimal directory hierarchy.")
    if has_tests:
        org_summary_parts.append(f"Automated test suite detected ({len(test_files)} test file(s)).")
    else:
        org_summary_parts.append("No dedicated test directory or test_* / *.spec.* files detected in repository tree.")

    return {
        "top_level_dirs": top_level_dirs,
        "root_files": root_files[:20],
        "important_files": important_files[:20],
        "config_files": config_files[:20],
        "test_files_count": len(test_files),
        "languages": languages,
        "frameworks_and_dependencies": deps,
        "dependency_notes": dep_notes,
        "project_organization": " ".join(org_summary_parts),
    }


def analyze_documentation(repo_data: dict[str, Any]) -> dict[str, Any]:
    """Evaluate documentation availability and completeness from actual inspected files."""
    all_paths: list[str] = repo_data.get("all_paths") or repo_data.get("eligible_files") or []
    readme_path: Optional[str] = repo_data.get("readme_path")
    readme_text: str = repo_data.get("readme_content") or ""
    lower_readme = readme_text.lower()
    lower_paths = [p.lower() for p in all_paths]

    has_readme = bool(readme_path and readme_text.strip())
    has_description = bool(repo_data.get("description")) or (len(readme_text.strip()) > 80)

    has_install = has_readme and any(
        kw in lower_readme
        for kw in ["install", "setup", "pip install", "npm install", "getting started", "requirements"]
    )
    has_usage = has_readme and any(
        kw in lower_readme
        for kw in ["usage", "how to run", "run ", "uvicorn", "npm run", "example", "quick start"]
    )
    has_api_docs = (
        has_readme
        and any(kw in lower_readme for kw in ["api", "endpoint", "/api/", "swagger", "openapi", "routes"])
    ) or any("openapi" in p or "swagger" in p for p in lower_paths)

    has_contributing = any(
        p.endswith("contributing.md") or "contributing" in p.split("/")[-1]
        for p in lower_paths
    ) or ("contributing" in lower_readme or "pull request" in lower_readme)

    notes: list[str] = []
    if not has_readme:
        notes.append("No README file (README.md / README.txt) was found or readable in the repository root.")
    else:
        notes.append(f"README located at '{readme_path}' ({len(readme_text)} characters inspected).")
        if not has_install:
            notes.append("README lacks clear installation or dependency setup steps.")
        if not has_usage:
            notes.append("README lacks explicit usage examples or run commands.")
        if not has_api_docs:
            notes.append("No API reference or endpoint documentation detected in inspected README/tree.")
    if not has_contributing:
        notes.append("No CONTRIBUTING.md or contribution guidelines detected.")

    checks = [has_readme, has_description, has_install, has_usage, has_api_docs, has_contributing]
    doc_score = round((sum(1 for c in checks if c) / len(checks)) * 100)

    return {
        "has_readme": has_readme,
        "readme_path": readme_path,
        "has_project_description": has_description,
        "has_install_instructions": has_install,
        "has_usage_instructions": has_usage,
        "has_api_docs": has_api_docs,
        "has_contributing_guidelines": has_contributing,
        "documentation_score": doc_score,
        "notes": notes,
    }


def analyze_repository_health(repo_data: dict[str, Any], structure: dict[str, Any]) -> dict[str, Any]:
    """
    Evaluate commit activity, contributors, branches, and maintenance signals.
    Explicitly marks unavailable API metrics as unavailable instead of negative.
    """
    health_raw = repo_data.get("health_raw") or {}
    recent_commits = health_raw.get("recent_commits") or []
    commits_available = bool(health_raw.get("commits_available"))
    contributor_count = health_raw.get("contributor_count")
    contributors_available = bool(health_raw.get("contributors_available"))
    branch_names = health_raw.get("branch_names")
    branches_available = bool(health_raw.get("branches_available"))

    last_updated = repo_data.get("last_updated")
    maintenance_status = "Unknown (last update timestamp unavailable)"
    if last_updated:
        try:
            dt = datetime.fromisoformat(last_updated.replace("Z", "+00:00"))
            days_ago = max(0, (datetime.now(timezone.utc) - dt).days)
            if days_ago <= 30:
                maintenance_status = f"Actively maintained (updated {days_ago} day(s) ago)"
            elif days_ago <= 180:
                maintenance_status = f"Moderately recent activity (updated {days_ago} days ago)"
            else:
                maintenance_status = f"Low recent activity (last pushed {days_ago} days ago)"
        except Exception:
            maintenance_status = f"Last updated: {last_updated}"

    commit_summary = (
        f"Inspected latest {len(recent_commits)} commit(s) on '{repo_data.get('branch')}'."
        if commits_available
        else "Commit history unavailable (GitHub API limit or endpoint restricted)."
    )

    contributor_summary = (
        f"{contributor_count}+ contributor(s) retrieved via GitHub API."
        if contributors_available and contributor_count is not None
        else "Contributor statistics unavailable via GitHub API."
    )

    branch_summary = (
        f"{len(branch_names)} branch(es) visible ({', '.join(branch_names[:6])})."
        if branches_available and branch_names is not None
        else f"Default/analyzed branch: '{repo_data.get('branch')}' (full branch list unavailable)."
    )

    dep_notes = structure.get("dependency_notes") or []
    all_paths = [p.lower() for p in (repo_data.get("all_paths") or [])]
    has_lockfile = any(
        p.endswith(("package-lock.json", "yarn.lock", "pnpm-lock.yaml", "poetry.lock", "cargo.lock"))
        for p in all_paths
    )
    dep_management = (
        "; ".join(dep_notes)
        if dep_notes
        else "No standard dependency manifest (package.json, requirements.txt, etc.) found in inspected files."
    )
    if has_lockfile:
        dep_management += " Lockfile detected for deterministic installs."

    return {
        "commit_activity": commit_summary,
        "recent_commits": recent_commits[:5],
        "commits_available": commits_available,
        "contributors": contributor_summary,
        "contributor_count": contributor_count,
        "contributors_available": contributors_available,
        "branch_info": branch_summary,
        "branches_available": branches_available,
        "maintenance_indicators": maintenance_status,
        "dependency_management": dep_management,
        "license_name": repo_data.get("license_name") or "Not specified / No license metadata",
    }


def analyze_code_quality(
    repo_data: dict[str, Any],
    structure: dict[str, Any],
    documentation: dict[str, Any],
) -> dict[str, Any]:
    """
    Perform deterministic static code quality evaluation strictly from inspected source files.
    Never invents findings for uninspected files.
    """
    files: list[dict[str, Any]] = repo_data.get("files") or []
    code_exts = {".py", ".js", ".jsx", ".ts", ".tsx", ".java", ".go", ".rs", ".cpp", ".c", ".php"}

    code_files = [
        f for f in files if any(f["path"].lower().endswith(ext) for ext in code_exts)
    ]

    findings: list[dict[str, str]] = []
    todo_hits: list[str] = []
    large_files: list[str] = []
    bare_except_files: list[str] = []
    empty_catch_files: list[str] = []
    try_catch_count = 0

    # Track normalized non-trivial lines across files to detect genuine duplication
    line_occurrences: dict[str, list[str]] = defaultdict(list)

    snake_case_funcs = 0
    camel_case_funcs = 0

    for item in code_files:
        path = item["path"]
        content = item.get("content", "")
        line_count = int(item.get("line_count") or len(content.splitlines()))

        if line_count > 450:
            large_files.append(f"{path} ({line_count} lines)")

        lines = content.splitlines()
        for idx, line in enumerate(lines, start=1):
            stripped = line.strip()
            if "TODO" in stripped or "FIXME" in stripped or "HACK" in stripped:
                todo_hits.append(f"{path}:{idx}")

            # Count Python vs JS naming style
            py_fn = re.match(r"^def\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(", stripped)
            if py_fn:
                fn_name = py_fn.group(1)
                if "_" in fn_name or fn_name.islower():
                    snake_case_funcs += 1
                else:
                    camel_case_funcs += 1

            js_fn = re.match(r"^(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(", stripped)
            if js_fn:
                fn_name = js_fn.group(1)
                if fn_name[0].islower() and "_" not in fn_name:
                    camel_case_funcs += 1

            # Error handling inspection
            if re.match(r"^except\s*:\s*$", stripped):
                bare_except_files.append(f"{path}:{idx}")
            if "try:" in stripped or "try {" in stripped:
                try_catch_count += 1
            if re.search(r"catch\s*(?:\([^)]*\))?\s*\{\s*\}", stripped):
                empty_catch_files.append(f"{path}:{idx}")

            # Duplication heuristic for meaningful lines (>= 45 chars, not imports/comments)
            if (
                len(stripped) >= 48
                and not stripped.startswith(("import ", "from ", "#", "//", "/*", "*", "export "))
            ):
                if path not in line_occurrences[stripped]:
                    line_occurrences[stripped].append(path)

    duplicated_lines = [
        (ln, paths) for ln, paths in line_occurrences.items() if len(paths) >= 2
    ]

    if large_files:
        findings.append({
            "category": "Maintainability",
            "severity": "Moderate",
            "finding": f"Large source files detected (> 450 lines) that may benefit from modular splitting: {', '.join(large_files[:5])}.",
            "evidence": large_files[0],
        })

    if bare_except_files:
        findings.append({
            "category": "Error Handling",
            "severity": "Moderate",
            "finding": f"Bare `except:` clauses detected in {len(bare_except_files)} location(s); catching explicit exception types is recommended.",
            "evidence": ", ".join(bare_except_files[:4]),
        })

    if empty_catch_files:
        findings.append({
            "category": "Error Handling",
            "severity": "Moderate",
            "finding": f"Empty `catch {{}}` block(s) found, which can silently swallow runtime errors.",
            "evidence": ", ".join(empty_catch_files[:4]),
        })

    if len(duplicated_lines) >= 3:
        sample_paths = sorted({p for _, paths in duplicated_lines[:5] for p in paths})
        findings.append({
            "category": "Duplicate Code Indicator",
            "severity": "Low",
            "finding": f"{len(duplicated_lines)} identical non-trivial code line(s) appear across multiple files ({', '.join(sample_paths[:4])}); consider shared helpers.",
            "evidence": ", ".join(sample_paths[:3]),
        })

    if todo_hits:
        findings.append({
            "category": "Technical Debt",
            "severity": "Info",
            "finding": f"{len(todo_hits)} TODO/FIXME/HACK comment marker(s) found in inspected files.",
            "evidence": ", ".join(todo_hits[:5]),
        })

    if structure.get("test_files_count", 0) == 0:
        findings.append({
            "category": "Test Coverage Indicator",
            "severity": "Moderate",
            "finding": "No automated test files detected in the repository tree.",
            "evidence": "Repository file tree scan",
        })

    # Calculate transparent heuristic score
    score = 72
    if structure.get("test_files_count", 0) > 0:
        score += 10
    if documentation.get("has_readme"):
        score += 8
    if try_catch_count >= 2:
        score += 5
    if len(structure.get("config_files", [])) >= 2:
        score += 5
    score -= min(len(bare_except_files) * 4, 12)
    score -= min(len(empty_catch_files) * 4, 12)
    score -= min(len(large_files) * 3, 12)
    if len(duplicated_lines) >= 5:
        score -= 4
    score = max(25, min(100, score))

    naming_summary = "No function declarations parsed in inspected code snippets."
    if snake_case_funcs or camel_case_funcs:
        naming_summary = (
            f"Observed {snake_case_funcs} snake_case function(s) and {camel_case_funcs} camelCase function(s) "
            "matching standard language conventions across inspected files."
        )

    error_handling_summary = (
        f"Observed {try_catch_count} structured try/catch or try/except block(s) across {len(code_files)} code files"
        + (f"; flagged {len(bare_except_files)} bare except(s)" if bare_except_files else "")
        + (f" and {len(empty_catch_files)} empty catch block(s)" if empty_catch_files else "")
        + "."
    )

    dup_summary = (
        f"{len(duplicated_lines)} repeated non-trivial statement(s) detected across multiple inspected files."
        if duplicated_lines
        else "No significant cross-file code duplication detected in the inspected file snippets."
    )

    maintainability_summary = (
        f"{len(large_files)} oversized file(s) (> 450 lines) and {len(todo_hits)} TODO/FIXME marker(s) observed across {len(code_files)} code files."
    )

    return {
        "quality_score": score,
        "inspected_code_files": len(code_files),
        "code_organization": structure.get("project_organization", ""),
        "naming_conventions": naming_summary,
        "duplicate_code_indicators": dup_summary,
        "error_handling": error_handling_summary,
        "maintainability": maintainability_summary,
        "potential_code_smells": findings,
    }
