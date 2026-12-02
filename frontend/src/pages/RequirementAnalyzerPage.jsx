import { useCallback, useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import AppLayout from '../components/AppLayout'
import { useAuth } from '../context/useAuth'
import { apiClient } from '../lib/api'
import { supabase } from '../lib/supabase'

export default function RequirementAnalyzerPage() {
  const { projectId: urlProjectId } = useParams()
  const { session, user } = useAuth()
  const token = session?.access_token

  const [projects, setProjects] = useState([])
  const [selectedProjectId, setSelectedProjectId] = useState(urlProjectId || '')
  const [analysis, setAnalysis] = useState(null)
  const [loading, setLoading] = useState(false)
  const [loadingProjects, setLoadingProjects] = useState(true)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const [activeTab, setActiveTab] = useState('overview')

  const loadProjects = useCallback(async () => {
    if (!token && !user) return
    setLoadingProjects(true)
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
            .select('id, title, description')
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
    } finally {
      setLoadingProjects(false)
    }
  }, [token, user, selectedProjectId])

  useEffect(() => {
    Promise.resolve().then(() => {
      loadProjects()
    })
  }, [loadProjects])

  async function handleAnalyze() {
    if (!selectedProjectId) {
      setError('Please select a project to analyze.')
      return
    }

    setLoading(true)
    setError('')
    try {
      const res = await apiClient.post(
        `/api/projects/${selectedProjectId}/ai/analyze-requirements`,
        {},
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      )
      setAnalysis(res.data)
    } catch (err) {
      setError(
        err.response?.data?.detail ||
          'Failed to run Requirement Analyzer. Make sure your FastAPI backend and Gemini API key are active.'
      )
    } finally {
      setLoading(false)
    }
  }

  function handleCopyReport() {
    if (!analysis) return
    const text = `# Requirement Analysis Report: ${analysis.project_title}
Completeness Score: ${analysis.completeness_score}/100

## Executive Summary
${analysis.summary}

## Project Objectives
${(analysis.objectives || []).map((o, i) => `${i + 1}. ${o}`).join('\n')}

## Functional Requirements
${(analysis.functional_requirements || [])
  .map((f) => `- [${f.priority}] ${f.title}: ${f.description}`)
  .join('\n')}

## Non-Functional Requirements
${(analysis.non_functional_requirements || [])
  .map((n) => `- [${n.category}] ${n.description}`)
  .join('\n')}

## Technical Requirements
${(analysis.technical_requirements || [])
  .map((t) => `- [${t.area}] ${t.detail}`)
  .join('\n')}

## Missing Requirements / Gaps
${(analysis.missing_requirements || [])
  .map((m) => `- [${m.importance}] ${m.issue} -> Impact: ${m.impact}`)
  .join('\n')}

## Recommendations for Project Viva
${(analysis.recommendations || []).map((r, i) => `${i + 1}. ${r}`).join('\n')}
`
    navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const currentProject = projects.find((p) => p.id === selectedProjectId)

  return (
    <AppLayout activeProjectId={selectedProjectId} activeProjectTitle={currentProject?.title}>
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[var(--pm-border)] pb-5">
          <div>
            <div className="flex items-center gap-2">
              <span className="pm-lavender-pill text-[10px] uppercase font-semibold tracking-wider px-2.5 py-0.5 rounded-full">
                Step 9A &bull; AI Module
              </span>
              <span className="text-xs text-[var(--pm-text-muted)]">Software Requirements Specification Audit</span>
            </div>
            <h1 className="font-heading text-2xl sm:text-3xl font-bold text-[var(--pm-text)] mt-1.5">
              Requirement Analyzer
            </h1>
            <p className="text-xs sm:text-sm text-[var(--pm-text-muted)] mt-1 max-w-2xl">
              Analyze project objectives, functional &amp; technical specs, detect critical missing requirements, and receive recommendations for evaluation.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={selectedProjectId}
              onChange={(e) => {
                setSelectedProjectId(e.target.value)
                setAnalysis(null)
              }}
              disabled={loading || loadingProjects}
              className="pm-input text-xs px-3 py-2 font-medium"
            >
              {projects.length === 0 ? (
                <option value="">No projects found</option>
              ) : (
                projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))
              )}
            </select>

            <button
              type="button"
              onClick={handleAnalyze}
              disabled={!selectedProjectId || loading}
              className="pm-btn-primary px-4 py-2 text-xs font-semibold disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
            >
              {loading && <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-[#FAF9F6] border-t-transparent" />}
              {loading ? 'Auditing Requirements...' : 'Analyze Requirements'}
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-[#EED5D5] bg-[#FDF2F2] p-4 text-xs text-[#8B3A3A]">
            {error}
          </div>
        )}

        {/* Empty State */}
        {!analysis && !loading && (
          <div className="pm-card border-dashed p-12 text-center space-y-3">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-[var(--pm-sage)] border border-[var(--pm-sage-border)] flex items-center justify-center text-[var(--pm-primary)]">
              <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                <path d="M9 11l3 3L22 4" />
                <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
              </svg>
            </div>
            <h3 className="font-heading text-base font-bold text-[var(--pm-text)]">
              No Requirement Analysis Generated Yet
            </h3>
            <p className="text-xs text-[var(--pm-text-muted)] max-w-md mx-auto leading-relaxed">
              Select your academic project above and click <strong className="text-[var(--pm-text)]">&quot;Analyze Requirements&quot;</strong> to scan your proposal documents and identify functional gaps.
            </p>
            {selectedProjectId && (
              <button
                type="button"
                onClick={handleAnalyze}
                className="pm-btn-primary mt-2 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                Analyze &quot;{currentProject?.title}&quot;
              </button>
            )}
          </div>
        )}

        {/* Analysis Results View */}
        {analysis && (
          <div className="space-y-6">
            {/* Top Score & Summary Banner */}
            <div className="pm-card p-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
              <div className="space-y-2 max-w-2xl">
                <span className="inline-block text-[10px] font-semibold uppercase tracking-wider text-[var(--pm-primary)] bg-[var(--pm-sage)] border border-[var(--pm-sage-border)] px-2.5 py-0.5 rounded-full">
                  Audit Completed
                </span>
                <h2 className="font-heading text-xl font-bold text-[var(--pm-text)]">
                  {analysis.project_title}
                </h2>
                <p className="text-xs sm:text-sm text-[var(--pm-text-muted)] leading-relaxed">
                  {analysis.summary}
                </p>
              </div>

              {/* Completeness Gauge */}
              <div className="flex items-center gap-4 shrink-0 bg-[var(--pm-sage)]/60 p-4 rounded-xl border border-[var(--pm-sage-border)]">
                <div className="text-center">
                  <div className="font-heading text-3xl font-bold text-[var(--pm-primary)]">
                    {analysis.completeness_score}%
                  </div>
                  <span className="text-[10px] font-semibold uppercase text-[var(--pm-text-muted)]">
                    SRS Completeness
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleCopyReport}
                  className="pm-btn-secondary px-3 py-1.5 text-xs font-semibold cursor-pointer"
                >
                  {copied ? '✓ Copied' : 'Copy Report'}
                </button>
              </div>
            </div>

            {/* Sub-Navigation Tabs */}
            <div className="flex border-b border-[var(--pm-border)] overflow-x-auto gap-2">
              {[
                { id: 'overview', label: 'Objectives & Functional', count: analysis.functional_requirements?.length },
                { id: 'technical', label: 'Technical & Quality', count: analysis.technical_requirements?.length },
                { id: 'gaps', label: 'Missing Gaps & Ambiguities', count: (analysis.missing_requirements?.length || 0) + (analysis.unclear_statements?.length || 0), alert: true },
                { id: 'recommendations', label: 'Recommendations', count: analysis.recommendations?.length },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`pb-3 px-3.5 text-xs font-semibold transition-colors border-b-2 whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
                    activeTab === tab.id
                      ? 'border-[var(--pm-primary)] text-[var(--pm-text)]'
                      : 'border-transparent text-[var(--pm-text-muted)] hover:text-[var(--pm-text)]'
                  }`}
                >
                  <span>{tab.label}</span>
                  {tab.count !== undefined && (
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                        tab.alert && tab.count > 0
                          ? 'bg-[#FDF6E9] text-[#7A541C] border border-[#EFE0BF]'
                          : 'bg-[var(--pm-sage)] text-[var(--pm-text)]'
                      }`}
                    >
                      {tab.count}
                    </span>
                  )}
                </button>
              ))}
            </div>

            {/* Tab 1: Objectives & Functional */}
            {activeTab === 'overview' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="pm-card p-5 space-y-3">
                  <h3 className="font-heading text-sm font-bold text-[var(--pm-text)] flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-[var(--pm-lavender)]" />
                    Project Objectives
                  </h3>
                  <ul className="space-y-2">
                    {(analysis.objectives || []).map((obj, i) => (
                      <li key={i} className="text-xs text-[var(--pm-text-muted)] flex items-start gap-2 leading-relaxed">
                        <span className="font-bold text-[var(--pm-primary)] text-[11px] mt-0.5">{i + 1}.</span>
                        <span>{obj}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="pm-card p-5 space-y-3">
                  <h3 className="font-heading text-sm font-bold text-[var(--pm-text)] flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-[var(--pm-primary)]" />
                    Functional Requirements
                  </h3>
                  <div className="space-y-2.5">
                    {(analysis.functional_requirements || []).map((req, i) => (
                      <div key={i} className="p-3 rounded-xl bg-[var(--pm-bg)] border border-[var(--pm-border)] text-xs space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[var(--pm-text)]">{req.title}</span>
                          <span
                            className={`text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase ${
                              req.priority === 'High'
                                ? 'bg-[#FDF2F2] text-[#8B3A3A] border border-[#EED5D5]'
                                : 'bg-[var(--pm-sage)] text-[var(--pm-primary)] border border-[var(--pm-sage-border)]'
                            }`}
                          >
                            {req.priority}
                          </span>
                        </div>
                        <p className="text-[var(--pm-text-muted)] leading-relaxed">{req.description}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Tab 2: Technical & Non-Functional */}
            {activeTab === 'technical' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="pm-card p-5 space-y-3">
                  <h3 className="font-heading text-sm font-bold text-[var(--pm-text)] flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-[var(--pm-primary)]" />
                    Technical Architecture Requirements
                  </h3>
                  <div className="space-y-2">
                    {(analysis.technical_requirements || []).map((t, i) => (
                      <div key={i} className="p-3 rounded-xl bg-[var(--pm-bg)] border border-[var(--pm-border)] text-xs flex items-start gap-2.5">
                        <span className="font-semibold text-[var(--pm-primary)] uppercase text-[10px] min-w-16 pt-0.5">{t.area}:</span>
                        <span className="text-[var(--pm-text-muted)] leading-relaxed">{t.detail}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="pm-card p-5 space-y-3">
                  <h3 className="font-heading text-sm font-bold text-[var(--pm-text)] flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-[var(--pm-lavender)]" />
                    Non-Functional &amp; Quality Attributes
                  </h3>
                  <div className="space-y-2">
                    {(analysis.non_functional_requirements || []).map((n, i) => (
                      <div key={i} className="p-3 rounded-xl bg-[var(--pm-bg)] border border-[var(--pm-border)] text-xs flex items-start gap-2.5">
                        <span className="font-semibold text-[var(--pm-lavender-ink)] uppercase text-[10px] min-w-20 pt-0.5">{n.category}:</span>
                        <span className="text-[var(--pm-text-muted)] leading-relaxed">{n.description}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Tab 3: Missing Gaps & Unclear Statements */}
            {activeTab === 'gaps' && (
              <div className="space-y-6">
                <div className="pm-card p-5 space-y-3">
                  <div className="flex items-center gap-2 text-[#7A541C]">
                    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                      <line x1="12" y1="9" x2="12" y2="13" />
                      <line x1="12" y1="17" x2="12.01" y2="17" />
                    </svg>
                    <h3 className="font-heading text-sm font-bold">Detected Missing Requirements / Edge Cases</h3>
                  </div>
                  <p className="text-xs text-[var(--pm-text-muted)]">
                    These requirements are frequently questioned during external viva examinations. Address them in your documentation.
                  </p>
                  <div className="space-y-2.5">
                    {(analysis.missing_requirements || []).map((m, i) => (
                      <div key={i} className="p-3.5 rounded-xl bg-[#FDF6E9] border border-[#EFE0BF] text-xs space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#303B35]">{m.issue}</span>
                          <span className="text-[10px] font-semibold uppercase text-[#7A541C] bg-[#F7E8C9] px-2 py-0.5 rounded-full">
                            {m.importance}
                          </span>
                        </div>
                        <p className="text-[#5C492B]"><strong>Impact:</strong> {m.impact}</p>
                      </div>
                    ))}
                  </div>
                </div>

                {analysis.unclear_statements && analysis.unclear_statements.length > 0 && (
                  <div className="pm-card p-5 space-y-3">
                    <h3 className="font-heading text-sm font-bold text-[var(--pm-text)]">
                      Ambiguous Statements Needing Clarification
                    </h3>
                    <div className="space-y-2.5">
                      {analysis.unclear_statements.map((u, i) => (
                        <div key={i} className="p-3.5 rounded-xl bg-[var(--pm-bg)] border border-[var(--pm-border)] text-xs space-y-1">
                          <p className="font-medium text-[var(--pm-text)] italic">&ldquo;{u.statement}&rdquo;</p>
                          <p className="text-[var(--pm-text-muted)]"><strong>Ambiguity:</strong> {u.ambiguity}</p>
                          <p className="text-[var(--pm-primary)] font-medium"><strong>Clarification:</strong> {u.clarification_needed}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Tab 4: Recommendations */}
            {activeTab === 'recommendations' && (
              <div className="pm-card p-6 space-y-4">
                <h3 className="font-heading text-sm font-bold text-[var(--pm-text)] flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-[var(--pm-lavender)]" />
                  Actionable Recommendations for Project Defense
                </h3>
                <div className="space-y-3">
                  {(analysis.recommendations || []).map((rec, i) => (
                    <div key={i} className="flex items-start gap-3 p-3.5 rounded-xl bg-[var(--pm-sage)]/45 border border-[var(--pm-sage-border)] text-xs">
                      <span className="w-5 h-5 rounded-full bg-[var(--pm-primary)] text-[#FAF9F6] font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">
                        {i + 1}
                      </span>
                      <p className="text-[var(--pm-text)] leading-relaxed">{rec}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Grounded Sources */}
            {analysis.sources && analysis.sources.length > 0 && (
              <div className="rounded-xl bg-[var(--pm-sage)]/45 border border-[var(--pm-sage-border)] p-4 text-xs">
                <span className="font-semibold text-[var(--pm-text)] block mb-2">
                  Document Excerpts Used for Audit:
                </span>
                <div className="flex flex-wrap gap-2">
                  {analysis.sources.map((s, i) => (
                    <span key={i} className="px-2.5 py-1 rounded-lg bg-[var(--pm-card)] border border-[var(--pm-border)] text-[11px] text-[var(--pm-text-muted)]">
                      {s.filename} {s.page_number ? `(Page ${s.page_number})` : ''}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </AppLayout>
  )
}
