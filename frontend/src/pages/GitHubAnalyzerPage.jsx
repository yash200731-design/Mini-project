import { useCallback, useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import AppLayout from '../components/AppLayout'
import { useAuth } from '../context/useAuth'
import { apiClient } from '../lib/api'
import { supabase } from '../lib/supabase'

const CATEGORY_COLORS = {
  'Entry Point': 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800',
  'Router / API': 'bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-300 border-sky-200 dark:border-sky-800',
  'Service / Logic': 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
  'UI Component': 'bg-violet-100 text-violet-800 dark:bg-violet-950/70 dark:text-violet-300 border-violet-200 dark:border-violet-800',
  'Page / View': 'bg-purple-100 text-purple-800 dark:bg-purple-950/70 dark:text-purple-300 border-purple-200 dark:border-purple-800',
  'Database / Schema': 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300 border-amber-200 dark:border-amber-800',
  'Config / Build': 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-300 border-slate-200 dark:border-slate-700',
  Test: 'bg-teal-100 text-teal-800 dark:bg-teal-950/70 dark:text-teal-300 border-teal-200 dark:border-teal-800',
  Documentation: 'bg-orange-100 text-orange-800 dark:bg-orange-950/70 dark:text-orange-300 border-orange-200 dark:border-orange-800',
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
  const [analyzing, setAnalyzing] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)

  const [activeTab, setActiveTab] = useState('files') // 'files' | 'overview'
  const [fileSearch, setFileSearch] = useState('')
  const [selectedCategory, setSelectedCategory] = useState('All')
  const [copied, setCopied] = useState(false)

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

  useEffect(() => {
    Promise.resolve().then(() => {
      loadProjects()
    })
  }, [loadProjects])

  async function handleAnalyzeRepo(e) {
    e.preventDefault()
    if (!repoUrl.trim()) {
      setError('Please enter a public GitHub repository URL (e.g. https://github.com/owner/repo).')
      return
    }

    setAnalyzing(true)
    setError('')
    try {
      const endpoint = selectedProjectId
        ? `/api/projects/${selectedProjectId}/ai/github-analyze`
        : '/api/ai/github-analyze'

      const res = await apiClient.post(
        endpoint,
        {
          repo_url: repoUrl.trim(),
          project_id: selectedProjectId || null,
          branch: branch.trim() || null,
          max_files: 60,
        },
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      )
      setResult(res.data)
      setSelectedCategory('All')
      setFileSearch('')
      setActiveTab('files')
    } catch (err) {
      setError(
        err.response?.data?.detail ||
          'Failed to analyze GitHub repository. Make sure the repository is public and your FastAPI backend + Gemini API key are active.'
      )
    } finally {
      setAnalyzing(false)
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
    const md = `# GitHub Repository Analysis: ${result.owner}/${result.repo_name}
- **Branch:** ${result.branch}
- **URL:** ${result.repo_url}
- **Primary Language:** ${result.primary_language || 'Mixed'}
- **Files Analyzed:** ${result.analyzed_files_count} / ${result.total_repo_files}
${result.project_title ? `- **Aligned Academic Project:** ${result.project_title}` : ''}

## Architecture Overview
${result.architecture_summary}

${result.project_alignment ? `## Academic Project Alignment\n${result.project_alignment}\n` : ''}
## Tech Stack
${(result.tech_stack || []).map((t) => `- ${t}`).join('\n')}

## Execution / Architecture Flow
${(result.architecture_flow || []).map((step, i) => `${i + 1}. ${step}`).join('\n')}

## File-by-File Function Breakdown
${(result.file_functions || [])
  .map(
    (f) =>
      `### \`${f.file_path}\` (${f.category})\n${f.purpose}\n` +
      (f.key_functions?.length
        ? f.key_functions.map((fn) => `- ${fn}`).join('\n')
        : '')
  )
  .join('\n\n')}

## Viva Defense Highlights
${(result.viva_highlights || []).map((v, i) => `${i + 1}. ${v}`).join('\n')}
`
    navigator.clipboard.writeText(md)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const currentProject = projects.find((p) => p.id === selectedProjectId)

  return (
    <AppLayout
      activeProjectId={selectedProjectId || null}
      activeProjectTitle={currentProject?.title || null}
    >
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                GitHub Codebase Intelligence
              </span>
              <span className="text-xs text-slate-400">
                Architecture &amp; Per-File Function Explorer
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white mt-1">
              GitHub Repository Analyzer
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-2xl">
              Paste any public GitHub repository URL to inspect its system architecture, compare alignment with your academic project, and discover the exact role and functions of every file.
            </p>
          </div>
        </div>

        {/* Analyzer Form Card */}
        <form
          onSubmit={handleAnalyzeRepo}
          className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-sm space-y-4"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-6 space-y-1">
              <label
                htmlFor="github-repo-url"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                GitHub Repository URL *
              </label>
              <input
                id="github-repo-url"
                type="text"
                required
                value={repoUrl}
                onChange={(e) => setRepoUrl(e.target.value)}
                placeholder="https://github.com/owner/repository"
                disabled={analyzing}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:border-indigo-500 focus:outline-none placeholder-slate-400"
              />
            </div>

            <div className="lg:col-span-4 space-y-1">
              <label
                htmlFor="github-project-context"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Align With Project (Optional)
              </label>
              <select
                id="github-project-context"
                value={selectedProjectId}
                onChange={(e) => setSelectedProjectId(e.target.value)}
                disabled={analyzing || loadingProjects}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2.5 text-sm text-slate-900 dark:text-white focus:border-indigo-500 focus:outline-none"
              >
                <option value="">Standalone Repository Analysis</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-2 space-y-1">
              <label
                htmlFor="github-branch"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Branch (Optional)
              </label>
              <input
                id="github-branch"
                type="text"
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                placeholder="main"
                disabled={analyzing}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2.5 text-sm text-slate-900 dark:text-white focus:border-indigo-500 focus:outline-none placeholder-slate-400"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            <p className="text-[11px] text-slate-400">
              Scans up to 60 prioritized source files (ignores <code className="text-slate-500 dark:text-slate-300">node_modules</code>, binaries, and lockfiles).
            </p>
            <button
              type="submit"
              disabled={analyzing}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 px-5 py-2.5 text-sm font-semibold text-white shadow-md shadow-indigo-600/20 disabled:opacity-60 transition cursor-pointer shrink-0"
            >
              {analyzing ? (
                <>
                  <svg className="animate-spin w-4 h-4" viewBox="0 0 24 24" fill="none">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                  </svg>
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

        {/* Error Banner */}
        {error && (
          <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 p-4 text-sm text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}

        {/* Loading State */}
        {analyzing && (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-12 text-center space-y-3">
            <div className="h-10 w-10 mx-auto animate-spin rounded-full border-4 border-indigo-600 border-t-transparent" />
            <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200">
              Cloning metadata &amp; inspecting every source file...
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Fetching repository tree from GitHub and generating function-by-function documentation with Gemini AI. This can take 10–25 seconds for multi-file projects.
            </p>
          </div>
        )}

        {/* Empty Initial State */}
        {!analyzing && !result && (
          <div className="rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-800 bg-white/50 dark:bg-slate-900/50 p-12 text-center space-y-3">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
              <svg className="w-7 h-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <polyline points="16 18 22 12 16 6" />
                <polyline points="8 6 2 12 8 18" />
              </svg>
            </div>
            <h3 className="text-base font-bold text-slate-800 dark:text-slate-200">
              Ready to Inspect Any Public GitHub Repository
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
              Enter a GitHub repository URL above to automatically map its directory architecture and generate a complete file-by-file breakdown of functions, classes, and dependencies.
            </p>
          </div>
        )}

        {/* Analysis Results */}
        {!analyzing && result && (
          <div className="space-y-6">
            {/* Repository Overview Header */}
            <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4">
              <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                      Branch: {result.branch}
                    </span>
                    {result.primary_language && (
                      <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                        {result.primary_language}
                      </span>
                    )}
                    <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                      ★ {result.stars} stars
                    </span>
                    <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                      {result.analyzed_files_count} / {result.total_repo_files} files analyzed
                    </span>
                  </div>

                  <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                    <a
                      href={result.repo_url}
                      target="_blank"
                      rel="noreferrer"
                      className="hover:text-indigo-600 dark:hover:text-indigo-400 transition underline-offset-4 hover:underline"
                    >
                      {result.owner}/{result.repo_name}
                    </a>
                  </h2>

                  {result.description && (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {result.description}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleCopyMarkdown}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition cursor-pointer"
                  >
                    {copied ? '✓ Copied Markdown' : 'Copy Full Report'}
                  </button>
                </div>
              </div>

              {/* Project Alignment Banner (when linked to an academic project) */}
              {result.project_alignment && (
                <div className="rounded-xl bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-900/60 p-4 space-y-1">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                    Alignment With Project: {result.project_title}
                  </div>
                  <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                    {result.project_alignment}
                  </p>
                </div>
              )}
            </section>

            {/* Navigation Tabs */}
            <div className="flex border-b border-slate-200 dark:border-slate-800 gap-2">
              <button
                type="button"
                onClick={() => setActiveTab('files')}
                className={`pb-3 px-4 text-sm font-semibold border-b-2 transition cursor-pointer flex items-center gap-2 ${
                  activeTab === 'files'
                    ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                    : 'border-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400'
                }`}
              >
                File-by-File Functions
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300">
                  {result.file_functions?.length || 0}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('overview')}
                className={`pb-3 px-4 text-sm font-semibold border-b-2 transition cursor-pointer ${
                  activeTab === 'overview'
                    ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                    : 'border-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400'
                }`}
              >
                Architecture &amp; Viva Highlights
              </button>
            </div>

            {/* Tab 1: File-by-File Breakdown */}
            {activeTab === 'files' && (
              <section className="space-y-4">
                {/* Search & Category Filter */}
                <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
                  <div className="relative flex-1">
                    <svg
                      className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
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
                      className="w-full pl-9 pr-4 py-1.5 text-sm bg-transparent rounded-lg border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200 focus:outline-none focus:border-indigo-500 placeholder-slate-400"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {categories.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setSelectedCategory(cat)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                          selectedCategory === cat
                            ? 'bg-indigo-600 text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Files List */}
                {filteredFiles.length === 0 ? (
                  <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center text-sm text-slate-500">
                    No files match your filter criteria.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4">
                    {filteredFiles.map((fileItem) => {
                      const badgeStyle =
                        CATEGORY_COLORS[fileItem.category] ||
                        'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border-slate-200 dark:border-slate-700'

                      return (
                        <div
                          key={fileItem.file_path}
                          className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-xs space-y-3"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <svg
                                className="w-4 h-4 text-indigo-500 shrink-0"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2"
                              >
                                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                                <polyline points="14 2 14 8 20 8" />
                              </svg>
                              <code className="text-sm font-bold text-slate-900 dark:text-white break-all">
                                {fileItem.file_path}
                              </code>
                            </div>
                            <span
                              className={`shrink-0 self-start sm:self-auto text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${badgeStyle}`}
                            >
                              {fileItem.category}
                            </span>
                          </div>

                          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                            {fileItem.purpose}
                          </p>

                          {fileItem.key_functions?.length > 0 && (
                            <div className="space-y-1.5 pt-1">
                              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                                Functions / Exports Inside This File
                              </div>
                              <ul className="space-y-1.5">
                                {fileItem.key_functions.map((fn, idx) => (
                                  <li
                                    key={idx}
                                    className="text-xs text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 rounded-lg px-3 py-2 font-mono leading-relaxed"
                                  >
                                    {fn}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}

                          {fileItem.dependencies?.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5 pt-1">
                              <span className="text-[11px] font-semibold text-slate-400 mr-1">
                                Uses:
                              </span>
                              {fileItem.dependencies.map((dep, idx) => (
                                <span
                                  key={idx}
                                  className="text-[11px] px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700"
                                >
                                  {dep}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </section>
            )}

            {/* Tab 2: Architecture Overview & Flow */}
            {activeTab === 'overview' && (
              <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="lg:col-span-2 space-y-6">
                  <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-3 shadow-xs">
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      System Architecture Summary
                    </h3>
                    <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                      {result.architecture_summary}
                    </p>
                  </div>

                  {result.architecture_flow?.length > 0 && (
                    <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-xs">
                      <h3 className="text-base font-bold text-slate-900 dark:text-white">
                        Execution &amp; Data Flow
                      </h3>
                      <ol className="space-y-3">
                        {result.architecture_flow.map((step, idx) => (
                          <li key={idx} className="flex items-start gap-3 text-sm text-slate-700 dark:text-slate-300">
                            <span className="w-6 h-6 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-bold text-xs flex items-center justify-center shrink-0 border border-indigo-200 dark:border-indigo-800">
                              {idx + 1}
                            </span>
                            <span className="leading-relaxed pt-0.5">{step}</span>
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}
                </div>

                <div className="space-y-6">
                  {result.tech_stack?.length > 0 && (
                    <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-3 shadow-xs">
                      <h3 className="text-base font-bold text-slate-900 dark:text-white">
                        Detected Tech Stack
                      </h3>
                      <div className="flex flex-wrap gap-2">
                        {result.tech_stack.map((tech, idx) => (
                          <span
                            key={idx}
                            className="text-xs font-semibold px-3 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-100 dark:border-indigo-900"
                          >
                            {tech}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {result.viva_highlights?.length > 0 && (
                    <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-3 shadow-xs">
                      <h3 className="text-base font-bold text-slate-900 dark:text-white">
                        Viva &amp; Improvement Notes
                      </h3>
                      <ul className="space-y-2.5">
                        {result.viva_highlights.map((note, idx) => (
                          <li
                            key={idx}
                            className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed"
                          >
                            <span className="text-emerald-500 font-bold mt-0.5">•</span>
                            <span>{note}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </section>
            )}
          </div>
        )}
      </div>
    </AppLayout>
  )
}
