import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import AppLayout from '../components/AppLayout'
import { useAuth } from '../context/useAuth'
import { apiClient } from '../lib/api'
import { supabase } from '../lib/supabase'

const CATEGORY_COLORS = {
  'Entry Point': 'bg-[var(--pm-rose)] text-[var(--pm-primary)] border-[var(--pm-rose-border)]',
  'Router / API': 'pm-burgundy-pill',
  'Service / Logic': 'bg-[var(--pm-rose)] text-[var(--pm-text)] border-[var(--pm-rose-border)]',
  'UI Component': 'pm-burgundy-pill',
  'Page / View': 'bg-[var(--pm-bg)] text-[var(--pm-text)] border-[var(--pm-border)]',
  'Database / Schema': 'bg-[var(--pm-warn-bg)] text-[var(--pm-warn-text)] border-[var(--pm-warn-border)]',
  'Config / Build': 'bg-[var(--pm-bg)] text-[var(--pm-text-muted)] border-[var(--pm-border)]',
  Test: 'bg-[var(--pm-rose)]/70 text-[var(--pm-primary)] border-[var(--pm-rose-border)]',
  Documentation: 'bg-[var(--pm-bg)] text-[var(--pm-text-muted)] border-[var(--pm-border)]',
}

const PROGRESS_STEPS = [
  'Validating GitHub URL & fetching repository metadata',
  'Inspecting file tree, dependencies & documentation',
  'Running static code quality & security pattern checks',
  'Generating Gemini AI architecture synthesis & saving analysis',
]

function sanitizePdfFilename(repoName) {
  const safe = String(repoName || 'Repository')
    .trim()
    .replace(/[^A-Za-z0-9._-]/g, '_')
    .replace(/^[._]+|[._]+$/g, '')
  return `ProjectMentor_GitHub_Report_${safe || 'Repository'}.pdf`
}

