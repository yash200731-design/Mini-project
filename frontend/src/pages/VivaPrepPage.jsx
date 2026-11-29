import { useCallback, useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import AppLayout from '../components/AppLayout'
import { useAuth } from '../context/useAuth'
import { apiClient } from '../lib/api'
import { supabase } from '../lib/supabase'

export default function VivaPrepPage() {
  const { projectId: urlProjectId } = useParams()
  const { session, user } = useAuth()
  const token = session?.access_token

  const [projects, setProjects] = useState([])
  const [selectedProjectId, setSelectedProjectId] = useState(urlProjectId || '')
  const [difficulty, setDifficulty] = useState('all')
  const [focusTopic, setFocusTopic] = useState('')
  const [questions, setQuestions] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [copiedId, setCopiedId] = useState(null)
  const [copiedAll, setCopiedAll] = useState(false)
  const [expandedId, setExpandedId] = useState(1) // first question open by default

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

  useEffect(() => {
    Promise.resolve().then(() => {
      loadProjects()
    })
  }, [loadProjects])

  async function handleGenerate(diffOverride = null) {
    if (!selectedProjectId) {
      setError('Please select a project first.')
      return
    }

    const activeDiff = diffOverride || difficulty
    setLoading(true)
    setError('')
    try {
      const res = await apiClient.post(
        `/api/projects/${selectedProjectId}/ai/viva-questions`,
        {
          difficulty: activeDiff,
          focus_topic: focusTopic.trim() || null,
        },
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      )
      const qList = res.data?.questions || []
      setQuestions(qList)
      if (qList.length > 0) {
        setExpandedId(qList[0].id)
      }
    } catch (err) {
      setError(
        err.response?.data?.detail ||
          'Failed to generate viva questions. Check backend connectivity and Gemini API key.'
      )
    } finally {
      setLoading(false)
    }
  }

  function handleCopyQuestion(q) {
    const text = `Q: ${q.question}\n\nModel Answer:\n${q.answer}\n\nKey Points:\n${(q.key_points || []).map((k) => `- ${k}`).join('\n')}`
    navigator.clipboard.writeText(text)
    setCopiedId(q.id)
    setTimeout(() => setCopiedId(null), 2000)
  }

  function handleCopyAll() {
    if (questions.length === 0) return
    const text = questions
      .map(
        (q, i) =>
          `Question ${i + 1} [${q.difficulty} | ${q.category}]:\n${q.question}\n\nModel Answer:\n${q.answer}\n\nKey Points:\n${(q.key_points || []).map((k) => `- ${k}`).join('\n')}\n\n-------------------`
      )
      .join('\n\n')

    navigator.clipboard.writeText(text)
    setCopiedAll(true)
    setTimeout(() => setCopiedAll(false), 2000)
  }

  const currentProject = projects.find((p) => p.id === selectedProjectId)

  // Filter questions by difficulty if selected after generation
  const filteredQuestions =
    difficulty === 'all'
      ? questions
      : questions.filter(
          (q) => q.difficulty?.toLowerCase() === difficulty.toLowerCase()
        )

  return (
    <AppLayout activeProjectId={selectedProjectId} activeProjectTitle={currentProject?.title}>
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-violet-50 dark:bg-violet-900/40 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-800">
                Step 9C: AI Module
              </span>
              <span className="text-xs text-slate-400">External Examiner Defense Simulator</span>
            </div>
            <h1 className="text-2xl font-black text-slate-900 dark:text-white mt-1">
              Viva Voce Preparation
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Simulate college capstone defense exams. Generate questions across Architecture, Database, Backend, and AI with in-depth model answers.
            </p>
          </div>

          {/* Project Dropdown */}
          <div className="flex items-center gap-2">
            <select
              value={selectedProjectId}
              onChange={(e) => {
                setSelectedProjectId(e.target.value)
                setQuestions([])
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
          </div>
        </div>

        {/* Filter and Generation Control Bar */}
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            {/* Difficulty Tier Selector */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400 block">
                Difficulty Tier:
              </span>
              <div className="flex flex-wrap gap-2">
                {[
                  { id: 'all', label: 'All Levels (Mixed)' },
                  { id: 'beginner', label: 'Beginner' },
                  { id: 'intermediate', label: 'Intermediate' },
                  { id: 'advanced', label: 'Advanced' },
                ].map((tier) => (
                  <button
                    key={tier.id}
                    type="button"
                    onClick={() => {
                      setDifficulty(tier.id)
                      if (questions.length > 0) {
                        handleGenerate(tier.id)
                      }
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                      difficulty === tier.id
                        ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/30'
                        : 'border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {tier.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Focus Topic and Button */}
            <div className="flex items-center gap-2 self-end">
              <input
                type="text"
                placeholder="Optional topic focus (e.g. RAG, HNSW, Auth)"
                value={focusTopic}
                onChange={(e) => setFocusTopic(e.target.value)}
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 text-xs px-3 py-2 w-56 focus:border-indigo-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => handleGenerate()}
                disabled={!selectedProjectId || loading}
                className="rounded-xl bg-indigo-600 hover:bg-indigo-500 px-4 py-2 text-xs font-semibold text-white shadow-sm disabled:opacity-50 flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                {loading && <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />}
                {questions.length > 0 ? 'Regenerate Questions' : 'Generate Viva Q&A'}
              </button>
            </div>
          </div>
        </div>

        {error && (
          <div className="rounded-2xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 p-4 text-xs text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}

        {/* Empty State */}
        {questions.length === 0 && !loading && (
          <div className="rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-12 text-center space-y-3">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-violet-50 dark:bg-violet-950 flex items-center justify-center text-violet-600 dark:text-violet-400">
              <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
                <path d="M6 12v5c3 3 9 3 12 0v-5" />
              </svg>
            </div>
            <h3 className="text-base font-bold text-slate-800 dark:text-slate-200">
              Simulate Your Viva Voce Defense
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Select your project and click <strong>&quot;Generate Viva Q&amp;A&quot;</strong>. The simulator analyzes your code architecture, database, and project documents to predict external examiner questions.
            </p>
            {selectedProjectId && (
              <button
                type="button"
                onClick={() => handleGenerate()}
                className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 cursor-pointer"
              >
                Start Preparation for &ldquo;{currentProject?.title}&rdquo;
              </button>
            )}
          </div>
        )}

        {/* Questions List */}
        {questions.length > 0 && (
          <div className="space-y-4">
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                {filteredQuestions.length} Questions Prepared for {currentProject?.title}
              </span>
              <button
                type="button"
                onClick={handleCopyAll}
                className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
              >
                {copiedAll ? '✓ Copied All Q&A' : 'Copy All Questions & Answers'}
              </button>
            </div>

            <div className="space-y-3">
              {filteredQuestions.map((q) => {
                const isOpen = expandedId === q.id
                return (
                  <div
                    key={q.id}
                    className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden transition"
                  >
                    {/* Question Bar */}
                    <button
                      type="button"
                      onClick={() => setExpandedId(isOpen ? null : q.id)}
                      className="w-full text-left p-4 sm:p-5 flex items-start justify-between gap-4 cursor-pointer hover:bg-slate-50/50 dark:hover:bg-slate-800/40"
                    >
                      <div className="space-y-1.5 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider ${
                              q.difficulty === 'Beginner'
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                                : q.difficulty === 'Intermediate'
                                ? 'bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300 border border-blue-200 dark:border-blue-800'
                                : 'bg-purple-50 text-purple-700 dark:bg-purple-950 dark:text-purple-300 border border-purple-200 dark:border-purple-800'
                            }`}
                          >
                            {q.difficulty}
                          </span>
                          <span className="text-[10px] font-semibold text-slate-500 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-md">
                            {q.category}
                          </span>
                          {q.source_reference && (
                            <span className="text-[10px] text-slate-400">
                              Ref: {q.source_reference}
                            </span>
                          )}
                        </div>
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white leading-snug">
                          {q.id}. {q.question}
                        </h3>
                      </div>

                      <div className="shrink-0 text-slate-400 p-1">
                        <svg
                          className={`w-5 h-5 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                        >
                          <polyline points="6 9 12 15 18 9" />
                        </svg>
                      </div>
                    </button>

                    {/* Expandable Model Answer */}
                    {isOpen && (
                      <div className="px-5 pb-5 pt-2 border-t border-slate-100 dark:border-slate-800/60 bg-slate-50/40 dark:bg-slate-800/20 space-y-3.5">
                        <div className="space-y-1">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                            Model Answer to Speak in Viva:
                          </span>
                          <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                            {q.answer}
                          </p>
                        </div>

                        {/* Key Points To Mention */}
                        {q.key_points && q.key_points.length > 0 && (
                          <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                            <span className="text-[10px] font-bold uppercase text-slate-400">
                              Key Buzzwords &amp; Points to Emphasize:
                            </span>
                            <div className="flex flex-wrap gap-1.5">
                              {q.key_points.map((kp, idx) => (
                                <span
                                  key={idx}
                                  className="text-[11px] font-medium bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 px-2.5 py-1 rounded-lg border border-indigo-100 dark:border-indigo-900/50"
                                >
                                  ✓ {kp}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}

                        <div className="flex justify-end pt-2">
                          <button
                            type="button"
                            onClick={() => handleCopyQuestion(q)}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                          >
                            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                              <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                            </svg>
                            {copiedId === q.id ? 'Copied' : 'Copy Question & Answer'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>
    </AppLayout>
  )
}
