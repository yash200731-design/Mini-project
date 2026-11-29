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

  // Load user's projects for project selector dropdown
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

  // Run Requirement Analysis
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
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                Step 9A: AI Module
              </span>
              <span className="text-xs text-slate-400">Software Requirements Specification Audit</span>
            </div>
            <h1 className="text-2xl font-black text-slate-900 dark:text-white mt-1">
              Requirement Analyzer
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Analyze project objectives, functional &amp; technical specs, detect critical missing requirements, and receive recommendations for college evaluation.
            </p>
          </div>

          {/* Action Bar / Project Select */}
          <div className="flex items-center gap-3">
            <select
              value={selectedProjectId}
              onChange={(e) => {
                setSelectedProjectId(e.target.value)
                setAnalysis(null)
              }}
              disabled={loading || loadingProjects}
              className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 text-xs px-3 py-2 focus:border-indigo-500 focus:outline-none"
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
              className="rounded-xl bg-indigo-600 hover:bg-indigo-500 px-4 py-2 text-xs font-semibold text-white shadow-sm disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
            >
              {loading && <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />}
              {loading ? 'Auditing Requirements...' : 'Analyze Requirements'}
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-2xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 p-4 text-xs text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}

        {/* Empty State */}
        {!analysis && !loading && (
          <div className="rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-12 text-center space-y-3">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-indigo-50 dark:bg-indigo-950 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
              <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M9 11l3 3L22 4" />
                <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
              </svg>
            </div>
            <h3 className="text-base font-bold text-slate-800 dark:text-slate-200">
              No Requirement Analysis Generated Yet
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Select your academic project from the dropdown above and click <strong>&quot;Analyze Requirements&quot;</strong> to scan your proposal documents and identify functional gaps.
            </p>
            {selectedProjectId && (
              <button
                type="button"
                onClick={handleAnalyze}
                className="mt-2 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 cursor-pointer"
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
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-6">
              <div className="space-y-2 max-w-2xl">
                <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 px-2.5 py-0.5 rounded-full">
                  Audit Completed
                </span>
                <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                  {analysis.project_title}
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {analysis.summary}
                </p>
              </div>

              {/* Completeness Gauge */}
              <div className="flex items-center gap-4 shrink-0 bg-slate-50 dark:bg-slate-800/50 p-4 rounded-xl border border-slate-100 dark:border-slate-800">
                <div className="text-center">
                  <div className="text-3xl font-black text-indigo-600 dark:text-indigo-400">
                    {analysis.completeness_score}%
                  </div>
                  <span className="text-[10px] font-bold uppercase text-slate-400">
                    SRS Completeness
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleCopyReport}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {copied ? '✓ Copied' : 'Copy Report'}
                </button>
              </div>
            </div>

            {/* Sub-Navigation Tabs */}
            <div className="flex border-b border-slate-200 dark:border-slate-800 overflow-x-auto gap-2">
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
                  className={`pb-3 px-3 text-xs font-semibold transition border-b-2 whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
                    activeTab === tab.id
                      ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                      : 'border-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  <span>{tab.label}</span>
                  {tab.count !== undefined && (
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
                        tab.alert && tab.count > 0
                          ? 'bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-400'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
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
                {/* Objectives */}
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-indigo-600" />
                    Project Objectives
                  </h3>
                  <ul className="space-y-2">
                    {(analysis.objectives || []).map((obj, i) => (
                      <li key={i} className="text-xs text-slate-600 dark:text-slate-300 flex items-start gap-2">
                        <span className="font-bold text-indigo-600 text-[11px] mt-0.5">{i + 1}.</span>
                        <span>{obj}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Functional Requirements */}
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-emerald-600" />
                    Functional Requirements
                  </h3>
                  <div className="space-y-2.5">
                    {(analysis.functional_requirements || []).map((req, i) => (
                      <div key={i} className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800 text-xs">
                        <div className="flex items-center justify-between mb-1">
                          <span className="font-semibold text-slate-900 dark:text-white">{req.title}</span>
                          <span
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md uppercase ${
                              req.priority === 'High'
                                ? 'bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                                : 'bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300'
                            }`}
                          >
                            {req.priority}
                          </span>
                        </div>
                        <p className="text-slate-500 dark:text-slate-400">{req.description}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Tab 2: Technical & Non-Functional */}
            {activeTab === 'technical' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Technical Requirements */}
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-blue-600" />
                    Technical Architecture Requirements
                  </h3>
                  <div className="space-y-2">
                    {(analysis.technical_requirements || []).map((t, i) => (
                      <div key={i} className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 text-xs flex items-start gap-2">
                        <span className="font-bold text-indigo-600 uppercase text-[10px] min-w-16">{t.area}:</span>
                        <span className="text-slate-600 dark:text-slate-300">{t.detail}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Non-Functional Requirements */}
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-violet-600" />
                    Non-Functional &amp; Quality Attributes
                  </h3>
                  <div className="space-y-2">
                    {(analysis.non_functional_requirements || []).map((n, i) => (
                      <div key={i} className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 text-xs flex items-start gap-2">
                        <span className="font-bold text-violet-600 uppercase text-[10px] min-w-20">{n.category}:</span>
                        <span className="text-slate-600 dark:text-slate-300">{n.description}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Tab 3: Missing Gaps & Unclear Statements */}
            {activeTab === 'gaps' && (
              <div className="space-y-6">
                {/* Missing Requirements */}
                <div className="bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-900/60 rounded-2xl p-5 space-y-3">
                  <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400">
                    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                      <line x1="12" y1="9" x2="12" y2="13" />
                      <line x1="12" y1="17" x2="12.01" y2="17" />
                    </svg>
                    <h3 className="text-sm font-bold">Detected Missing Requirements / Edge Cases</h3>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    These requirements are frequently questioned during external viva examinations. Address them in your documentation.
                  </p>
                  <div className="space-y-2">
                    {(analysis.missing_requirements || []).map((m, i) => (
                      <div key={i} className="p-3 rounded-xl bg-amber-50/60 dark:bg-amber-950/20 border border-amber-100 dark:border-amber-900/40 text-xs space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-900 dark:text-white">{m.issue}</span>
                          <span className="text-[10px] font-bold uppercase text-amber-700 dark:text-amber-400 bg-amber-100 dark:bg-amber-900/60 px-1.5 py-0.5 rounded">
                            {m.importance}
                          </span>
                        </div>
                        <p className="text-slate-600 dark:text-slate-300"><strong>Impact:</strong> {m.impact}</p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Unclear Statements */}
                {analysis.unclear_statements && analysis.unclear_statements.length > 0 && (
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Ambiguous Statements Needing Clarification
                    </h3>
                    <div className="space-y-2">
                      {analysis.unclear_statements.map((u, i) => (
                        <div key={i} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800 text-xs space-y-1">
                          <p className="font-medium text-slate-800 dark:text-slate-200 italic">&ldquo;{u.statement}&rdquo;</p>
                          <p className="text-slate-500"><strong>Ambiguity:</strong> {u.ambiguity}</p>
                          <p className="text-indigo-600 dark:text-indigo-400 font-medium"><strong>Clarification:</strong> {u.clarification_needed}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Tab 4: Recommendations */}
            {activeTab === 'recommendations' && (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-indigo-600" />
                  Actionable Recommendations for Project Defense
                </h3>
                <div className="space-y-3">
                  {(analysis.recommendations || []).map((rec, i) => (
                    <div key={i} className="flex items-start gap-3 p-3 rounded-xl bg-indigo-50/50 dark:bg-indigo-950/30 border border-indigo-100 dark:border-indigo-900/40 text-xs">
                      <span className="w-5 h-5 rounded-full bg-indigo-600 text-white font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">
                        {i + 1}
                      </span>
                      <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{rec}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Grounded Sources */}
            {analysis.sources && analysis.sources.length > 0 && (
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 p-4 text-xs">
                <span className="font-bold text-slate-700 dark:text-slate-300 block mb-2">
                  Document Excerpts Used for Audit:
                </span>
                <div className="flex flex-wrap gap-2">
                  {analysis.sources.map((s, i) => (
                    <span key={i} className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-400">
                      📄 {s.filename} {s.page_number ? `(Page ${s.page_number})` : ''}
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
