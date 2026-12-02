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

export default function ProjectsPage() {
  const { user, session } = useAuth()
  const token = session?.access_token

  const [projects, setProjects] = useState([])
  const [loading, setLoading] = useState(Boolean(token))
  const [error, setError] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [viewMode, setViewMode] = useState('grid') // 'grid' | 'list'

  const [showCreateModal, setShowCreateModal] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [newDesc, setNewDesc] = useState('')
  const [newTechStack, setNewTechStack] = useState('')
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState('')

  const [editingProject, setEditingProject] = useState(null)
  const [editTitle, setEditTitle] = useState('')
  const [editDesc, setEditDesc] = useState('')
  const [editTechStack, setEditTechStack] = useState('')
  const [updating, setUpdating] = useState(false)
  const [editError, setEditError] = useState('')

  const [projectToDelete, setProjectToDelete] = useState(null)
  const [deleting, setDeleting] = useState(false)

  const loadProjects = useCallback(async (showLoading = false) => {
    if (!token && !user) return
    if (showLoading) setLoading(true)
    setError('')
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
          setError(dbErr.message || 'Failed to load projects.')
          return
        }
      }
      setError(err.response?.data?.detail || 'Failed to load projects from server.')
    } finally {
      setLoading(false)
    }
  }, [token, user])

  useEffect(() => {
    Promise.resolve().then(() => {
      loadProjects(true)
    })
  }, [loadProjects])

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

  const filteredProjects = projects.filter((p) => {
    if (!searchQuery.trim()) return true
    const q = searchQuery.toLowerCase()
    return (
      p.title.toLowerCase().includes(q) ||
      (p.tech_stack && p.tech_stack.toLowerCase().includes(q)) ||
      (p.description && p.description.toLowerCase().includes(q))
    )
  })

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* Header Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-2">
          <div>
            <h1 className="font-heading text-2xl sm:text-3xl font-bold tracking-tight text-[var(--pm-text)]">
              My Academic Projects
            </h1>
            <p className="text-sm text-[var(--pm-text-muted)] mt-1">
              Manage your semester, mini, and capstone projects with grounded AI mentor assistance.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setShowCreateModal(true)
              setCreateError('')
            }}
            className="pm-btn-primary inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold cursor-pointer self-start sm:self-auto"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
              <path d="M12 5v14M5 12h14" />
            </svg>
            Create New Project
          </button>
        </div>

        {/* Filter and View Bar */}
        <div className="pm-card flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 p-3">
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
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search projects by title, stack, or keyword..."
              className="pm-input w-full pl-9 pr-4 py-2 text-sm"
            />
          </div>

          <div className="flex items-center gap-2.5 justify-end">
            <span className="text-xs font-medium text-[var(--pm-text-muted)]">
              {filteredProjects.length} {filteredProjects.length === 1 ? 'project' : 'projects'}
            </span>
            <div className="h-4 w-px bg-[var(--pm-border)]" />
            <div className="inline-flex rounded-xl border border-[var(--pm-rose-border)] p-0.5 bg-[var(--pm-rose)]/70">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={`p-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  viewMode === 'grid'
                    ? 'bg-[var(--pm-card)] text-[var(--pm-primary)] shadow-2xs'
                    : 'text-[var(--pm-text-muted)] hover:text-[var(--pm-text)]'
                }`}
                title="Grid view"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <rect x="3" y="3" width="7" height="7" />
                  <rect x="14" y="3" width="7" height="7" />
                  <rect x="14" y="14" width="7" height="7" />
                  <rect x="3" y="14" width="7" height="7" />
                </svg>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`p-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  viewMode === 'list'
                    ? 'bg-[var(--pm-card)] text-[var(--pm-primary)] shadow-2xs'
                    : 'text-[var(--pm-text-muted)] hover:text-[var(--pm-text)]'
                }`}
                title="List view"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <line x1="8" y1="6" x2="21" y2="6" />
                  <line x1="8" y1="12" x2="21" y2="12" />
                  <line x1="8" y1="18" x2="21" y2="18" />
                  <line x1="3" y1="6" x2="3.01" y2="6" />
                  <line x1="3" y1="12" x2="3.01" y2="12" />
                  <line x1="3" y1="18" x2="3.01" y2="18" />
                </svg>
              </button>
            </div>
          </div>
        </div>

        {/* Error Alert */}
        {error && (
          <div className="rounded-xl bg-[var(--pm-danger-bg)] border border-[var(--pm-danger-border)] p-4 text-sm text-[var(--pm-danger-text)] flex items-center justify-between">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => loadProjects(true)}
              className="underline font-semibold ml-2 cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {/* Loading Spinner */}
        {loading ? (
          <div className="flex flex-col items-center justify-center py-20 text-[var(--pm-text-muted)]">
            <div className="h-8 w-8 animate-spin rounded-full border-3 border-[var(--pm-accent)] border-t-transparent mb-3" />
            <p className="text-sm">Loading your academic projects...</p>
          </div>
        ) : filteredProjects.length === 0 ? (
          <div className="pm-card border-dashed p-12 text-center">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-[var(--pm-rose)] border border-[var(--pm-rose-border)] flex items-center justify-center text-[var(--pm-accent-ink)] mb-4">
              <svg className="w-7 h-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
                <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
              </svg>
            </div>
            <h3 className="font-heading text-base font-bold text-[var(--pm-text)]">
              {searchQuery ? 'No matching projects found' : 'No projects created yet'}
            </h3>
            <p className="text-sm text-[var(--pm-text-muted)] mt-1 max-w-sm mx-auto">
              {searchQuery
                ? 'Try a different search keyword or clear the search field.'
                : 'Get started by creating your first academic project to unlock context-aware mentoring and SRS analysis.'}
            </p>
            {!searchQuery && (
              <button
                type="button"
                onClick={() => setShowCreateModal(true)}
                className="pm-btn-primary mt-5 inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold cursor-pointer"
              >
                Create First Project
              </button>
            )}
          </div>
        ) : viewMode === 'grid' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredProjects.map((project) => (
              <div
                key={project.id}
                className="group pm-card p-5 hover:border-[var(--pm-rose-border)] transition-all duration-200 flex flex-col justify-between"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <span className="pm-burgundy-pill text-[10px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full">
                      Project
                    </span>
                    <div className="flex items-center gap-1 opacity-80 group-hover:opacity-100 transition-opacity">
                      <button
                        type="button"
                        onClick={() => openEditModal(project)}
                        className="p-1.5 rounded-lg text-[var(--pm-text-muted)] hover:text-[var(--pm-text)] hover:bg-[var(--pm-hover)] transition-colors cursor-pointer"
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
                        className="p-1.5 rounded-lg text-[var(--pm-text-muted)] hover:text-[var(--pm-danger-text)] hover:bg-[var(--pm-danger-bg)] transition-colors cursor-pointer"
                        title="Delete project"
                      >
                        <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <polyline points="3 6 5 6 21 6" />
                          <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                        </svg>
                      </button>
                    </div>
                  </div>

                  <h3 className="font-heading text-lg font-bold text-[var(--pm-text)] line-clamp-1 group-hover:text-[var(--pm-primary)] transition-colors">
                    <Link to={`/projects/${project.id}`}>{project.title}</Link>
                  </h3>

                  <p className="text-xs text-[var(--pm-text-muted)] line-clamp-2 leading-relaxed">
                    {project.description || 'No description provided.'}
                  </p>

                  {project.tech_stack && (
                    <div className="pt-0.5">
                      <span className="inline-block text-[11px] font-medium text-[var(--pm-text)] bg-[var(--pm-bg)] px-2.5 py-0.5 rounded-lg border border-[var(--pm-border)] line-clamp-1">
                        {project.tech_stack}
                      </span>
                    </div>
                  )}
                </div>

                <div className="pt-4 border-t border-[var(--pm-border)] mt-5 flex flex-col gap-3">
                  <div className="flex items-center justify-between text-xs text-[var(--pm-text-muted)]">
                    <span className="flex items-center gap-1.5">
                      <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                        <polyline points="14 2 14 8 20 8" />
                      </svg>
                      {project.document_count ?? 0} docs
                    </span>
                    <span>{new Date(project.created_at).toLocaleDateString()}</span>
                  </div>

                  {/* AI Quick Shortcuts */}
                  <div className="grid grid-cols-3 gap-1.5 text-[11px] font-semibold text-center">
                    <Link
                      to={`/projects/${project.id}`}
                      className="pm-burgundy-pill py-1.5 px-1 rounded-xl hover:opacity-90 transition-opacity"
                      title="Open RAG AI Chatbot"
                    >
                      AI Chat
                    </Link>
                    <Link
                      to={`/projects/${project.id}/analyzer`}
                      className="py-1.5 px-1 rounded-xl bg-[var(--pm-rose)]/75 hover:bg-[var(--pm-rose)] text-[var(--pm-text)] border border-[var(--pm-rose-border)] transition-colors"
                      title="Analyze SRS Requirements"
                    >
                      SRS Audit
                    </Link>
                    <Link
                      to={`/projects/${project.id}/viva`}
                      className="py-1.5 px-1 rounded-xl bg-[var(--pm-bg)] hover:bg-[var(--pm-hover)] text-[var(--pm-text)] border border-[var(--pm-border)] transition-colors"
                      title="Practice Viva Questions"
                    >
                      Viva Prep
                    </Link>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="pm-card overflow-hidden divide-y divide-[var(--pm-border)]">
            {filteredProjects.map((project) => (
              <div
                key={project.id}
                className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[var(--pm-hover)]/45 transition-colors"
              >
                <div className="space-y-1.5 flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <Link
                      to={`/projects/${project.id}`}
                      className="font-heading text-base font-bold text-[var(--pm-text)] hover:text-[var(--pm-primary)] truncate transition-colors"
                    >
                      {project.title}
                    </Link>
                    {project.tech_stack && (
                      <span className="text-[10px] font-medium text-[var(--pm-text)] bg-[var(--pm-rose)]/70 px-2 py-0.5 rounded-md border border-[var(--pm-rose-border)] truncate max-w-[160px]">
                        {project.tech_stack}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[var(--pm-text-muted)] line-clamp-1">
                    {project.description || 'No description provided.'}
                  </p>
                </div>

                <div className="flex items-center gap-2.5 shrink-0 self-end sm:self-auto">
                  <span className="text-xs text-[var(--pm-text-muted)]">
                    {project.document_count ?? 0} docs
                  </span>
                  <Link
                    to={`/projects/${project.id}`}
                    className="pm-btn-primary px-3 py-1.5 text-xs font-semibold"
                  >
                    Open Project
                  </Link>
                  <button
                    type="button"
                    onClick={() => openEditModal(project)}
                    className="p-1.5 text-[var(--pm-text-muted)] hover:text-[var(--pm-text)] hover:bg-[var(--pm-hover)] rounded-lg transition-colors cursor-pointer"
                    title="Edit"
                  >
                    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                      <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    onClick={() => setProjectToDelete(project)}
                    className="p-1.5 text-[var(--pm-text-muted)] hover:text-[var(--pm-danger-text)] hover:bg-[var(--pm-danger-bg)] rounded-lg transition-colors cursor-pointer"
                    title="Delete"
                  >
                    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <polyline points="3 6 5 6 21 6" />
                      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                    </svg>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Create Modal */}
        {showCreateModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--pm-scrim)] p-4">
            <div className="pm-card w-full max-w-lg p-6 shadow-xl space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-heading text-lg font-bold text-[var(--pm-text)]">Create New Project</h3>
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="p-1 rounded-lg text-[var(--pm-text-muted)] hover:text-[var(--pm-text)] cursor-pointer"
                >
                  ✕
                </button>
              </div>

              {createError && (
                <div className="rounded-xl bg-[var(--pm-danger-bg)] border border-[var(--pm-danger-border)] p-3 text-xs text-[var(--pm-danger-text)]">
                  {createError}
                </div>
              )}

              <form onSubmit={handleCreateProject} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-[var(--pm-text)] mb-1.5">
                    Project Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="e.g. AI-Powered Healthcare Diagnostic Portal"
                    className="pm-input w-full px-3.5 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[var(--pm-text)] mb-1.5">
                    Technology Stack (Optional)
                  </label>
                  <input
                    type="text"
                    value={newTechStack}
                    onChange={(e) => setNewTechStack(e.target.value)}
                    placeholder="e.g. Python, FastAPI, React, PostgreSQL, Gemini"
                    className="pm-input w-full px-3.5 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[var(--pm-text)] mb-1.5">
                    Project Description (Optional)
                  </label>
                  <textarea
                    rows={4}
                    value={newDesc}
                    onChange={(e) => setNewDesc(e.target.value)}
                    placeholder="Provide background, core modules, and academic project goals..."
                    className="pm-input w-full px-3.5 py-2 text-sm"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowCreateModal(false)}
                    className="pm-btn-secondary px-4 py-2 text-xs font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={creating}
                    className="pm-btn-primary px-5 py-2 text-xs font-semibold disabled:opacity-50 cursor-pointer"
                  >
                    {creating ? 'Creating...' : 'Create Project'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Edit Modal */}
        {editingProject && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--pm-scrim)] p-4">
            <div className="pm-card w-full max-w-lg p-6 shadow-xl space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-heading text-lg font-bold text-[var(--pm-text)]">Edit Project</h3>
                <button
                  type="button"
                  onClick={() => setEditingProject(null)}
                  className="p-1 rounded-lg text-[var(--pm-text-muted)] hover:text-[var(--pm-text)] cursor-pointer"
                >
                  ✕
                </button>
              </div>

              {editError && (
                <div className="rounded-xl bg-[var(--pm-danger-bg)] border border-[var(--pm-danger-border)] p-3 text-xs text-[var(--pm-danger-text)]">
                  {editError}
                </div>
              )}

              <form onSubmit={handleUpdateProject} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-[var(--pm-text)] mb-1.5">
                    Project Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="pm-input w-full px-3.5 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[var(--pm-text)] mb-1.5">
                    Technology Stack
                  </label>
                  <input
                    type="text"
                    value={editTechStack}
                    onChange={(e) => setEditTechStack(e.target.value)}
                    className="pm-input w-full px-3.5 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[var(--pm-text)] mb-1.5">
                    Project Description
                  </label>
                  <textarea
                    rows={4}
                    value={editDesc}
                    onChange={(e) => setEditDesc(e.target.value)}
                    className="pm-input w-full px-3.5 py-2 text-sm"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setEditingProject(null)}
                    className="pm-btn-secondary px-4 py-2 text-xs font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={updating}
                    className="pm-btn-primary px-5 py-2 text-xs font-semibold disabled:opacity-50 cursor-pointer"
                  >
                    {updating ? 'Saving Changes...' : 'Save Changes'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Delete Confirmation Modal */}
        {projectToDelete && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--pm-scrim)] p-4">
            <div className="pm-card w-full max-w-md p-6 shadow-xl space-y-4">
              <h3 className="font-heading text-lg font-bold text-[var(--pm-text)]">Delete Project</h3>
              <p className="text-sm text-[var(--pm-text-muted)] leading-relaxed">
                Are you sure you want to permanently delete{' '}
                <span className="font-semibold text-[var(--pm-text)]">
                  &ldquo;{projectToDelete.title}&rdquo;
                </span>
                ? All associated documents, embeddings, and chat history will be removed.
              </p>
              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setProjectToDelete(null)}
                  className="pm-btn-secondary px-4 py-2 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={handleDeleteProject}
                  className="rounded-xl px-4 py-2 text-xs font-semibold bg-[var(--pm-danger-btn)] text-[#FAF7F6] hover:bg-[var(--pm-danger-btn-hover)] disabled:opacity-50 cursor-pointer transition-colors"
                >
                  {deleting ? 'Deleting...' : 'Delete Project'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppLayout>
  )
}
