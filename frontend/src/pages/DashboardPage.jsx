import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import AppLayout from '../components/AppLayout'
import { useAuth } from '../context/useAuth'
import { apiClient } from '../lib/api'
import { supabase } from '../lib/supabase'

function formatDescriptionWithTechStack(description, techStack) {
  const cleanDesc = description ? description.trim() : ''
  const cleanTech = techStack ? techStack.trim() : ''
  if (!cleanTech) return cleanDesc || null
  const tag = `[Tech Stack: ${cleanTech}]`
  return cleanDesc ? `${cleanDesc}\n\n${tag}` : tag
}

function parseDescriptionAndTechStack(rawDescription) {
  if (!rawDescription) return { description: '', tech_stack: null }
  const regex = /\[Tech Stack:\s*(.*?)\]$/s
  const match = rawDescription.match(regex)
  if (match) {
    const techStack = match[1].trim()
    const description = rawDescription.replace(regex, '').trim()
    return { description, tech_stack: techStack || null }
  }
  return { description: rawDescription.trim(), tech_stack: null }
}

export default function DashboardPage() {
  const { user, session } = useAuth()
  const token = session?.access_token

  const [projects, setProjects] = useState([])
  const [loadingProjects, setLoadingProjects] = useState(Boolean(token))
  const [projectError, setProjectError] = useState('')

  // Dashboard Stats & Activities
  const [stats, setStats] = useState({
    total_projects: 0,
    total_documents: 0,
    total_messages: 0,
    recent_activities: [],
  })
  const [loadingStats, setLoadingStats] = useState(true)

  // Create Project Modal state
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [newDesc, setNewDesc] = useState('')
  const [newTechStack, setNewTechStack] = useState('')
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState('')

  // Edit Project Modal state
  const [editingProject, setEditingProject] = useState(null)
  const [editTitle, setEditTitle] = useState('')
  const [editDesc, setEditDesc] = useState('')
  const [editTechStack, setEditTechStack] = useState('')
  const [updating, setUpdating] = useState(false)
  const [editError, setEditError] = useState('')

  // Delete confirmation state
  const [projectToDelete, setProjectToDelete] = useState(null)
  const [deleting, setDeleting] = useState(false)

  const loadProjects = useCallback(async (showLoading = false) => {
    if (!token && !user) return
    if (showLoading) setLoadingProjects(true)
    setProjectError('')
    try {
      const res = await apiClient.get('/api/projects', {
        headers: { Authorization: `Bearer ${token}` },
      })
      setProjects(res.data || [])
    } catch (err) {
      if ((!err.response || err.response?.status === 503) && supabase && user?.id) {
        try {
          const { data: dbProjects, error: projErr } = await supabase
            .from('projects')
            .select('id, user_id, title, description, created_at, updated_at')
            .eq('user_id', user.id)
            .order('created_at', { ascending: false })

          if (projErr) throw projErr

          const { data: docData } = await supabase
            .from('documents')
            .select('project_id')
            .eq('user_id', user.id)

          const docCounts = {}
          for (const d of docData || []) {
            docCounts[d.project_id] = (docCounts[d.project_id] || 0) + 1
          }

          const parsed = (dbProjects || []).map((p) => {
            const { description, tech_stack } = parseDescriptionAndTechStack(p.description)
            return {
              id: p.id,
              user_id: p.user_id,
              title: p.title,
              description,
              tech_stack,
              created_at: p.created_at,
              updated_at: p.updated_at,
              document_count: docCounts[p.id] || 0,
            }
          })
          setProjects(parsed)
          return
        } catch (dbErr) {
          setProjectError(dbErr.message || 'Failed to load projects.')
          return
        }
      }
      setProjectError(
        err.response?.data?.detail || 'Failed to load projects from backend.'
      )
    } finally {
      setLoadingProjects(false)
    }
  }, [token, user])

  const loadStats = useCallback(async () => {
    if (!token && !user) return
    setLoadingStats(true)
    try {
      const res = await apiClient.get('/api/dashboard/stats', {
        headers: { Authorization: `Bearer ${token}` },
      })
      setStats(res.data)
    } catch {
      // Fallback calculation directly from Supabase
      if (supabase && user?.id) {
        try {
          const { count: projCount } = await supabase
            .from('projects')
            .select('*', { count: 'exact', head: true })
            .eq('user_id', user.id)

          const { count: docCount } = await supabase
            .from('documents')
            .select('*', { count: 'exact', head: true })
            .eq('user_id', user.id)

          const { count: msgCount } = await supabase
            .from('messages')
            .select('*', { count: 'exact', head: true })

          setStats({
            total_projects: projCount || 0,
            total_documents: docCount || 0,
            total_messages: msgCount || 0,
            recent_activities: [],
          })
        } catch {
          // ignore
        }
      }
    } finally {
      setLoadingStats(false)
    }
  }, [token, user])

  useEffect(() => {
    Promise.resolve().then(() => {
      loadProjects(false)
      loadStats()
    })
  }, [loadProjects, loadStats])

  async function handleCreateProject(e) {
    e.preventDefault()
    if (!newTitle.trim()) {
      setCreateError('Please enter a project title.')
      return
    }

    setCreating(true)
    setCreateError('')
    try {
      const res = await apiClient.post(
        '/api/projects',
        {
          title: newTitle.trim(),
          description: newDesc.trim() || null,
          tech_stack: newTechStack.trim() || null,
        },
        { headers: { Authorization: `Bearer ${token}` } }
      )
      setProjects((prev) => [res.data, ...prev])
      setNewTitle('')
      setNewDesc('')
      setNewTechStack('')
      setShowCreateModal(false)
      loadStats()
    } catch (err) {
      if ((!err.response || err.response?.status === 503) && supabase && user?.id) {
        try {
          const formattedDesc = formatDescriptionWithTechStack(newDesc, newTechStack)
          const { data: inserted, error: insertErr } = await supabase
            .from('projects')
            .insert([
              {
                user_id: user.id,
                title: newTitle.trim(),
                description: formattedDesc,
              },
            ])
            .select()

          if (insertErr) throw insertErr
          const created = inserted[0]
          const { description, tech_stack } = parseDescriptionAndTechStack(created.description)
          setProjects((prev) => [
            {
              id: created.id,
              user_id: created.user_id,
              title: created.title,
              description,
              tech_stack,
              created_at: created.created_at,
              updated_at: created.updated_at,
              document_count: 0,
            },
            ...prev,
          ])
          setNewTitle('')
          setNewDesc('')
          setNewTechStack('')
          setShowCreateModal(false)
          loadStats()
          return
        } catch (dbErr) {
          setCreateError(dbErr.message || 'Failed to create project.')
          return
        }
      }
      setCreateError(err.response?.data?.detail || 'Failed to create project.')
    } finally {
      setCreating(false)
    }
  }

  function openEditModal(project) {
    setEditingProject(project)
    setEditTitle(project.title)
    setEditDesc(project.description || '')
    setEditTechStack(project.tech_stack || '')
    setEditError('')
  }

  async function handleUpdateProject(e) {
    e.preventDefault()
    if (!editTitle.trim()) {
      setEditError('Project title cannot be empty.')
      return
    }

    setUpdating(true)
    setEditError('')
    try {
      const res = await apiClient.put(
        `/api/projects/${editingProject.id}`,
        {
          title: editTitle.trim(),
          description: editDesc.trim() || null,
          tech_stack: editTechStack.trim() || null,
        },
        { headers: { Authorization: `Bearer ${token}` } }
      )
      setProjects((prev) =>
        prev.map((p) => (p.id === editingProject.id ? res.data : p))
      )
      setEditingProject(null)
    } catch (err) {
      if ((!err.response || err.response?.status === 503) && supabase && user?.id) {
        try {
          const formattedDesc = formatDescriptionWithTechStack(editDesc, editTechStack)
          const { data: updated, error: updateErr } = await supabase
            .from('projects')
            .update({
              title: editTitle.trim(),
              description: formattedDesc,
              updated_at: new Date().toISOString(),
            })
            .eq('id', editingProject.id)
            .eq('user_id', user.id)
            .select()

          if (updateErr) throw updateErr
          const saved = updated[0]
          const { description, tech_stack } = parseDescriptionAndTechStack(saved.description)
          setProjects((prev) =>
            prev.map((p) =>
              p.id === editingProject.id
                ? {
                    ...p,
                    title: saved.title,
                    description,
                    tech_stack,
                    updated_at: saved.updated_at,
                  }
                : p
            )
          )
          setEditingProject(null)
          return
        } catch (dbErr) {
          setEditError(dbErr.message || 'Failed to update project.')
          return
        }
      }
      setEditError(err.response?.data?.detail || 'Failed to update project.')
    } finally {
      setUpdating(false)
    }
  }

  async function handleDeleteProject() {
    if (!projectToDelete) return
    setDeleting(true)
    try {
      await apiClient.delete(`/api/projects/${projectToDelete.id}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      setProjects((prev) => prev.filter((p) => p.id !== projectToDelete.id))
      setProjectToDelete(null)
      loadStats()
    } catch (err) {
      if ((!err.response || err.response?.status === 503) && supabase && user?.id) {
        try {
          const { error: delErr } = await supabase
            .from('projects')
            .delete()
            .eq('id', projectToDelete.id)
            .eq('user_id', user.id)

          if (delErr) throw delErr
          setProjects((prev) => prev.filter((p) => p.id !== projectToDelete.id))
          setProjectToDelete(null)
          loadStats()
          return
        } catch (dbErr) {
          alert(`Failed to delete: ${dbErr.message}`)
          return
        }
      }
      alert(err.response?.data?.detail || 'Failed to delete project.')
    } finally {
      setDeleting(false)
    }
  }

  const studentName =
    user?.user_metadata?.full_name ||
    user?.user_metadata?.name ||
    user?.email?.split('@')[0] ||
    'Student'

  // Calculated viva readiness score (0 - 100%)
  const vivaReadiness = Math.min(
    100,
    Math.round(
      (stats.total_projects > 0 ? 30 : 0) +
        Math.min(stats.total_documents * 15, 40) +
        Math.min(stats.total_messages * 5, 30)
    )
  )

  return (
    <AppLayout>
      <div className="space-y-8">
        {/* Welcome Hero Banner */}
        <div className="rounded-2xl bg-gradient-to-r from-indigo-700 via-indigo-600 to-violet-700 p-6 sm:p-8 text-white shadow-lg shadow-indigo-700/15 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div className="space-y-2 max-w-xl">
            <span className="inline-block text-[10px] font-bold uppercase tracking-widest bg-white/15 px-2.5 py-0.5 rounded-full backdrop-blur-xs">
              Academic Dashboard
            </span>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight leading-tight">
              Welcome back, {studentName}!
            </h1>
            <p className="text-sm text-indigo-100 leading-relaxed">
              Your AI-powered academic mentor is ready. Analyze project SRS proposals, digest research papers, and prepare for your university viva voce defense.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setShowCreateModal(true)
              setCreateError('')
            }}
            className="shrink-0 inline-flex items-center gap-2 rounded-xl bg-white text-indigo-700 hover:bg-indigo-50 px-5 py-3 text-sm font-bold shadow-md transition cursor-pointer"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path d="M12 5v14M5 12h14" />
            </svg>
            New Project
          </button>
        </div>

        {/* Quick Statistics Overview Grid */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-xs space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Total Projects</span>
              <div className="w-8 h-8 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
                </svg>
              </div>
            </div>
            <div className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white">
              {loadingStats ? '...' : stats.total_projects}
            </div>
            <p className="text-[11px] text-slate-400">Academic workspaces</p>
          </div>

          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-xs space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Indexed Docs</span>
              <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                  <polyline points="14 2 14 8 20 8" />
                </svg>
              </div>
            </div>
            <div className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white">
              {loadingStats ? '...' : stats.total_documents}
            </div>
            <p className="text-[11px] text-slate-400">PDF, DOCX &amp; TXT</p>
          </div>

          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-xs space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">AI Queries</span>
              <div className="w-8 h-8 rounded-lg bg-purple-50 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400 flex items-center justify-center">
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                </svg>
              </div>
            </div>
            <div className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white">
              {loadingStats ? '...' : stats.total_messages}
            </div>
            <p className="text-[11px] text-slate-400">RAG mentor interactions</p>
          </div>

          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-xs space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Viva Readiness</span>
              <div className="w-8 h-8 rounded-lg bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
                  <path d="M6 12v5c3 3 9 3 12 0v-5" />
                </svg>
              </div>
            </div>
            <div className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white">
              {vivaReadiness}%
            </div>
            <div className="w-full bg-slate-100 dark:bg-slate-800 h-1.5 rounded-full overflow-hidden">
              <div
                className="bg-gradient-to-r from-amber-500 to-indigo-600 h-full rounded-full transition-all duration-500"
                style={{ width: `${vivaReadiness}%` }}
              />
            </div>
          </div>
        </section>

        {/* Quick Action Feature Shortcuts */}
        <section className="space-y-3">
          <h2 className="text-xs uppercase font-bold tracking-widest text-slate-500 dark:text-slate-400">
            Quick Launch AI Modules
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
            <Link
              to="/chat"
              className="group rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 hover:border-indigo-400 dark:hover:border-indigo-600 transition shadow-xs flex flex-col justify-between"
            >
              <div className="space-y-2">
                <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                  <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                    <path d="M12 7v2" />
                    <path d="M12 11h.01" />
                  </svg>
                </div>
                <h3 className="font-bold text-slate-900 dark:text-white text-base group-hover:text-indigo-600 transition">
                  AI Mentor Chat
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Ask questions grounded in your project documents with citations.
                </p>
              </div>
              <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                Start Chat →
              </span>
            </Link>

            <Link
              to="/analyzer"
              className="group rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 hover:border-emerald-400 dark:hover:border-emerald-600 transition shadow-xs flex flex-col justify-between"
            >
              <div className="space-y-2">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                  <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M9 11l3 3L22 4" />
                    <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
                  </svg>
                </div>
                <h3 className="font-bold text-slate-900 dark:text-white text-base group-hover:text-emerald-600 transition">
                  Requirement Analyzer
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Extract functional &amp; technical requirements and detect missing gaps.
                </p>
              </div>
              <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                Audit Requirements →
              </span>
            </Link>

            <Link
              to="/summarizer"
              className="group rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 hover:border-amber-400 dark:hover:border-amber-600 transition shadow-xs flex flex-col justify-between"
            >
              <div className="space-y-2">
                <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                  <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                    <polyline points="14 2 14 8 20 8" />
                  </svg>
                </div>
                <h3 className="font-bold text-slate-900 dark:text-white text-base group-hover:text-amber-600 transition">
                  Paper Summarizer
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Generate structured summaries for research papers with key findings.
                </p>
              </div>
              <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-amber-600 dark:text-amber-400">
                Summarize Paper →
              </span>
            </Link>

            <Link
              to="/viva"
              className="group rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 hover:border-purple-400 dark:hover:border-purple-600 transition shadow-xs flex flex-col justify-between"
            >
              <div className="space-y-2">
                <div className="w-10 h-10 rounded-xl bg-purple-50 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400 flex items-center justify-center">
                  <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
                    <path d="M6 12v5c3 3 9 3 12 0v-5" />
                  </svg>
                </div>
                <h3 className="font-bold text-slate-900 dark:text-white text-base group-hover:text-purple-600 transition">
                  Viva Preparation
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Practice beginner to advanced viva questions with model answers.
                </p>
              </div>
              <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-purple-600 dark:text-purple-400">
                Practice Viva →
              </span>
            </Link>

            <Link
              to="/github-analyzer"
              className="group rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 hover:border-sky-400 dark:hover:border-sky-600 transition shadow-xs flex flex-col justify-between"
            >
              <div className="space-y-2">
                <div className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center">
                  <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <polyline points="16 18 22 12 16 6" />
                    <polyline points="8 6 2 12 8 18" />
                  </svg>
                </div>
                <h3 className="font-bold text-slate-900 dark:text-white text-base group-hover:text-sky-600 transition">
                  GitHub Analyzer
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Inspect any GitHub repo and get the exact function of every file.
                </p>
              </div>
              <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-sky-600 dark:text-sky-400">
                Analyze Repo →
              </span>
            </Link>
          </div>
        </section>

        {/* Recent Projects Section */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Recent Projects ({projects.length})
            </h2>
            <Link
              to="/projects"
              className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
            >
              View All Projects →
            </Link>
          </div>

          {projectError && (
            <div className="rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50 dark:bg-rose-950/40 p-4 text-sm text-rose-800 dark:text-rose-300 flex items-center justify-between">
              <span>{projectError}</span>
              <button
                type="button"
                onClick={() => loadProjects(true)}
                className="text-xs font-semibold underline cursor-pointer"
              >
                Retry
              </button>
            </div>
          )}

          {loadingProjects ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-3 animate-pulse"
                >
                  <div className="h-5 bg-slate-200 dark:bg-slate-800 rounded-md w-3/4" />
                  <div className="h-4 bg-slate-100 dark:bg-slate-800 rounded-md w-full" />
                  <div className="h-4 bg-slate-100 dark:bg-slate-800 rounded-md w-1/2" />
                </div>
              ))}
            </div>
          ) : projects.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-800 p-10 text-center space-y-3">
              <div className="h-12 w-12 mx-auto rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
                </svg>
              </div>
              <h3 className="text-base font-semibold text-slate-800 dark:text-slate-200">
                No academic projects yet
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                Create your first project to upload research papers and begin mentoring.
              </p>
              <button
                type="button"
                onClick={() => {
                  setShowCreateModal(true)
                  setCreateError('')
                }}
                className="mt-2 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 cursor-pointer"
              >
                + Create Project
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {projects.slice(0, 3).map((project) => (
                <div
                  key={project.id}
                  className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-xs hover:shadow-md transition flex flex-col justify-between"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-bold text-slate-900 dark:text-white line-clamp-1 text-base">
                        {project.title}
                      </h3>
                      <span className="shrink-0 text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                        {project.document_count} {project.document_count === 1 ? 'doc' : 'docs'}
                      </span>
                    </div>

                    {project.tech_stack && (
                      <span className="inline-block text-[11px] font-medium text-indigo-700 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-100 dark:border-indigo-900 px-2 py-0.5 rounded-md truncate max-w-full">
                        {project.tech_stack}
                      </span>
                    )}

                    <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                      {project.description || 'No description provided.'}
                    </p>
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-400">
                    <span>{new Date(project.created_at).toLocaleDateString()}</span>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditModal(project)}
                        className="p-1 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                        title="Edit project"
                      >
                        <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                          <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                        </svg>
                      </button>

                      <button
                        type="button"
                        onClick={() => setProjectToDelete(project)}
                        className="p-1 rounded-md text-slate-400 hover:text-rose-600 cursor-pointer"
                        title="Delete project"
                      >
                        <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <polyline points="3 6 5 6 21 6" />
                          <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
                        </svg>
                      </button>

                      <Link
                        to={`/projects/${project.id}`}
                        className="ml-1 inline-flex items-center gap-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-100 dark:border-indigo-900 px-2.5 py-1 text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 transition"
                      >
                        Open
                        <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                          <polyline points="9 18 15 12 9 6" />
                        </svg>
                      </Link>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Recent Activity Timeline */}
        {stats.recent_activities?.length > 0 && (
          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xs space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Recent Activity Timeline
            </h3>
            <div className="space-y-3">
              {stats.recent_activities.map((act, idx) => (
                <div key={idx} className="flex items-start gap-3 text-xs">
                  <div className="w-2 h-2 rounded-full bg-indigo-500 mt-1.5 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-slate-800 dark:text-slate-200 font-medium">
                      {act.title}
                    </p>
                    <p className="text-slate-400 text-[11px]">
                      {act.description} • {new Date(act.timestamp).toLocaleDateString()}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Create Project Modal */}
        {showCreateModal && (
          <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200 dark:border-slate-800 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">Create Academic Project</h3>
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                >
                  ✕
                </button>
              </div>

              {createError && (
                <div className="rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 p-3 text-xs text-rose-700 dark:text-rose-300">
                  {createError}
                </div>
              )}

              <form onSubmit={handleCreateProject} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Project Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="e.g. Distributed Cloud File Storage"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Technology Stack (Optional)
                  </label>
                  <input
                    type="text"
                    value={newTechStack}
                    onChange={(e) => setNewTechStack(e.target.value)}
                    placeholder="e.g. Python, React, Supabase, pgvector"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Description (Optional)
                  </label>
                  <textarea
                    rows={3}
                    value={newDesc}
                    onChange={(e) => setNewDesc(e.target.value)}
                    placeholder="Brief description of the problem statement and scope..."
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowCreateModal(false)}
                    className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={creating}
                    className="px-5 py-2 rounded-xl text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-500 disabled:opacity-50"
                  >
                    {creating ? 'Creating...' : 'Create Project'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Edit Project Modal */}
        {editingProject && (
          <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200 dark:border-slate-800 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">Edit Academic Project</h3>
                <button
                  type="button"
                  onClick={() => setEditingProject(null)}
                  className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                >
                  ✕
                </button>
              </div>

              {editError && (
                <div className="rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 p-3 text-xs text-rose-700 dark:text-rose-300">
                  {editError}
                </div>
              )}

              <form onSubmit={handleUpdateProject} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Project Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Technology Stack
                  </label>
                  <input
                    type="text"
                    value={editTechStack}
                    onChange={(e) => setEditTechStack(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Description
                  </label>
                  <textarea
                    rows={3}
                    value={editDesc}
                    onChange={(e) => setEditDesc(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setEditingProject(null)}
                    className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={updating}
                    className="px-5 py-2 rounded-xl text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-500 disabled:opacity-50"
                  >
                    {updating ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Delete Confirmation Modal */}
        {projectToDelete && (
          <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-sm w-full p-6 shadow-xl border border-slate-200 dark:border-slate-800 space-y-4">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">Delete Project</h3>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Are you sure you want to delete &ldquo;{projectToDelete.title}&rdquo;? All uploaded documents and AI chats will be deleted.
              </p>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setProjectToDelete(null)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={handleDeleteProject}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-rose-600 text-white hover:bg-rose-500 disabled:opacity-50"
                >
                  {deleting ? 'Deleting...' : 'Delete'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppLayout>
  )
}
