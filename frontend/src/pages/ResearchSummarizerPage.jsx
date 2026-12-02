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
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[var(--pm-border)] pb-5">
          <div>
            <div className="flex items-center gap-2">
              <span className="pm-lavender-pill text-[10px] uppercase font-semibold tracking-wider px-2.5 py-0.5 rounded-full">
                Step 9B &bull; AI Module
              </span>
              <span className="text-xs text-[var(--pm-text-muted)]">Literature Review &amp; Paper Synthesis</span>
            </div>
            <h1 className="font-heading text-2xl sm:text-3xl font-bold text-[var(--pm-text)] mt-1.5">
              Research Paper Summarizer
            </h1>
            <p className="text-xs sm:text-sm text-[var(--pm-text-muted)] mt-1 max-w-2xl">
              Extract abstract, problem statement, methodologies, empirical findings, and limitations from uploaded IEEE / ACM papers or project synopses.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={selectedProjectId}
              onChange={(e) => {
                setSelectedProjectId(e.target.value)
                setSummary(null)
              }}
              disabled={loading}
              className="pm-input text-xs px-3 py-2 font-medium"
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
              className="pm-input text-xs px-3 py-2 font-medium max-w-xs truncate"
            >
              {documents.length === 0 ? (
                <option value="">No documents uploaded</option>
              ) : (
                documents.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.filename}
                  </option>
                ))
              )}
            </select>

            <button
              type="button"
              onClick={handleSummarize}
              disabled={!selectedDocId || loading}
              className="pm-btn-primary px-4 py-2 text-xs font-semibold disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
            >
              {loading && <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-[#FAF9F6] border-t-transparent" />}
              {loading ? 'Synthesizing...' : 'Summarize Paper'}
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-[#EED5D5] bg-[#FDF2F2] p-4 text-xs text-[#8B3A3A]">
            {error}
          </div>
        )}

        {/* If no documents exist in project */}
        {documents.length === 0 && !loadingDocs && (
          <div className="rounded-2xl border border-[#EFE0BF] bg-[#FDF6E9] p-6 text-center space-y-2.5">
            <p className="font-heading text-sm font-bold text-[#7A541C]">
              No documents found in &ldquo;{currentProject?.title}&rdquo;
            </p>
            <p className="text-xs text-[#5C492B]">
              Upload your research paper (.pdf, .docx, .txt) in the project&apos;s Documents tab to summarize it.
            </p>
            {selectedProjectId && (
              <Link
                to={`/projects/${selectedProjectId}`}
                className="pm-btn-primary inline-block mt-1 px-4 py-2 text-xs font-semibold"
              >
                Go to Document Upload &rarr;
              </Link>
            )}
          </div>
        )}

        {/* Empty State */}
        {!summary && !loading && documents.length > 0 && (
          <div className="pm-card border-dashed p-12 text-center space-y-3">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-[var(--pm-sage)] border border-[var(--pm-sage-border)] flex items-center justify-center text-[var(--pm-primary)]">
              <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                <polyline points="14 2 14 8 20 8" />
              </svg>
            </div>
            <h3 className="font-heading text-base font-bold text-[var(--pm-text)]">
              Ready to Summarize &ldquo;{currentDoc?.filename}&rdquo;
            </h3>
            <p className="text-xs text-[var(--pm-text-muted)] max-w-md mx-auto leading-relaxed">
              Click <strong className="text-[var(--pm-text)]">&quot;Summarize Paper&quot;</strong> to analyze the problem statement, experimental methodology, key findings, and future scope with zero hallucinations.
            </p>
            <button
              type="button"
              onClick={handleSummarize}
              className="pm-btn-primary px-4 py-2 text-xs font-semibold cursor-pointer"
            >
              Start Academic Synthesis
            </button>
          </div>
        )}

        {/* Structured Summary Cards */}
        {summary && (
          <div className="space-y-6">
            {/* Title & Copy Bar */}
            <div className="pm-card p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <span className="pm-lavender-pill inline-block text-[10px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full">
                  {summary.filename}
                </span>
                <h2 className="font-heading text-xl font-bold text-[var(--pm-text)]">
                  {summary.title}
                </h2>
                <p className="text-xs text-[var(--pm-text-muted)]">
                  Synthesized across {summary.source_chunk_count} document chunks with grounded citations
                </p>
              </div>

              <button
                type="button"
                onClick={handleCopySummary}
                className="pm-btn-secondary shrink-0 px-3.5 py-2 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <svg className="w-4 h-4 text-[var(--pm-text-muted)]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                  <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                </svg>
                {copied ? '✓ Copied Summary' : 'Copy Summary'}
              </button>
            </div>

            {/* Abstract & Problem Statement Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="pm-card p-5 space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--pm-primary)]">
                  Abstract Summary
                </h3>
                <p className="text-xs sm:text-sm text-[var(--pm-text-muted)] leading-relaxed">
                  {summary.abstract_summary}
                </p>
              </div>

              <div className="pm-card p-5 space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--pm-lavender-ink)]">
                  Problem Statement
                </h3>
                <p className="text-xs sm:text-sm text-[var(--pm-text-muted)] leading-relaxed">
                  {summary.problem_statement}
                </p>
              </div>
            </div>

            {/* Methodology & Tech Stack */}
            <div className="pm-card p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-heading text-sm font-bold text-[var(--pm-text)]">
                  Research Methodology &amp; Pipeline
                </h3>
                <span className="text-xs text-[var(--pm-text-muted)] font-mono">System Approach</span>
              </div>
              <p className="text-xs sm:text-sm text-[var(--pm-text-muted)] leading-relaxed">
                {summary.methodology}
              </p>

              {summary.technologies_used && summary.technologies_used.length > 0 && (
                <div className="pt-3 border-t border-[var(--pm-border)]">
                  <span className="text-[11px] font-semibold text-[var(--pm-text-muted)] block mb-2">
                    Technologies &amp; Libraries:
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {summary.technologies_used.map((tech, i) => (
                      <span key={i} className="px-2.5 py-0.5 rounded-full bg-[var(--pm-sage)]/70 text-[var(--pm-text)] text-xs font-medium border border-[var(--pm-sage-border)]">
                        {tech}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Key Findings vs Limitations */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="pm-card p-5 space-y-3">
                <h3 className="font-heading text-sm font-bold text-[var(--pm-primary)] flex items-center gap-2">
                  <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                  Key Findings &amp; Outcomes
                </h3>
                <ul className="space-y-2">
                  {(summary.key_findings || []).map((f, i) => (
                    <li key={i} className="text-xs text-[var(--pm-text-muted)] flex items-start gap-2 leading-relaxed">
                      <span className="text-[var(--pm-primary)] font-bold">&bull;</span>
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="pm-card p-5 space-y-3">
                <h3 className="font-heading text-sm font-bold text-[#7A541C] flex items-center gap-2">
                  <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <circle cx="12" cy="12" r="10" />
                    <line x1="12" y1="8" x2="12" y2="12" />
                    <line x1="12" y1="16" x2="12.01" y2="16" />
                  </svg>
                  Limitations &amp; Constraints
                </h3>
                <ul className="space-y-2">
                  {(summary.limitations || []).map((l, i) => (
                    <li key={i} className="text-xs text-[var(--pm-text-muted)] flex items-start gap-2 leading-relaxed">
                      <span className="text-[#7A541C] font-bold">&bull;</span>
                      <span>{l}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Future Scope */}
            {summary.future_scope && (
              <div className="pm-card p-5 space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--pm-lavender-ink)]">
                  Future Scope &amp; Extensions
                </h3>
                <p className="text-xs sm:text-sm text-[var(--pm-text-muted)] leading-relaxed">
                  {summary.future_scope}
                </p>
              </div>
            )}

            {/* Missing Information Notice */}
            {summary.missing_information && summary.missing_information.length > 0 && (
              <div className="rounded-2xl bg-[var(--pm-sage)]/45 border border-[var(--pm-sage-border)] p-4 text-xs space-y-1.5">
                <span className="font-semibold text-[var(--pm-text)] block">
                  Information Missing from Document Excerpt (Not Hallucinated):
                </span>
                <ul className="list-disc list-inside text-[var(--pm-text-muted)] space-y-1">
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
