import re
from typing import Any


# Patterns for potential hardcoded secrets / credentials (values are NEVER exposed)
SECRET_PATTERNS: list[tuple[str, re.Pattern[str], str]] = [
    (
        "Google / Gemini API Key Pattern",
        re.compile(r"AIza[0-9A-Za-z_-]{20,}"),
        "High",
    ),
    (
        "AWS Access Key ID Pattern",
        re.compile(r"\bAKIA[0-9A-Z]{16}\b"),
        "Critical",
    ),
    (
        "GitHub Token Pattern",
        re.compile(r"\b(?:ghp|gho|ghu|ghs)_[A-Za-z0-9]{20,}\b|\bgithub_pat_[A-Za-z0-9_]{20,}\b"),
        "Critical",
    ),
    (
        "Private Key Material Header",
        re.compile(r"-----BEGIN\s+(?:RSA|EC|OPENSSH|PGP|PRIVATE)\s+KEY-----"),
        "Critical",
    ),
    (
        "Potential Hardcoded Secret / Password Assignment",
        re.compile(
            r"""(?i)\b(api_key|apikey|secret_key|client_secret|db_password|password|passwd|jwt_secret|auth_token)\b\s*[:=]\s*['"](?!your_|example|placeholder|changeme|test|mock|dummy|\$\{)([^'"\s]{8,})['"]"""
        ),
        "High",
    ),
]

# Patterns for unsafe coding practices
UNSAFE_CODE_PATTERNS: list[tuple[str, re.Pattern[str], str, str]] = [
    (
        "Dynamic Code Execution (eval / exec)",
        re.compile(r"\b(?:eval|exec)\s*\("),
        "High",
        "Dynamic execution of strings can introduce remote code execution risks if fed untrusted input.",
    ),
    (
        "Shell Command Execution (os.system / shell=True)",
        re.compile(r"\bos\.system\s*\(|subprocess\.[A-Za-z_]+\([^)]*shell\s*=\s*True"),
        "High",
        "Invoking a shell directly increases command-injection risk when arguments contain user input.",
    ),
    (
        "Unsafe Deserialization (pickle.loads / yaml.load)",
        re.compile(r"\bpickle\.loads?\s*\(|\byaml\.load\s*\("),
        "High",
        "Unsafe deserialization can execute arbitrary objects; prefer JSON or yaml.safe_load().",
    ),
    (
        "TLS Certificate Verification Disabled (verify=False)",
        re.compile(r"\bverify\s*=\s*False\b"),
        "Medium",
        "Disabling TLS verification exposes requests to man-in-the-middle interception.",
    ),
    (
        "Raw HTML Injection Risk (innerHTML / dangerouslySetInnerHTML)",
        re.compile(r"\.innerHTML\s*=|dangerouslySetInnerHTML"),
        "Medium",
        "Injecting unsanitized HTML into the DOM can introduce Cross-Site Scripting (XSS) vulnerabilities.",
    ),
]

# Insecure configuration patterns
INSECURE_CONFIG_PATTERNS: list[tuple[str, re.Pattern[str], str, str]] = [
    (
        "Wildcard CORS Origin Configuration",
        re.compile(r"""allow_origins\s*=\s*\[\s*['"]\*['"]\s*\]"""),
        "Medium",
        "Allowing '*' in CORS origins permits requests from arbitrary websites.",
    ),
    (
        "Debug Mode Enabled in Code/Config",
        re.compile(r"""(?i)\bDEBUG\s*[:=]\s*(?:True|1|['"]true['"])"""),
        "Low",
        "Ensure DEBUG mode is disabled in production deployments to avoid exposing verbose diagnostics.",
    ),
]


def _is_test_or_example_file(path: str) -> bool:
    """Distinguish test fixtures and .env.example templates from live production source files."""
    lower = path.lower()
    fname = lower.split("/")[-1]
    return (
        fname.endswith(".example")
        or fname.endswith(".sample")
        or "/tests/" in f"/{lower}"
        or "/test/" in f"/{lower}"
        or fname.startswith("test_")
        or ".test." in fname
        or ".spec." in fname
    )


