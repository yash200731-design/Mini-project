import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import AppLayout from '../components/AppLayout'
import { useAuth } from '../context/useAuth'
import { apiClient } from '../lib/api'
import { supabase } from '../lib/supabase'

export default function ResearchSummarizerPage() {
  const { projectId: urlProjectId } = useParams()
  const { session, user } = useAuth()
  const token = session?.access_token

  const [projects, setProjects] = useState([])
  const [selectedProjectId, setSelectedProjectId] = useState(urlProjectId || '')
  const [documents, setDocuments] = useState([])
  const [selectedDocId, setSelectedDocId] = useState('')
  const [summary, setSummary] = useState(null)
  const [loading, setLoading] = useState(false)
  const [loadingDocs, setLoadingDocs] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)

  // 1. Fetch user projects
  const loadProjects = useCallback(async () => {
    if (!token && !user) return
    try {
      const res = await apiClient.get('/api/projects', {
        headers: { Authorization: `Bearer ${token}` },
      })
      const list = res.data || []
      setProjects(list)
      if (!selectedProjectId && list.length > 0) {
        setSelectedProjectId(list[0].id)
      }
    } catch {
      if (supabase && user?.id) {
        try {
          const { data } = await supabase
            .from('projects')
            .select('id, title')
            .eq('user_id', user.id)
            .order('created_at', { ascending: false })
          setProjects(data || [])
          if (!selectedProjectId && data && data.length > 0) {
            setSelectedProjectId(data[0].id)
          }
        } catch {
          // ignore
        }
      }
    }
  }, [token, user, selectedProjectId])

  // 2. Fetch documents for selected project
  const loadDocuments = useCallback(async (pid) => {
    if (!pid || (!token && !user)) return
    setLoadingDocs(true)
    try {
      const res = await apiClient.get(`/api/projects/${pid}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      const docs = res.data?.documents || []
      setDocuments(docs)
      if (docs.length > 0) {
        setSelectedDocId(docs[0].id)
      } else {
        setSelectedDocId('')
      }
    } catch {
      if (supabase && user?.id) {
        try {
          const { data } = await supabase
            .from('documents')
            .select('id, filename, file_type')
            .eq('project_id', pid)
            .eq('user_id', user.id)
            .order('created_at', { ascending: false })
          setDocuments(data || [])
          if (data && data.length > 0) {
            setSelectedDocId(data[0].id)
          } else {
            setSelectedDocId('')
          }
        } catch {
          // ignore
        }
      }
    } finally {
      setLoadingDocs(false)
    }
  }, [token, user])

  useEffect(() => {
    Promise.resolve().then(() => {
      loadProjects()
    })
  }, [loadProjects])

  useEffect(() => {
    if (selectedProjectId) {
      Promise.resolve().then(() => {
        loadDocuments(selectedProjectId)
      })
    }
  }, [selectedProjectId, loadDocuments])

  // Generate research summary
  async function handleSummarize() {
    if (!selectedProjectId || !selectedDocId) {
      setError('Please select both a project and a document to summarize.')
      return
    }

    setLoading(true)
    setError('')
    try {
      const res = await apiClient.post(
        `/api/projects/${selectedProjectId}/documents/${selectedDocId}/summarize`,
        {},
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      )
      setSummary(res.data)
    } catch (err) {
      setError(
        err.response?.data?.detail ||
          'Failed to generate summary. Ensure your document is uploaded and backend is running.'
      )
    } finally {
      setLoading(false)
    }
  }

  function handleCopySummary() {
    if (!summary) return
    const text = `# Academic Summary: ${summary.title}
Document: ${summary.filename}

## Abstract
${summary.abstract_summary}

## Problem Statement
${summary.problem_statement}

## Methodology & Approach
${summary.methodology}

## Technologies Used
${(summary.technologies_used || []).join(', ')}

## Key Findings & Benchmarks
${(summary.key_findings || []).map((f) => `- ${f}`).join('\n')}

## Limitations & Constraints
${(summary.limitations || []).map((l) => `- ${l}`).join('\n')}

## Future Scope
${summary.future_scope}

## Missing Information (Not Found in Excerpts)
${(summary.missing_information || []).map((m) => `- ${m}`).join('\n')}

## Overall Takeaway
${summary.overall_summary}
`
    navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const currentProject = projects.find((p) => p.id === selectedProjectId)
  const currentDoc = documents.find((d) => d.id === selectedDocId)

  return (
    <AppLayout activeProjectId={selectedProjectId} activeProjectTitle={currentProject?.title}>
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                Step 9B: AI Module
              </span>
              <span className="text-xs text-slate-400">Literature Review &amp; Academic Paper Synthesis</span>
            </div>
            <h1 className="text-2xl font-black text-slate-900 dark:text-white mt-1">
              Research Paper Summarizer
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Extract abstract, problem statement, methodologies, empirical findings, and limitations from uploaded IEEE / ACM papers or project synopses.
            </p>
          </div>

          {/* Selectors and Action */}
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedProjectId}
              onChange={(e) => {
                setSelectedProjectId(e.target.value)
                setSummary(null)
              }}
              disabled={loading}
              className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 text-xs px-3 py-2 focus:border-indigo-500 focus:outline-none"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>

            <select
              value={selectedDocId}
              onChange={(e) => {
                setSelectedDocId(e.target.value)
                setSummary(null)
              }}
              disabled={loading || loadingDocs || documents.length === 0}
              className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 text-xs px-3 py-2 focus:border-indigo-500 focus:outline-none max-w-xs truncate"
            >
              {documents.length === 0 ? (
                <option value="">No documents uploaded</option>
              ) : (
                documents.map((d) => (
                  <option key={d.id} value={d.id}>
                    📄 {d.filename}
                  </option>
                ))
              )}
            </select>

            <button
              type="button"
              onClick={handleSummarize}
              disabled={!selectedDocId || loading}
              className="rounded-xl bg-indigo-600 hover:bg-indigo-500 px-4 py-2 text-xs font-semibold text-white shadow-sm disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
            >
              {loading && <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />}
              {loading ? 'Synthesizing...' : 'Summarize Paper'}
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-2xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 p-4 text-xs text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}

        {/* If no documents exist in project */}
        {documents.length === 0 && !loadingDocs && (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-amber-50/60 dark:bg-amber-950/20 p-6 text-center space-y-2">
            <p className="text-sm font-semibold text-amber-800 dark:text-amber-300">
              No documents found in &ldquo;{currentProject?.title}&rdquo;
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Upload your research paper (.pdf, .docx, .txt) in the project&apos;s Documents tab to summarize it.
            </p>
            {selectedProjectId && (
              <Link
                to={`/projects/${selectedProjectId}`}
                className="inline-block mt-2 px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-500"
              >
                Go to Document Upload &rarr;
              </Link>
            )}
          </div>
        )}

        {/* Empty State */}
        {!summary && !loading && documents.length > 0 && (
          <div className="rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-12 text-center space-y-3">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-blue-50 dark:bg-blue-950 flex items-center justify-center text-blue-600 dark:text-blue-400">
              <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                <polyline points="14 2 14 8 20 8" />
              </svg>
            </div>
            <h3 className="text-base font-bold text-slate-800 dark:text-slate-200">
              Ready to Summarize &ldquo;{currentDoc?.filename}&rdquo;
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Click <strong>&quot;Summarize Paper&quot;</strong> to analyze the problem statement, experimental methodology, key findings, and future scope with zero hallucinations.
            </p>
            <button
              type="button"
              onClick={handleSummarize}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 cursor-pointer"
            >
              Start Academic Synthesis
            </button>
          </div>
        )}

        {/* Structured Summary Cards */}
        {summary && (
          <div className="space-y-6">
            {/* Title & Copy Bar */}
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950 border border-blue-200 dark:border-blue-800 px-2 py-0.5 rounded-full">
                  {summary.filename}
                </span>
                <h2 className="text-xl font-bold text-slate-900 dark:text-white mt-1">
                  {summary.title}
                </h2>
                <p className="text-xs text-slate-400">
                  Synthesized across {summary.source_chunk_count} document chunks with grounded citations
                </p>
              </div>

              <button
                type="button"
                onClick={handleCopySummary}
                className="shrink-0 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5 cursor-pointer"
              >
                <svg className="w-4 h-4 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                  <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                </svg>
                {copied ? '✓ Copied Summary' : 'Copy Summary'}
              </button>
            </div>

            {/* Abstract & Problem Statement Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                  Abstract Summary
                </h3>
                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  {summary.abstract_summary}
                </p>
              </div>

              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400">
                  Problem Statement
                </h3>
                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  {summary.problem_statement}
                </p>
              </div>
            </div>

            {/* Methodology & Tech Stack */}
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Research Methodology &amp; Pipeline
                </h3>
                <span className="text-xs text-slate-400 font-mono">System Approach</span>
              </div>
              <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                {summary.methodology}
              </p>

              {summary.technologies_used && summary.technologies_used.length > 0 && (
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                  <span className="text-[11px] font-semibold text-slate-500 block mb-2">Technologies &amp; Libraries:</span>
                  <div className="flex flex-wrap gap-1.5">
                    {summary.technologies_used.map((tech, i) => (
                      <span key={i} className="px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-medium border border-slate-200 dark:border-slate-700">
                        {tech}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Key Findings vs Limitations */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Key Findings */}
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-900/60 p-5 space-y-3">
                <h3 className="text-sm font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-2">
                  <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                  Key Findings &amp; Outcomes
                </h3>
                <ul className="space-y-2">
                  {(summary.key_findings || []).map((f, i) => (
                    <li key={i} className="text-xs text-slate-700 dark:text-slate-300 flex items-start gap-2">
                      <span className="text-emerald-500 font-bold">•</span>
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Limitations */}
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-900/60 p-5 space-y-3">
                <h3 className="text-sm font-bold text-amber-700 dark:text-amber-400 flex items-center gap-2">
                  <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <circle cx="12" cy="12" r="10" />
                    <line x1="12" y1="8" x2="12" y2="12" />
                    <line x1="12" y1="16" x2="12.01" y2="16" />
                  </svg>
                  Limitations &amp; Constraints
                </h3>
                <ul className="space-y-2">
                  {(summary.limitations || []).map((l, i) => (
                    <li key={i} className="text-xs text-slate-700 dark:text-slate-300 flex items-start gap-2">
                      <span className="text-amber-500 font-bold">•</span>
                      <span>{l}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Future Scope */}
            {summary.future_scope && (
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-violet-600 dark:text-violet-400">
                  Future Scope &amp; Extensions
                </h3>
                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  {summary.future_scope}
                </p>
              </div>
            )}

            {/* Missing Information Notice */}
            {summary.missing_information && summary.missing_information.length > 0 && (
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 p-4 text-xs space-y-1.5">
                <span className="font-bold text-slate-600 dark:text-slate-300 block">
                  Information Missing from Document Excerpt (Not Hallucinated):
                </span>
                <ul className="list-disc list-inside text-slate-500 dark:text-slate-400 space-y-1">
                  {summary.missing_information.map((m, i) => (
                    <li key={i}>{m}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
    </AppLayout>
  )
}
