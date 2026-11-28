import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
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
  const { user, session, logout } = useAuth()

  const [projects, setProjects] = useState([])
  const [loadingProjects, setLoadingProjects] = useState(Boolean(session?.access_token))
  const [projectError, setProjectError] = useState('')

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

  const token = session?.access_token

  const authHeaders = {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  }

  const loadProjects = useCallback(async (showLoading = false) => {
    if (!token && !user) return
    if (showLoading) setLoadingProjects(true)
    setProjectError('')
    try {
      // 1. Try FastAPI backend first
      const res = await apiClient.get('/api/projects', {
        headers: { Authorization: `Bearer ${token}` },
      })
      setProjects(res.data || [])
    } catch (err) {
      // 2. If backend is offline, unreachable, or 503, fallback directly to Supabase cloud
      if ((!err.response || err.response?.status === 503) && supabase && user?.id) {
        try {
          const { data: dbProjects, error: projErr } = await supabase
            .from('projects')
            .select('id, user_id, title, description, created_at, updated_at')
            .eq('user_id', user.id)
            .order('created_at', { ascending: false })

          if (projErr) throw projErr

          // Fetch document counts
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

  useEffect(() => {
    if (!token && !user) {
      return
    }

    Promise.resolve().then(() => {
      loadProjects(false)
    })
  }, [loadProjects, token, user])

  async function handleCreateProject(e) {
    e.preventDefault()
    if (!newTitle.trim()) {
      setCreateError('Please enter a project title.')
      return
    }

    setCreating(true)
    setCreateError('')
    try {
      // 1. Try FastAPI backend
      const res = await apiClient.post(
        '/api/projects',
        {
          title: newTitle.trim(),
          description: newDesc.trim() || null,
          tech_stack: newTechStack.trim() || null,
        },
        authHeaders
      )
      setProjects((prev) => [res.data, ...prev])
      setNewTitle('')
      setNewDesc('')
      setNewTechStack('')
      setShowCreateModal(false)
    } catch (err) {
      // 2. If backend is offline, unreachable, or 503, fallback directly to Supabase cloud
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
          if (!inserted || inserted.length === 0) throw new Error('No record returned from database.')

          const created = inserted[0]
          const { description, tech_stack } = parseDescriptionAndTechStack(created.description)
          const newProject = {
            id: created.id,
            user_id: created.user_id,
            title: created.title,
            description,
            tech_stack,
            created_at: created.created_at,
            updated_at: created.updated_at,
            document_count: 0,
          }
          setProjects((prev) => [newProject, ...prev])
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
        authHeaders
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
          if (updated && updated.length > 0) {
            const upRec = updated[0]
            const { description, tech_stack } = parseDescriptionAndTechStack(upRec.description)
            setProjects((prev) =>
              prev.map((p) =>
                p.id === editingProject.id
                  ? {
                      ...p,
                      title: upRec.title,
                      description,
                      tech_stack,
                      updated_at: upRec.updated_at,
                    }
                  : p
              )
            )
            setEditingProject(null)
            return
          }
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
      await apiClient.delete(`/api/projects/${projectToDelete.id}`, authHeaders)
      setProjects((prev) => prev.filter((p) => p.id !== projectToDelete.id))
      setProjectToDelete(null)
    } catch (err) {
      if ((!err.response || err.response?.status === 503) && supabase && user?.id) {
        try {
          const { data: docs } = await supabase
            .from('documents')
            .select('storage_path')
            .eq('project_id', projectToDelete.id)
            .eq('user_id', user.id)

          const paths = (docs || []).map((d) => d.storage_path).filter(Boolean)
          if (paths.length > 0) {
            await supabase.storage.from('project-documents').remove(paths)
          }

          await supabase
            .from('documents')
            .delete()
            .eq('project_id', projectToDelete.id)
            .eq('user_id', user.id)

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
          alert(dbErr.message || 'Failed to delete project.')
          return
        }
      }
      alert(err.response?.data?.detail || 'Failed to delete project.')
    } finally {
      setDeleting(false)
    }
  }

  const displayName =
    user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'Student'

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Navigation */}
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center font-bold">
              PM
            </div>
            <span className="font-bold text-slate-900 tracking-tight">
              ProjectMentor AI
            </span>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden sm:inline text-sm text-slate-600">
              {user?.email}
            </span>
            <button
              type="button"
              onClick={logout}
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              Logout
            </button>
          </div>
        </div>
      </header>

      {/* Main Workspace */}
      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Banner with Greeting & CTA */}
        <section className="rounded-2xl bg-white border border-slate-200 p-6 sm:p-8 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <span className="inline-block text-xs font-semibold uppercase tracking-wider text-indigo-700 bg-indigo-50 border border-indigo-100 px-3 py-1 rounded-full">
              Student Project Workspace
            </span>
            <h1 className="mt-2 text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
              Welcome, {displayName}
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Manage your academic projects, upload documentation, and prepare for project mentoring.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setShowCreateModal(true)
              setCreateError('')
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500 cursor-pointer shrink-0"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            Create Project
          </button>
        </section>

        {/* Projects Section */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-900">
              My Academic Projects ({projects.length})
            </h2>
            <button
              type="button"
              onClick={loadProjects}
              className="text-xs text-indigo-600 hover:text-indigo-800 font-medium cursor-pointer"
            >
              Refresh
            </button>
          </div>

          {projectError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 flex items-center justify-between">
              <span>{projectError}</span>
              <button
                type="button"
                onClick={loadProjects}
                className="text-xs font-semibold underline cursor-pointer"
              >
                Retry
              </button>
            </div>
          )}

          {loadingProjects ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="rounded-2xl bg-white border border-slate-200 p-6 space-y-3 animate-pulse"
                >
                  <div className="h-5 bg-slate-200 rounded-md w-3/4" />
                  <div className="h-4 bg-slate-100 rounded-md w-full" />
                  <div className="h-4 bg-slate-100 rounded-md w-1/2" />
                </div>
              ))}
            </div>
          ) : projects.length === 0 ? (
            /* Empty State */
            <div className="rounded-2xl bg-white border border-dashed border-slate-300 p-12 text-center space-y-3">
              <div className="h-12 w-12 mx-auto rounded-full bg-indigo-50 text-indigo-600 flex items-center justify-center">
                <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
                </svg>
              </div>
              <h3 className="text-base font-semibold text-slate-800">
                No academic projects yet
              </h3>
              <p className="text-sm text-slate-500 max-w-sm mx-auto">
                Create your first project to upload research papers, project reports, and documentation.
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
            /* Projects Grid */
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {projects.map((project) => (
                <div
                  key={project.id}
                  className="rounded-2xl bg-white border border-slate-200 p-5 shadow-xs hover:shadow-md transition flex flex-col justify-between"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-bold text-slate-900 line-clamp-1 text-base">
                        {project.title}
                      </h3>
                      <span className="shrink-0 text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                        {project.document_count} {project.document_count === 1 ? 'doc' : 'docs'}
                      </span>
                    </div>

                    {project.tech_stack && (
                      <span className="inline-block text-[11px] font-medium text-indigo-700 bg-indigo-50 border border-indigo-100 px-2 py-0.5 rounded-md truncate max-w-full">
                        {project.tech_stack}
                      </span>
                    )}

                    <p className="text-xs text-slate-500 line-clamp-2 leading-relaxed">
                      {project.description || 'No description provided.'}
                    </p>
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-400">
                    <span>
                      {new Date(project.created_at).toLocaleDateString()}
                    </span>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditModal(project)}
                        className="p-1 rounded-md text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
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
                        className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                        title="Delete project"
                      >
                        <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <polyline points="3 6 5 6 21 6" />
                          <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
                        </svg>
                      </button>

                      <Link
                        to={`/projects/${project.id}`}
                        className="ml-1 inline-flex items-center gap-1 rounded-lg bg-indigo-50 border border-indigo-100 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 transition"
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
      </main>

      {/* Create Project Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">Create Academic Project</h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                ✕
              </button>
            </div>

            {createError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
                {createError}
              </div>
            )}

            <form onSubmit={handleCreateProject} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Project Title *
                </label>
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. AI-Powered Project Mentor"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Technology Stack (Optional)
                </label>
                <input
                  type="text"
                  value={newTechStack}
                  onChange={(e) => setNewTechStack(e.target.value)}
                  placeholder="e.g. React, FastAPI, Supabase, Python"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Description (Optional)
                </label>
                <textarea
                  rows={3}
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Brief summary of project objectives and scope..."
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  disabled={creating}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 cursor-pointer"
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
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">Edit Project</h3>
              <button
                type="button"
                onClick={() => setEditingProject(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                ✕
              </button>
            </div>

            {editError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
                {editError}
              </div>
            )}

            <form onSubmit={handleUpdateProject} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Title *
                </label>
                <input
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Tech Stack (Optional)
                </label>
                <input
                  type="text"
                  value={editTechStack}
                  onChange={(e) => setEditTechStack(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Description
                </label>
                <textarea
                  rows={3}
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingProject(null)}
                  disabled={updating}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={updating}
                  className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 cursor-pointer"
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
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-xl border border-slate-200 space-y-4">
            <h3 className="text-lg font-bold text-slate-900">Delete Project?</h3>
            <p className="text-sm text-slate-600">
              Are you sure you want to delete <strong>{projectToDelete.title}</strong>? All uploaded documents will be deleted from storage and database.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setProjectToDelete(null)}
                disabled={deleting}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteProject}
                disabled={deleting}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-500 cursor-pointer"
              >
                {deleting ? 'Deleting...' : 'Yes, Delete Project'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