export default function GitHubAnalyzerPage() {
  const { projectId: urlProjectId } = useParams()
  const { session, user } = useAuth()
  const token = session?.access_token

  const [projects, setProjects] = useState([])
  const [selectedProjectId, setSelectedProjectId] = useState(urlProjectId || '')
  const [loadingProjects, setLoadingProjects] = useState(true)

  const [repoUrl, setRepoUrl] = useState('')
  const [branch, setBranch] = useState('')
  const [autoAddProject, setAutoAddProject] = useState(true)
  const [analyzing, setAnalyzing] = useState(false)
  const [progressStep, setProgressStep] = useState(0)
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)

  const [activeTab, setActiveTab] = useState('overview') // 'overview' | 'quality' | 'structure' | 'files' | 'history'
  const [fileSearch, setFileSearch] = useState('')
  const [selectedCategory, setSelectedCategory] = useState('All')
  const [copied, setCopied] = useState(false)

  // PDF Report & History state
  const [downloadingPdfId, setDownloadingPdfId] = useState(null)
  const [pdfMessage, setPdfMessage] = useState('')
  const [history, setHistory] = useState([])
  const [loadingHistory, setLoadingHistory] = useState(false)
  const [loadingHistoryDetailId, setLoadingHistoryDetailId] = useState(null)

  const loadProjects = useCallback(async () => {
    if (!token && !user) return
    setLoadingProjects(true)
    try {
      const res = await apiClient.get('/api/projects', {
        headers: { Authorization: `Bearer ${token}` },
      })
      setProjects(res.data || [])
    } catch {
      if (supabase && user?.id) {
        try {
          const { data } = await supabase
            .from('projects')
            .select('id, title, description')
            .eq('user_id', user.id)
            .order('created_at', { ascending: false })
          setProjects(data || [])
        } catch {
          // ignore
        }
      }
    } finally {
      setLoadingProjects(false)
    }
  }, [token, user])

  const loadHistory = useCallback(async () => {
    if (!token) return
    setLoadingHistory(true)
    try {
      const res = await apiClient.get('/api/github/history', {
        headers: { Authorization: `Bearer ${token}` },
      })
      setHistory(res.data || [])
    } catch {
      // History unavailable if backend is offline
    } finally {
      setLoadingHistory(false)
    }
  }, [token])

  useEffect(() => {
    Promise.resolve().then(() => {
      loadProjects()
      loadHistory()
    })
  }, [loadProjects, loadHistory])

  useEffect(() => {
    if (!analyzing) {
      return undefined
    }
    const timers = [
      setTimeout(() => setProgressStep(0), 0),
      setTimeout(() => setProgressStep(1), 2200),
      setTimeout(() => setProgressStep(2), 5500),
      setTimeout(() => setProgressStep(3), 9000),
    ]
    return () => timers.forEach(clearTimeout)
  }, [analyzing])

  async function handleAnalyzeRepo(e) {
    e.preventDefault()
    if (!repoUrl.trim()) {
      setError('Please enter a public GitHub repository URL (e.g. https://github.com/owner/repo).')
      return
    }

    setAnalyzing(true)
    setProgressStep(0)
    setError('')
    setPdfMessage('')
    try {
      const res = await apiClient.post(
        '/api/github/analyze',
        {
          repo_url: repoUrl.trim(),
          project_id: selectedProjectId || null,
          branch: branch.trim() || null,
          max_files: 45,
          include_file_functions: true,
          auto_add_to_projects: autoAddProject,
        },
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      )
      setResult(res.data)
      if (res.data?.project_id) {
        setSelectedProjectId(res.data.project_id)
      }
      setSelectedCategory('All')
      setFileSearch('')
      setActiveTab('overview')
      loadProjects()
      loadHistory()
    } catch (err) {
      setError(
        err.response?.data?.detail ||
          'Failed to analyze GitHub repository. Make sure the repository is public and your FastAPI backend + Gemini API key are active.'
      )
    } finally {
      setAnalyzing(false)
    }
  }

  async function handleDownloadPdf(analysisId, repoName) {
    if (!analysisId || !token) return
    setDownloadingPdfId(analysisId)
    setError('')
    setPdfMessage('')
    try {
      let expectedFilename = sanitizePdfFilename(repoName)
      let pdfBlobData = null

      try {
        const createRes = await apiClient.post(
          `/api/github/report/${analysisId}`,
          {},
          {
            headers: { Authorization: `Bearer ${token}` },
          }
        )
        const reportId = createRes.data?.report_id || analysisId
        expectedFilename = createRes.data?.filename || expectedFilename

        const downloadRes = await apiClient.get(
          `/api/github/report/${reportId}/download`,
          {
            headers: { Authorization: `Bearer ${token}` },
            responseType: 'blob',
          }
        )
        pdfBlobData = downloadRes.data
      } catch (primaryErr) {
        // Fallback when SQL migration is pending and server worker restarted
        if (result && result.analysis_id === analysisId) {
          const directRes = await apiClient.post(
            '/api/github/report/direct-download',
            result,
            {
              headers: { Authorization: `Bearer ${token}` },
              responseType: 'blob',
            }
          )
          pdfBlobData = directRes.data
        } else {
          throw primaryErr
        }
      }

      const blob = new Blob([pdfBlobData], { type: 'application/pdf' })
      if (blob.size < 100) {
        throw new Error('Generated PDF file was empty.')
      }

      const signature = await blob.slice(0, 5).text()
      if (signature !== '%PDF-') {
        const textBody = await blob.text()
        try {
          const parsed = JSON.parse(textBody)
          throw new Error(parsed.detail || 'Server did not return a valid PDF document.')
        } catch {
          throw new Error('Server did not return a valid PDF document.')
        }
      }

      const url = window.URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.style.display = 'none'
      link.href = url
      link.setAttribute('download', expectedFilename)
      document.body.appendChild(link)
      link.click()

      // Delay cleanup so Microsoft Edge / Chromium finishes writing the blob to Downloads
      setTimeout(() => {
        link.remove()
      }, 1500)
      setTimeout(() => {
        window.URL.revokeObjectURL(url)
      }, 60000)

      setPdfMessage(`Downloaded ${expectedFilename}`)
      loadHistory()
    } catch (err) {
      let detail = err.message || 'Failed to generate or download PDF report.'
      if (err.response?.data instanceof Blob) {
        try {
          const txt = await err.response.data.text()
          const parsed = JSON.parse(txt)
          detail = parsed.detail || detail
        } catch {
          // keep fallback
        }
      } else if (err.response?.data?.detail) {
        detail = err.response.data.detail
      }
      setError(detail)
    } finally {
      setDownloadingPdfId(null)
    }
  }

  async function handleOpenHistoryItem(analysisId) {
    if (!analysisId || !token) return
    setLoadingHistoryDetailId(analysisId)
    setError('')
    setPdfMessage('')
    try {
      const res = await apiClient.get(`/api/github/history/${analysisId}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      setResult(res.data)
      setActiveTab('overview')
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to load saved analysis.')
    } finally {
      setLoadingHistoryDetailId(null)
    }
  }

  const categories = useMemo(() => {
    if (!result?.file_functions) return ['All']
    const unique = Array.from(
      new Set(result.file_functions.map((f) => f.category || 'Source File'))
    )
    return ['All', ...unique]
  }, [result])

  const filteredFiles = useMemo(() => {
    if (!result?.file_functions) return []
    const q = fileSearch.trim().toLowerCase()
    return result.file_functions.filter((item) => {
      const catMatch =
        selectedCategory === 'All' || item.category === selectedCategory
      if (!catMatch) return false
      if (!q) return true
      return (
        item.file_path.toLowerCase().includes(q) ||
        item.purpose.toLowerCase().includes(q) ||
        (item.key_functions || []).some((fn) => fn.toLowerCase().includes(q))
      )
    })
  }, [result, fileSearch, selectedCategory])

  function handleCopyMarkdown() {
    if (!result) return
    const ov = result.overview || {}
    const ai = result.ai_analysis || {}
    const cq = result.code_quality || {}
    const sec = result.security || {}

    const md = `# GitHub Repository Analysis: ${result.owner}/${result.repo_name}
- **URL:** ${result.repo_url}
- **Branch:** ${ov.branch || 'main'}
- **Primary Language:** ${ov.primary_language || 'Mixed'}
- **Stars / Forks / Open Issues:** ${ov.stars ?? 0} / ${ov.forks ?? 0} / ${ov.open_issues ?? 0}
- **Files Inspected:** ${ov.analyzed_files_count ?? 0} / ${ov.total_repo_files ?? 0}
- **Code Quality Score:** ${cq.quality_score ?? 'N/A'}/100
- **Security Indicators:** ${sec.total_findings ?? 0}
- **Overall Grade:** ${ai.overall_assessment?.grade || 'N/A'} (${ai.overall_assessment?.readiness || ''})

## Executive Summary
${ai.executive_summary || ''}

## Recommendations
${(ai.recommendations || []).map((r, i) => `${i + 1}. ${r}`).join('\n')}
`
    navigator.clipboard.writeText(md)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const currentProject = projects.find((p) => p.id === selectedProjectId)
  const overview = result?.overview || {}
  const structure = result?.structure || {}
  const codeQuality = result?.code_quality || {}
  const security = result?.security || {}
  const documentation = result?.documentation || {}
  const health = result?.health || {}
  const aiAnalysis = result?.ai_analysis || {}
  const overall = aiAnalysis?.overall_assessment || {}

  return (
    <AppLayout
      activeProjectId={selectedProjectId || null}
      activeProjectTitle={currentProject?.title || null}
    >
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[var(--pm-border)] pb-5">
          <div>
            <div className="flex items-center gap-2">
              <span className="pm-burgundy-pill text-[10px] uppercase font-semibold tracking-wider px-2.5 py-0.5 rounded-full">
                GitHub Codebase Intelligence
              </span>
              <span className="text-xs text-[var(--pm-text-muted)]">
                Quality, Security, Health &amp; PDF Report Generator
              </span>
            </div>
            <h1 className="font-heading text-2xl sm:text-3xl font-bold text-[var(--pm-text)] mt-1.5">
              GitHub Repository Analyzer
            </h1>
            <p className="text-xs sm:text-sm text-[var(--pm-text-muted)] mt-1 max-w-2xl">
              Evaluate any public GitHub repository for architecture, code quality, security patterns, documentation completeness, and download a structured PDF engineering report.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className="pm-btn-secondary inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold cursor-pointer self-start sm:self-auto"
          >
            <span>Analysis History</span>
            <span className="pm-burgundy-pill px-2 py-0.5 rounded-full text-[10px]">
              {history.length}
            </span>
          </button>
        </div>

        {/* Analyzer Form Card */}
        <form onSubmit={handleAnalyzeRepo} className="pm-card p-5 sm:p-6 space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-6 space-y-1.5">
              <label
                htmlFor="github-repo-url"
                className="block text-xs font-semibold text-[var(--pm-text)]"
              >
                Public GitHub Repository URL *
              </label>
              <input
                id="github-repo-url"
                type="text"
                required
                value={repoUrl}
                onChange={(e) => setRepoUrl(e.target.value)}
                placeholder="https://github.com/owner/repository"
                disabled={analyzing}
                className="pm-input w-full px-3.5 py-2.5 text-sm disabled:opacity-60"
              />
            </div>

            <div className="lg:col-span-4 space-y-1.5">
              <label
                htmlFor="github-project-context"
                className="block text-xs font-semibold text-[var(--pm-text)]"
              >
                Align With Project (Optional)
              </label>
              <select
                id="github-project-context"
                value={selectedProjectId}
                onChange={(e) => setSelectedProjectId(e.target.value)}
                disabled={analyzing || loadingProjects}
                className="pm-input w-full px-3 py-2.5 text-sm disabled:opacity-60"
              >
                <option value="">Standalone Repository Analysis</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-2 space-y-1.5">
              <label
                htmlFor="github-branch"
                className="block text-xs font-semibold text-[var(--pm-text)]"
              >
                Branch (Optional)
              </label>
              <input
                id="github-branch"
                type="text"
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                placeholder="default"
                disabled={analyzing}
                className="pm-input w-full px-3.5 py-2.5 text-sm disabled:opacity-60"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            <label className="inline-flex items-center gap-2 text-xs text-[var(--pm-text)] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoAddProject}
                onChange={(e) => setAutoAddProject(e.target.checked)}
                disabled={analyzing}
                className="h-4 w-4 rounded border-[var(--pm-border)] accent-[var(--pm-primary)] cursor-pointer"
              />
              <span>
                Auto-add repository to <strong>My Projects</strong> &amp; index for Viva, SRS &amp; AI Mentor Chat
              </span>
            </label>
            <button
              type="submit"
              disabled={analyzing}
              className="pm-btn-primary inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold disabled:opacity-60 cursor-pointer shrink-0"
            >
              {analyzing ? (
                <>
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#FAF7F6] border-t-transparent" />
                  Analyzing Repository...
                </>
              ) : (
                <>
                  <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M9 19c-5 1.5-5-2.5-7-3m14 6v-3.87a3.37 3.37 0 0 0-.94-2.61c3.14-.35 6.44-1.54 6.44-7A5.44 5.44 0 0 0 20 4.77 5.07 5.07 0 0 0 19.91 1S18.73.65 16 2.48a13.38 13.38 0 0 0-7 0C6.27.65 5.09 1 5.09 1A5.07 5.07 0 0 0 5 4.77a5.44 5.44 0 0 0-1.5 3.78c0 5.42 3.3 6.61 6.44 7A3.37 3.37 0 0 0 9 18.13V22" />
                  </svg>
                  Analyze Repository
                </>
              )}
            </button>
          </div>
        </form>

        {/* Status / Error Banners */}
        {error && (
          <div className="rounded-xl bg-[var(--pm-danger-bg)] border border-[var(--pm-danger-border)] p-4 text-sm text-[var(--pm-danger-text)]">
            {error}
          </div>
        )}

        {pdfMessage && (
          <div className="rounded-xl bg-[var(--pm-rose)] border border-[var(--pm-rose-border)] p-3.5 text-xs font-semibold text-[var(--pm-primary)] flex items-center justify-between">
            <span>{pdfMessage}</span>
          </div>
        )}

        {/* Analysis Progress Card */}
        {analyzing && (
          <div className="pm-card p-6 sm:p-8 space-y-5">
            <div className="flex items-center gap-3">
              <div className="h-7 w-7 animate-spin rounded-full border-3 border-[var(--pm-primary)] border-t-transparent shrink-0" />
              <div>
                <h3 className="font-heading text-base font-bold text-[var(--pm-text)]">
                  Analyzing Repository...
                </h3>
                <p className="text-xs text-[var(--pm-text-muted)]">
                  Fetching real metadata from GitHub REST API and evaluating structure, quality, security, and Gemini insights.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {PROGRESS_STEPS.map((label, idx) => {
                const done = idx < progressStep
                const active = idx === progressStep
                return (
                  <div
                    key={label}
                    className={`rounded-xl border p-3 text-xs transition-colors ${
                      active
                        ? 'bg-[var(--pm-rose)] border-[var(--pm-primary)] text-[var(--pm-text)] font-semibold'
                        : done
                          ? 'bg-[var(--pm-rose)]/45 border-[var(--pm-rose-border)] text-[var(--pm-primary)]'
                          : 'bg-[var(--pm-bg)] border-[var(--pm-border)] text-[var(--pm-text-muted)]'
                    }`}
                  >
                    <div className="text-[10px] uppercase tracking-wider mb-1">
                      Step {idx + 1} {done ? '• Done' : active ? '• Running' : ''}
                    </div>
                    <div>{label}</div>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* Empty Initial State */}
        {!analyzing && !result && activeTab !== 'history' && (
          <div className="pm-card border-dashed p-12 text-center space-y-3">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-[var(--pm-rose)] border border-[var(--pm-rose-border)] flex items-center justify-center text-[var(--pm-primary)]">
              <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <polyline points="16 18 22 12 16 6" />
                <polyline points="8 6 2 12 8 18" />
              </svg>
            </div>
            <h3 className="font-heading text-base font-bold text-[var(--pm-text)]">
              Ready to Inspect Any Public GitHub Repository
            </h3>
            <p className="text-xs text-[var(--pm-text-muted)] max-w-md mx-auto leading-relaxed">
              Enter a public GitHub URL above to run automated code quality, security pattern, documentation, and health audits powered by Gemini AI, then export a multi-page PDF report.
            </p>
          </div>
        )}

        {/* Active Result View */}
        {!analyzing && result && (
          <div className="space-y-6">
            {/* Repository Overview Header + PDF Download */}
            <section className="pm-card p-6 space-y-5">
              <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="pm-burgundy-pill text-xs font-semibold px-2.5 py-0.5 rounded-full">
                      Branch: {overview.branch || 'main'}
                    </span>
                    {overview.primary_language && (
                      <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-[var(--pm-rose)] text-[var(--pm-primary)] border border-[var(--pm-rose-border)]">
                        {overview.primary_language}
                      </span>
                    )}
                    {overview.license_name && (
                      <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-[var(--pm-bg)] text-[var(--pm-text-muted)] border border-[var(--pm-border)]">
                        License: {overview.license_name}
                      </span>
                    )}
                    <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-[var(--pm-bg)] text-[var(--pm-text-muted)] border border-[var(--pm-border)]">
                      {overview.analyzed_files_count ?? 0} / {overview.total_repo_files ?? 0} files inspected
                    </span>
                  </div>

                  <h2 className="font-heading text-xl sm:text-2xl font-bold text-[var(--pm-text)] flex flex-wrap items-center gap-2">
                    <a
                      href={result.repo_url}
                      target="_blank"
                      rel="noreferrer"
                      className="hover:text-[var(--pm-primary)] transition-colors underline-offset-4 hover:underline"
                    >
                      {result.owner}/{result.repo_name}
                    </a>
                    {overall.grade && (
                      <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-[var(--pm-primary)] text-[#FAF7F6]">
                        Grade {overall.grade}
                      </span>
                    )}
                  </h2>

                  {overview.description && (
                    <p className="text-xs sm:text-sm text-[var(--pm-text-muted)] max-w-3xl">
                      {overview.description}
                    </p>
                  )}

                  {overview.last_updated && (
                    <p className="text-[11px] text-[var(--pm-text-muted)]">
                      Last updated on GitHub: {new Date(overview.last_updated).toLocaleDateString()} • Analyzed {result.analyzed_at}
                    </p>
                  )}
                </div>

                {/* Action Buttons: Download PDF & Copy Summary */}
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={downloadingPdfId === result.analysis_id}
                    onClick={() => handleDownloadPdf(result.analysis_id, result.repo_name)}
                    className="pm-btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold cursor-pointer disabled:opacity-60"
                  >
                    {downloadingPdfId === result.analysis_id ? (
                      <>
                        <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-[#FAF7F6] border-t-transparent" />
                        Generating PDF...
                      </>
                    ) : (
                      <>
                        <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                          <polyline points="7 10 12 15 17 10" />
                          <line x1="12" y1="15" x2="12" y2="3" />
                        </svg>
                        Download PDF Report
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleCopyMarkdown}
                    className="pm-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold cursor-pointer"
                  >
                    {copied ? 'Copied' : 'Copy Summary'}
                  </button>
                </div>
              </div>

              {/* Overview KPI Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-2 border-t border-[var(--pm-border)]">
                <div className="rounded-xl bg-[var(--pm-bg)] border border-[var(--pm-border)] p-3">
                  <div className="text-[10px] uppercase tracking-wider text-[var(--pm-text-muted)]">Stars</div>
                  <div className="font-heading text-lg font-bold text-[var(--pm-text)]">{overview.stars ?? 0}</div>
                </div>
                <div className="rounded-xl bg-[var(--pm-bg)] border border-[var(--pm-border)] p-3">
                  <div className="text-[10px] uppercase tracking-wider text-[var(--pm-text-muted)]">Forks</div>
                  <div className="font-heading text-lg font-bold text-[var(--pm-text)]">{overview.forks ?? 0}</div>
                </div>
                <div className="rounded-xl bg-[var(--pm-bg)] border border-[var(--pm-border)] p-3">
                  <div className="text-[10px] uppercase tracking-wider text-[var(--pm-text-muted)]">Open Issues</div>
                  <div className="font-heading text-lg font-bold text-[var(--pm-text)]">{overview.open_issues ?? 0}</div>
                </div>
                <div className="rounded-xl bg-[var(--pm-rose)]/55 border border-[var(--pm-rose-border)] p-3">
                  <div className="text-[10px] uppercase tracking-wider text-[var(--pm-primary)]">Code Quality</div>
                  <div className="font-heading text-lg font-bold text-[var(--pm-primary)]">
                    {codeQuality.quality_score ?? 0}/100
                  </div>
                </div>
                <div className="rounded-xl bg-[var(--pm-rose)]/55 border border-[var(--pm-rose-border)] p-3">
                  <div className="text-[10px] uppercase tracking-wider text-[var(--pm-primary)]">Docs Score</div>
                  <div className="font-heading text-lg font-bold text-[var(--pm-primary)]">
                    {documentation.documentation_score ?? 0}/100
                  </div>
                </div>
                <div className="rounded-xl bg-[var(--pm-warn-bg)] border border-[var(--pm-warn-border)] p-3">
                  <div className="text-[10px] uppercase tracking-wider text-[var(--pm-warn-text)]">Security Flags</div>
                  <div className="font-heading text-lg font-bold text-[var(--pm-warn-text)]">
                    {security.total_findings ?? 0}
                  </div>
                </div>
              </div>

              {result.project_id && (
                <div className="rounded-xl bg-[var(--pm-rose)]/55 border border-[var(--pm-rose-border)] p-4 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[var(--pm-primary)] text-[#FAF7F6]">
                          {result.auto_created_project ? 'Added to My Projects' : 'Synced to Project'}
                        </span>
                        <span className="text-xs font-bold text-[var(--pm-text)]">
                          {result.project_title || result.repo_name}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--pm-text-muted)] mt-1">
                        {result.indexed_chunks_count > 0
                          ? `Repository overview and file breakdown indexed into ${result.indexed_chunks_count} RAG vector chunks.`
                          : 'Repository saved to your academic projects workspace for Viva, SRS, and Mentor Chat.'}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Link
                      to={`/projects/${result.project_id}/viva`}
                      className="pm-btn-primary px-3 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      Generate Viva Questions →
                    </Link>
                    <Link
                      to={`/projects/${result.project_id}/analyzer`}
                      className="pm-btn-secondary px-3 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      SRS Requirement Analyzer
                    </Link>
                    <Link
                      to={`/projects/${result.project_id}`}
                      className="pm-btn-secondary px-3 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      Open AI Mentor &amp; Docs
                    </Link>
                    <Link
                      to={`/projects/${result.project_id}/summarizer`}
                      className="pm-btn-secondary px-3 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      Paper / Doc Summarizer
                    </Link>
                  </div>
                </div>
              )}

              {aiAnalysis.project_alignment && (
                <div className="rounded-xl bg-[var(--pm-bg)] border border-[var(--pm-border)] p-4 space-y-1">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--pm-primary)]">
                    Alignment With Project: {result.project_title}
                  </div>
                  <p className="text-xs sm:text-sm text-[var(--pm-text)] leading-relaxed">
                    {aiAnalysis.project_alignment}
                  </p>
                </div>
              )}
            </section>

            {/* Dashboard Navigation Tabs */}
            <div className="flex flex-wrap border-b border-[var(--pm-border)] gap-1 sm:gap-2">
              {[
                { id: 'overview', label: 'Executive & AI Assessment' },
                { id: 'quality', label: 'Code Quality & Security', badge: security.total_findings ?? 0 },
                { id: 'structure', label: 'Structure, Docs & Health' },
                { id: 'files', label: 'File-by-File Functions', badge: result.file_functions?.length || 0 },
                { id: 'history', label: 'History', badge: history.length },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`pb-3 px-3.5 text-xs sm:text-sm font-semibold border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 ${
                    activeTab === tab.id
                      ? 'border-[var(--pm-primary)] text-[var(--pm-text)]'
                      : 'border-transparent text-[var(--pm-text-muted)] hover:text-[var(--pm-text)]'
                  }`}
                >
                  <span>{tab.label}</span>
                  {typeof tab.badge === 'number' && (
                    <span className="pm-burgundy-pill text-[10px] font-semibold px-2 py-0.5 rounded-full">
                      {tab.badge}
                    </span>
                  )}
                </button>
              ))}
            </div>

            {/* Tab 1: Executive Summary, Architecture & Recommendations */}
            {activeTab === 'overview' && (
              <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="lg:col-span-2 space-y-6">
                  <div className="pm-card p-6 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-heading text-base font-bold text-[var(--pm-text)]">
                        Executive Summary
                      </h3>
                      <span className="pm-burgundy-pill text-[10px] font-semibold px-2.5 py-0.5 rounded-full">
                        AI-Synthesized
                      </span>
                    </div>
                    <p className="text-sm text-[var(--pm-text-muted)] leading-relaxed whitespace-pre-line">
                      {aiAnalysis.executive_summary}
                    </p>
                    {aiAnalysis.architecture_summary && (
                      <div className="pt-3 border-t border-[var(--pm-border)] space-y-1.5">
                        <div className="text-xs font-semibold text-[var(--pm-text)]">Architecture Overview</div>
                        <p className="text-xs sm:text-sm text-[var(--pm-text-muted)] leading-relaxed">
                          {aiAnalysis.architecture_summary}
                        </p>
                      </div>
                    )}
                  </div>

                  {aiAnalysis.architecture_flow?.length > 0 && (
                    <div className="pm-card p-6 space-y-4">
                      <h3 className="font-heading text-base font-bold text-[var(--pm-text)]">
                        Execution &amp; Data Flow
                      </h3>
                      <ol className="space-y-3">
                        {aiAnalysis.architecture_flow.map((step, idx) => (
                          <li key={idx} className="flex items-start gap-3 text-sm text-[var(--pm-text-muted)]">
                            <span className="w-6 h-6 rounded-full bg-[var(--pm-rose)] text-[var(--pm-accent-ink)] font-bold text-xs flex items-center justify-center shrink-0 border border-[var(--pm-rose-border)]">
                              {idx + 1}
                            </span>
                            <span className="leading-relaxed pt-0.5">{step}</span>
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}

                  {(aiAnalysis.important_findings?.length > 0 || aiAnalysis.recommendations?.length > 0) && (
                    <div className="pm-card p-6 space-y-4">
                      <h3 className="font-heading text-base font-bold text-[var(--pm-text)]">
                        Key Findings &amp; Recommendations
                      </h3>
                      {aiAnalysis.important_findings?.length > 0 && (
                        <div className="space-y-2">
                          <div className="text-xs font-semibold uppercase tracking-wider text-[var(--pm-text-muted)]">
                            Important Findings
                          </div>
                          <ul className="space-y-1.5">
                            {aiAnalysis.important_findings.map((item, idx) => (
                              <li key={idx} className="text-xs sm:text-sm text-[var(--pm-text)] flex items-start gap-2">
                                <span className="text-[var(--pm-accent)] font-bold">&bull;</span>
                                <span>{item}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {aiAnalysis.recommendations?.length > 0 && (
                        <div className="space-y-2 pt-2 border-t border-[var(--pm-border)]">
                          <div className="text-xs font-semibold uppercase tracking-wider text-[var(--pm-primary)]">
                            Actionable Recommendations
                          </div>
                          <ul className="space-y-2">
                            {aiAnalysis.recommendations.map((rec, idx) => (
                              <li key={idx} className="text-xs sm:text-sm text-[var(--pm-text)] bg-[var(--pm-rose)]/45 border border-[var(--pm-rose-border)] rounded-xl px-3.5 py-2.5">
                                {idx + 1}. {rec}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Right Column */}
                <div className="space-y-6">
                  <div className="pm-card p-6 space-y-3 bg-[var(--pm-rose)]/35">
                    <div className="flex items-center justify-between">
                      <h3 className="font-heading text-base font-bold text-[var(--pm-text)]">
                        Overall Assessment
                      </h3>
                      <span className="text-sm font-black px-2.5 py-1 rounded-lg bg-[var(--pm-primary)] text-[#FAF7F6]">
                        {overall.grade || 'B'}
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-[var(--pm-primary)]">
                      {overall.readiness}
                    </div>
                    <p className="text-xs text-[var(--pm-text-muted)] leading-relaxed">
                      {overall.verdict}
                    </p>
                    <p className="text-[11px] text-[var(--pm-text-muted)] pt-2 border-t border-[var(--pm-border)]">
                      Automated static heuristics evaluated {codeQuality.inspected_code_files ?? 0} code files and {security.inspected_files_count ?? 0} total files; AI synthesis interprets these alongside repository metadata.
                    </p>
                  </div>

                  {aiAnalysis.tech_stack?.length > 0 && (
                    <div className="pm-card p-6 space-y-3">
                      <h3 className="font-heading text-base font-bold text-[var(--pm-text)]">
                        Detected Tech Stack
                      </h3>
                      <div className="flex flex-wrap gap-2">
                        {aiAnalysis.tech_stack.map((tech, idx) => (
                          <span
                            key={idx}
                            className="text-xs font-semibold px-3 py-1 rounded-lg bg-[var(--pm-rose)]/75 text-[var(--pm-text)] border border-[var(--pm-rose-border)]"
                          >
                            {tech}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {aiAnalysis.viva_highlights?.length > 0 && (
                    <div className="pm-card p-6 space-y-3">
                      <h3 className="font-heading text-base font-bold text-[var(--pm-text)]">
                        Viva &amp; Improvement Notes
                      </h3>
                      <ul className="space-y-2">
                        {aiAnalysis.viva_highlights.map((note, idx) => (
                          <li key={idx} className="flex items-start gap-2 text-xs text-[var(--pm-text-muted)] leading-relaxed">
                            <span className="text-[var(--pm-accent)] font-bold mt-0.5">&bull;</span>
                            <span>{note}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* Tab 2: Code Quality & Security */}
            {activeTab === 'quality' && (
              <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="pm-card p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="font-heading text-base font-bold text-[var(--pm-text)]">
                        Code Quality Analysis
                      </h3>
                      <p className="text-[11px] text-[var(--pm-text-muted)]">
                        Automated inspection across {codeQuality.inspected_code_files ?? 0} source files
                      </p>
                    </div>
                    <span className="text-sm font-black px-3 py-1 rounded-xl bg-[var(--pm-rose)] text-[var(--pm-primary)] border border-[var(--pm-rose-border)]">
                      {codeQuality.quality_score ?? 0} / 100
                    </span>
                  </div>

                  <div className="space-y-2.5 text-xs">
                    {[
                      ['Code Organization', codeQuality.code_organization],
                      ['Naming Conventions', codeQuality.naming_conventions],
                      ['Duplicate Code Indicators', codeQuality.duplicate_code_indicators],
                      ['Error Handling', codeQuality.error_handling],
                      ['Maintainability', codeQuality.maintainability],
                    ].map(([label, val]) => (
                      <div key={label} className="rounded-xl bg-[var(--pm-bg)] border border-[var(--pm-border)] p-3 space-y-1">
                        <div className="font-semibold text-[var(--pm-text)]">{label}</div>
                        <div className="text-[var(--pm-text-muted)] leading-relaxed">{val}</div>
                      </div>
                    ))}
                  </div>

                  {codeQuality.potential_code_smells?.length > 0 && (
                    <div className="space-y-2 pt-2 border-t border-[var(--pm-border)]">
                      <div className="text-xs font-semibold uppercase tracking-wider text-[var(--pm-text-muted)]">
                        Observed Indicators &amp; Smells
                      </div>
                      {codeQuality.potential_code_smells.map((smell, idx) => (
                        <div key={idx} className="rounded-xl bg-[var(--pm-warn-bg)] border border-[var(--pm-warn-border)] p-3 text-xs space-y-1">
                          <div className="flex items-center justify-between font-semibold text-[var(--pm-warn-text)]">
                            <span>{smell.category}</span>
                            <span>{smell.severity}</span>
                          </div>
                          <p className="text-[var(--pm-text)]">{smell.finding}</p>
                          <div className="text-[11px] font-mono text-[var(--pm-text-muted)]">
                            Evidence: {smell.evidence}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="pm-card p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="font-heading text-base font-bold text-[var(--pm-text)]">
                        Security Pattern Scan
                      </h3>
                      <p className="text-[11px] text-[var(--pm-text-muted)]">
                        Static scan across {security.inspected_files_count ?? 0} files (secrets strictly redacted)
                      </p>
                    </div>
                    <span className="text-xs font-bold px-3 py-1 rounded-xl bg-[var(--pm-warn-bg)] text-[var(--pm-warn-text)] border border-[var(--pm-warn-border)]">
                      {security.total_findings ?? 0} Finding(s)
                    </span>
                  </div>

                  <div className="rounded-xl bg-[var(--pm-bg)] border border-[var(--pm-border)] p-3.5 text-xs text-[var(--pm-text-muted)] leading-relaxed">
                    {security.security_disclaimer}
                  </div>

                  {[
                    ['Potential Hardcoded Secrets (Redacted)', security.secret_findings || []],
                    ['Unsafe Coding Patterns', security.unsafe_patterns || []],
                    ['Configuration Indicators', security.insecure_configs || []],
                  ].map(([title, list]) =>
                    list.length > 0 ? (
                      <div key={title} className="space-y-2">
                        <div className="text-xs font-semibold text-[var(--pm-danger-text)]">{title}</div>
                        {list.map((item, idx) => (
                          <div key={idx} className="rounded-xl bg-[var(--pm-danger-bg)] border border-[var(--pm-danger-border)] p-3 text-xs space-y-1">
                            <div className="flex items-center justify-between font-semibold text-[var(--pm-danger-text)]">
                              <span>{item.type}</span>
                              <span>{item.severity}</span>
                            </div>
                            <p className="text-[var(--pm-text)]">{item.detail}</p>
                            {item.file_path && (
                              <div className="text-[11px] font-mono text-[var(--pm-text-muted)]">
                                {item.file_path}{item.line_number ? `:${item.line_number}` : ''}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : null
                  )}

                  {security.dependency_warnings?.length > 0 && (
                    <div className="space-y-1.5 pt-2 border-t border-[var(--pm-border)]">
                      <div className="text-xs font-semibold text-[var(--pm-text)]">Dependency Hygiene Notes</div>
                      {security.dependency_warnings.map((w, idx) => (
                        <p key={idx} className="text-xs text-[var(--pm-text-muted)]">&bull; {w}</p>
                      ))}
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* Tab 3: Structure, Documentation & Repository Health */}
            {activeTab === 'structure' && (
              <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="pm-card p-6 space-y-4">
                  <h3 className="font-heading text-base font-bold text-[var(--pm-text)]">
                    Code Structure &amp; Languages
                  </h3>
                  <p className="text-xs text-[var(--pm-text-muted)] leading-relaxed">
                    {structure.project_organization}
                  </p>

                  {Object.keys(structure.languages || {}).length > 0 && (
                    <div className="space-y-2">
                      <div className="text-xs font-semibold text-[var(--pm-text)]">Languages Breakdown</div>
                      {Object.entries(structure.languages).map(([lang, pct]) => (
                        <div key={lang} className="space-y-1">
                          <div className="flex justify-between text-xs">
                            <span className="font-medium text-[var(--pm-text)]">{lang}</span>
                            <span className="text-[var(--pm-text-muted)]">{pct}%</span>
                          </div>
                          <div className="h-2 rounded-full bg-[var(--pm-bg)] overflow-hidden border border-[var(--pm-border)]">
                            <div
                              className="h-full bg-[var(--pm-primary)] rounded-full"
                              style={{ width: `${Math.min(100, pct)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {structure.top_level_dirs?.length > 0 && (
                    <div className="space-y-1.5 pt-2 border-t border-[var(--pm-border)]">
                      <div className="text-xs font-semibold text-[var(--pm-text)]">Top-Level Directories</div>
                      <div className="flex flex-wrap gap-1.5">
                        {structure.top_level_dirs.map((d) => (
                          <span key={d.name} className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-[var(--pm-bg)] border border-[var(--pm-border)] text-[var(--pm-text)]">
                            {d.name}/ ({d.file_count})
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {structure.frameworks_and_dependencies?.length > 0 && (
                    <div className="space-y-1.5 pt-2 border-t border-[var(--pm-border)]">
                      <div className="text-xs font-semibold text-[var(--pm-text)]">Parsed Dependencies</div>
                      <div className="flex flex-wrap gap-1.5">
                        {structure.frameworks_and_dependencies.slice(0, 14).map((dep) => (
                          <span key={dep} className="text-[11px] px-2 py-0.5 rounded-md bg-[var(--pm-rose)]/55 border border-[var(--pm-rose-border)] text-[var(--pm-text)]">
                            {dep}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div className="pm-card p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="font-heading text-base font-bold text-[var(--pm-text)]">
                      Documentation Audit
                    </h3>
                    <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-[var(--pm-rose)] text-[var(--pm-primary)] border border-[var(--pm-rose-border)]">
                      {documentation.documentation_score ?? 0}%
                    </span>
                  </div>

                  <div className="space-y-2 text-xs">
                    {[
                      ['README File', documentation.has_readme],
                      ['Project Description', documentation.has_project_description],
                      ['Installation Steps', documentation.has_install_instructions],
                      ['Usage Instructions', documentation.has_usage_instructions],
                      ['API Documentation', documentation.has_api_docs],
                      ['Contribution Guidelines', documentation.has_contributing_guidelines],
                    ].map(([label, ok]) => (
                      <div key={label} className="flex items-center justify-between rounded-xl bg-[var(--pm-bg)] border border-[var(--pm-border)] px-3 py-2">
                        <span className="font-medium text-[var(--pm-text)]">{label}</span>
                        <span className={`font-semibold ${ok ? 'text-[var(--pm-primary)]' : 'text-[var(--pm-danger-text)]'}`}>
                          {ok ? 'Present' : 'Missing'}
                        </span>
                      </div>
                    ))}
                  </div>

                  {documentation.notes?.length > 0 && (
                    <div className="space-y-1 pt-2 border-t border-[var(--pm-border)] text-xs text-[var(--pm-text-muted)]">
                      {documentation.notes.map((n, idx) => (
                        <p key={idx}>&bull; {n}</p>
                      ))}
                    </div>
                  )}
                </div>

                <div className="pm-card p-6 space-y-4">
                  <h3 className="font-heading text-base font-bold text-[var(--pm-text)]">
                    Repository Health
                  </h3>
                  <div className="space-y-2.5 text-xs">
                    {[
                      ['Maintenance Status', health.maintenance_indicators],
                      ['Commit Activity', health.commit_activity],
                      ['Contributors', health.contributors],
                      ['Branch Information', health.branch_info],
                      ['Dependency Management', health.dependency_management],
                    ].map(([label, val]) => (
                      <div key={label} className="rounded-xl bg-[var(--pm-bg)] border border-[var(--pm-border)] p-3 space-y-1">
                        <div className="font-semibold text-[var(--pm-text)]">{label}</div>
                        <div className="text-[var(--pm-text-muted)] leading-relaxed">{val}</div>
                      </div>
                    ))}
                  </div>

                  {health.recent_commits?.length > 0 && (
                    <div className="space-y-1.5 pt-2 border-t border-[var(--pm-border)]">
                      <div className="text-xs font-semibold text-[var(--pm-text)]">Recent Commits</div>
                      {health.recent_commits.slice(0, 4).map((c) => (
                        <div key={c.sha} className="text-[11px] text-[var(--pm-text-muted)] truncate">
                          <code className="text-[var(--pm-primary)] font-semibold">{c.sha}</code> {c.message}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* Tab 4: File-by-File Breakdown */}
            {activeTab === 'files' && (
              <section className="space-y-4">
                <div className="pm-card flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between p-3">
                  <div className="relative flex-1">
                    <svg
                      className="w-4 h-4 text-[var(--pm-text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                    >
                      <circle cx="11" cy="11" r="8" />
                      <line x1="21" y1="21" x2="16.65" y2="16.65" />
                    </svg>
                    <input
                      type="text"
                      value={fileSearch}
                      onChange={(e) => setFileSearch(e.target.value)}
                      placeholder="Filter by file path, function name, or purpose..."
                      className="pm-input w-full pl-9 pr-4 py-1.5 text-sm"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {categories.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setSelectedCategory(cat)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                          selectedCategory === cat
                            ? 'bg-[var(--pm-primary)] text-[#FAF7F6]'
                            : 'bg-[var(--pm-bg)] text-[var(--pm-text-muted)] border border-[var(--pm-border)] hover:bg-[var(--pm-hover)] hover:text-[var(--pm-text)]'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredFiles.length === 0 ? (
                  <div className="pm-card p-8 text-center text-sm text-[var(--pm-text-muted)]">
                    No files match your filter criteria.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4">
                    {filteredFiles.map((fileItem) => {
                      const badgeStyle =
                        CATEGORY_COLORS[fileItem.category] ||
                        'bg-[var(--pm-bg)] text-[var(--pm-text-muted)] border-[var(--pm-border)]'

                      return (
                        <div key={fileItem.file_path} className="pm-card p-5 space-y-3">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <code className="text-sm font-bold text-[var(--pm-text)] break-all">
                              {fileItem.file_path}
                            </code>
                            <span
                              className={`shrink-0 self-start sm:self-auto text-[10px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${badgeStyle}`}
                            >
                              {fileItem.category}
                            </span>
                          </div>
                          <p className="text-sm text-[var(--pm-text-muted)] leading-relaxed">
                            {fileItem.purpose}
                          </p>
                          {fileItem.key_functions?.length > 0 && (
                            <ul className="space-y-1.5">
                              {fileItem.key_functions.map((fn, idx) => (
                                <li
                                  key={idx}
                                  className="text-xs text-[var(--pm-text)] bg-[var(--pm-bg)] border border-[var(--pm-border)] rounded-xl px-3 py-2 font-mono leading-relaxed"
                                >
                                  {fn}
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </section>
            )}
          </div>
        )}

        {/* Analysis History Panel */}
        {!analyzing && activeTab === 'history' && (
          <section className="pm-card p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-heading text-lg font-bold text-[var(--pm-text)]">
                  Saved Repository Analyses
                </h2>
                <p className="text-xs text-[var(--pm-text-muted)]">
                  Re-open previous repository evaluations or download their PDF reports.
                </p>
              </div>
              <button
                type="button"
                onClick={loadHistory}
                className="pm-btn-secondary px-3 py-1.5 text-xs font-semibold cursor-pointer"
              >
                Refresh
              </button>
            </div>

            {loadingHistory ? (
              <p className="text-xs text-[var(--pm-text-muted)] py-6 text-center">Loading history...</p>
            ) : history.length === 0 ? (
              <p className="text-xs text-[var(--pm-text-muted)] py-8 text-center">
                No GitHub repository analyses saved yet. Run an analysis above to populate your history.
              </p>
            ) : (
              <div className="divide-y divide-[var(--pm-border)]">
                {history.map((item) => (
                  <div
                    key={item.id}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-sm text-[var(--pm-text)]">
                          {item.owner ? `${item.owner}/${item.repository_name}` : item.repository_name}
                        </span>
                        {item.grade && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[var(--pm-primary)] text-[#FAF7F6]">
                            Grade {item.grade}
                          </span>
                        )}
                        {item.primary_language && (
                          <span className="pm-burgundy-pill text-[10px] font-semibold px-2 py-0.5 rounded-full">
                            {item.primary_language}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[var(--pm-text-muted)] truncate">
                        {item.repo_url} • Quality: {item.quality_score ?? 'N/A'}/100 • Security Flags: {item.security_findings_count ?? 0}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={loadingHistoryDetailId === item.id}
                        onClick={() => handleOpenHistoryItem(item.id)}
                        className="pm-btn-secondary px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-60"
                      >
                        {loadingHistoryDetailId === item.id ? 'Opening...' : 'View Dashboard'}
                      </button>
                      <button
                        type="button"
                        disabled={downloadingPdfId === item.id}
                        onClick={() => handleDownloadPdf(item.id, item.repository_name)}
                        className="pm-btn-primary px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-60"
                      >
                        {downloadingPdfId === item.id ? 'PDF...' : 'Download PDF'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </div>
    </AppLayout>
  )
}
