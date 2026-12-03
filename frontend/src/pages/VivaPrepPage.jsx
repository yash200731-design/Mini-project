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
  const [expandedId, setExpandedId] = useState(1)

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

  const filteredQuestions =
    difficulty === 'all'
      ? questions
      : questions.filter(
          (q) => q.difficulty?.toLowerCase() === difficulty.toLowerCase()
        )

  return (
    <AppLayout activeProjectId={selectedProjectId} activeProjectTitle={currentProject?.title}>
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[var(--pm-border)] pb-5">
          <div>
            <div className="flex items-center gap-2">
              <span className="pm-burgundy-pill text-[10px] uppercase font-semibold tracking-wider px-2.5 py-0.5 rounded-full">
                Step 9C &bull; AI Module
              </span>
              <span className="text-xs text-[var(--pm-text-muted)]">External Examiner Defense Simulator</span>
            </div>
            <h1 className="font-heading text-2xl sm:text-3xl font-bold text-[var(--pm-text)] mt-1.5">
              Viva Voce Preparation
            </h1>
            <p className="text-xs sm:text-sm text-[var(--pm-text-muted)] mt-1 max-w-2xl">
              Simulate college capstone defense exams. Generate questions across Architecture, Database, Backend, and AI with structured model answers.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <select
              aria-label="Select project for viva preparation"
              value={selectedProjectId}
              onChange={(e) => {
                setSelectedProjectId(e.target.value)
                setQuestions([])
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
          </div>
        </div>

        {/* Filter and Generation Control Bar */}
        <div className="pm-card p-5 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div className="space-y-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--pm-text-muted)] block">
                Difficulty Tier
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
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                      difficulty === tier.id
                        ? 'bg-[var(--pm-primary)] text-[#FAF7F6]'
                        : 'border border-[var(--pm-border)] bg-[var(--pm-bg)] text-[var(--pm-text)] hover:bg-[var(--pm-hover)]'
                    }`}
                  >
                    {tier.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <input
                type="text"
                placeholder="Optional topic focus (e.g. RAG, Auth)"
                value={focusTopic}
                onChange={(e) => setFocusTopic(e.target.value)}
                className="pm-input text-xs px-3 py-2 sm:w-56"
              />
              <button
                type="button"
                onClick={() => handleGenerate()}
                disabled={!selectedProjectId || loading}
                className="pm-btn-primary px-4 py-2 text-xs font-semibold disabled:opacity-50 flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
              >
                {loading && <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-[#FAF7F6] border-t-transparent" />}
                {questions.length > 0 ? 'Regenerate Questions' : 'Generate Viva Q&A'}
              </button>
            </div>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-[var(--pm-danger-border)] bg-[var(--pm-danger-bg)] p-4 text-xs text-[var(--pm-danger-text)]">
            {error}
          </div>
        )}

        {questions.length === 0 && !loading && (
          <div className="pm-card border-dashed p-12 text-center space-y-3">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-[var(--pm-accent-soft)] border border-[var(--pm-accent-border)] flex items-center justify-center text-[var(--pm-accent-ink)]">
              <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
                <path d="M6 12v5c3 3 9 3 12 0v-5" />
              </svg>
            </div>
            <h3 className="font-heading text-base font-bold text-[var(--pm-text)]">
              Simulate Your Viva Voce Defense
            </h3>
            <p className="text-xs text-[var(--pm-text-muted)] max-w-md mx-auto leading-relaxed">
              Select your project and click <strong className="text-[var(--pm-text)]">&quot;Generate Viva Q&amp;A&quot;</strong>. The simulator analyzes your code architecture, database, and project documents to predict external examiner questions.
            </p>
            {selectedProjectId && (
              <button
                type="button"
                onClick={() => handleGenerate()}
                className="pm-btn-primary px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                Start Preparation for &ldquo;{currentProject?.title}&rdquo;
              </button>
            )}
          </div>
        )}

        {questions.length > 0 && (
          <div className="space-y-4">
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-semibold text-[var(--pm-text)]">
                {filteredQuestions.length} Questions Prepared for {currentProject?.title}
              </span>
              <button
                type="button"
                onClick={handleCopyAll}
                className="text-xs font-semibold text-[var(--pm-primary)] hover:underline underline-offset-4 cursor-pointer"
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
                    className="pm-card overflow-hidden transition-all"
                  >
                    <button
                      type="button"
                      onClick={() => setExpandedId(isOpen ? null : q.id)}
                      className="w-full text-left p-4 sm:p-5 flex items-start justify-between gap-4 cursor-pointer hover:bg-[var(--pm-hover)]/45 transition-colors"
                    >
                      <div className="space-y-2 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`text-[10px] font-semibold px-2.5 py-0.5 rounded-full uppercase tracking-wider border ${
                              q.difficulty === 'Beginner'
                                ? 'bg-[var(--pm-rose)] text-[var(--pm-text)] border-[var(--pm-rose-border)]'
                                : q.difficulty === 'Intermediate'
                                  ? 'bg-[var(--pm-bg)] text-[var(--pm-text)] border-[var(--pm-border)]'
                                  : 'pm-burgundy-pill'
                            }`}
                          >
                            {q.difficulty}
                          </span>
                          <span className="text-[10px] font-semibold text-[var(--pm-text-muted)] bg-[var(--pm-bg)] border border-[var(--pm-border)] px-2 py-0.5 rounded-md">
                            {q.category}
                          </span>
                          {q.source_reference && (
                            <span className="text-[10px] text-[var(--pm-text-muted)]">
                              Ref: {q.source_reference}
                            </span>
                          )}
                        </div>
                        <h3 className="font-heading text-sm font-bold text-[var(--pm-text)] leading-snug">
                          {q.id}. {q.question}
                        </h3>
                      </div>

                      <div className="shrink-0 text-[var(--pm-text-muted)] p-1">
                        <svg
                          className={`w-5 h-5 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                        >
                          <polyline points="6 9 12 15 18 9" />
                        </svg>
                      </div>
                    </button>

                    {isOpen && (
                      <div className="px-5 pb-5 pt-3 border-t border-[var(--pm-border)] bg-[var(--pm-bg)] space-y-3.5">
                        <div className="space-y-1.5">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--pm-accent)]">
                            Model Answer to Speak in Viva
                          </span>
                          <p className="text-xs sm:text-sm text-[var(--pm-text)] leading-relaxed whitespace-pre-line">
                            {q.answer}
                          </p>
                        </div>

                        {q.key_points && q.key_points.length > 0 && (
                          <div className="space-y-1.5 pt-2.5 border-t border-[var(--pm-border)]">
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--pm-text-muted)]">
                              Key Buzzwords &amp; Points to Emphasize
                            </span>
                            <div className="flex flex-wrap gap-1.5">
                              {q.key_points.map((kp, idx) => (
                                <span
                                  key={idx}
                                  className="pm-burgundy-pill text-[11px] font-medium px-2.5 py-1 rounded-lg"
                                >
                                  ✓ {kp}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}

                        <div className="flex justify-end pt-1">
                          <button
                            type="button"
                            onClick={() => handleCopyQuestion(q)}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--pm-text-muted)] hover:text-[var(--pm-text)] cursor-pointer transition-colors"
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