def analyze_security(repo_data: dict[str, Any]) -> dict[str, Any]:
    """
    Scan inspected repository paths and file snippets for potential secrets,
    unsafe coding patterns, insecure configurations, and dependency hygiene issues.

    CRITICAL SECURITY RULES:
    - Never log or return raw detected secret values (strictly redact).
    - Never claim a repository is 'secure' solely because static checks found no issues.
    """
    all_paths: list[str] = repo_data.get("all_paths") or repo_data.get("eligible_files") or []
    files: list[dict[str, Any]] = repo_data.get("files") or []

    secret_findings: list[dict[str, Any]] = []
    unsafe_patterns: list[dict[str, Any]] = []
    insecure_configs: list[dict[str, Any]] = []
    dependency_warnings: list[str] = []

    # 1. Flag committed .env files in repository tree
    for p in all_paths:
        fname = p.lower().split("/")[-1]
        if fname == ".env" or (fname.startswith(".env.") and not fname.endswith(".example")):
            insecure_configs.append({
                "type": "Committed Environment File",
                "severity": "High",
                "file_path": p,
                "line_number": None,
                "detail": f"Environment file '{p}' is tracked in Git. Ensure no live credentials are committed.",
            })

    # 2. Inspect downloaded file contents line by line
    for item in files:
        path = item["path"]
        content = item.get("content", "")
        is_test_file = _is_test_or_example_file(path)

        for idx, line in enumerate(content.splitlines(), start=1):
            stripped = line.strip()
            if not stripped or stripped.startswith(("#", "//")):
                continue

            # Secret detection (skip obvious mock strings inside tests & .example templates)
            if not is_test_file:
                for label, pattern, severity in SECRET_PATTERNS:
                    if pattern.search(line):
                        secret_findings.append({
                            "type": label,
                            "severity": severity,
                            "file_path": path,
                            "line_number": idx,
                            "detail": (
                                f"Potential credential pattern ({label}) detected at {path}:{idx}. "
                                "Value intentionally redacted for security."
                            ),
                        })
                        break  # one secret finding per line max

            # Unsafe code pattern scan
            if not is_test_file:
                for label, pattern, severity, rationale in UNSAFE_CODE_PATTERNS:
                    if pattern.search(line):
                        unsafe_patterns.append({
                            "type": label,
                            "severity": severity,
                            "file_path": path,
                            "line_number": idx,
                            "detail": f"{rationale} (Observed at {path}:{idx}).",
                        })

            # Config check
            if not is_test_file:
                for label, pattern, severity, rationale in INSECURE_CONFIG_PATTERNS:
                    if pattern.search(line):
                        insecure_configs.append({
                            "type": label,
                            "severity": severity,
                            "file_path": path,
                            "line_number": idx,
                            "detail": f"{rationale} (Observed at {path}:{idx}).",
                        })

        # Dependency hygiene checks
        fname = path.lower().split("/")[-1]
        if fname == "requirements.txt":
            unpinned = [
                ln.strip()
                for ln in content.splitlines()
                if ln.strip() and not ln.strip().startswith("#") and "==" not in ln
            ]
            if unpinned:
                dependency_warnings.append(
                    f"{path} has {len(unpinned)} unpinned package(s) without exact '==' version locks, which can pull unexpected updates."
                )

    total_findings = len(secret_findings) + len(unsafe_patterns) + len(insecure_configs)

    if total_findings == 0:
        status_note = (
            f"No obvious secret patterns or common unsafe sinks were flagged across the {len(files)} inspected file snippet(s). "
            "Note: Automated static inspection of sampled files does NOT prove the repository is free of vulnerabilities."
        )
    else:
        status_note = (
            f"Detected {total_findings} potential security indicator(s) across {len(files)} inspected file(s). "
            "All matched values are strictly redacted. Perform full manual review and dependency CVE scanning before production use."
        )

    return {
        "total_findings": total_findings,
        "inspected_files_count": len(files),
        "secret_findings": secret_findings[:20],
        "unsafe_patterns": unsafe_patterns[:20],
        "insecure_configs": insecure_configs[:20],
        "dependency_warnings": dependency_warnings,
        "security_disclaimer": status_note,
    }
