import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import AppLayout from '../components/AppLayout'
import ProjectChatbot from '../components/ProjectChatbot'
import { useAuth } from '../context/useAuth'
import { apiClient } from '../lib/api'
import { supabase } from '../lib/supabase'

export default function AIChatbotPage() {
  const { projectId: routeProjectId } = useParams()
  const { user, session } = useAuth()
  const navigate = useNavigate()
  const token = session?.access_token

  const [projects, setProjects] = useState([])
  const [loadingProjects, setLoadingProjects] = useState(true)
  const [selectedProjectId, setSelectedProjectId] = useState(routeProjectId || '')

  const loadProjects = useCallback(async () => {
    if (!token && !user) return
    setLoadingProjects(true)
    try {
      const res = await apiClient.get('/api/projects', {
        headers: { Authorization: `Bearer ${token}` },
      })
      const list = res.data || []
      setProjects(list)
      if (!routeProjectId && list.length > 0) {
        setSelectedProjectId(list[0].id)
      }
    } catch {
      if (supabase && user?.id) {
        try {
          const { data } = await supabase
            .from('projects')
            .select('id, title, description, created_at')
            .eq('user_id', user.id)
            .order('created_at', { ascending: false })
          const list = data || []
          setProjects(list)
          if (!routeProjectId && list.length > 0) {
            setSelectedProjectId(list[0].id)
          }
        } catch (dbErr) {
          console.error('Failed to load projects from supabase:', dbErr)
        }
      }
    } finally {
      setLoadingProjects(false)
    }
  }, [routeProjectId, token, user])

  useEffect(() => {
    Promise.resolve().then(() => {
      loadProjects()
    })
  }, [loadProjects])

  useEffect(() => {
    if (routeProjectId) {
      Promise.resolve().then(() => {
        setSelectedProjectId(routeProjectId)
      })
    }
  }, [routeProjectId])

  const currentProject = projects.find((p) => p.id === selectedProjectId)

  const handleProjectChange = (e) => {
    const newId = e.target.value
    setSelectedProjectId(newId)
    if (newId) {
      navigate(`/projects/${newId}/chat`)
    }
  }

  return (
    <AppLayout
      activeProjectId={selectedProjectId || null}
      activeProjectTitle={currentProject?.title || null}
    >
      <div className="space-y-4">
        {/* Header with Project Selector */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-100 dark:border-indigo-900 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
              <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                <path d="M12 7v2" />
                <path d="M12 11h.01" />
              </svg>
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900 dark:text-white leading-tight">
                AI Project Mentor
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Context-aware academic guidance grounded in your uploaded documents.
              </p>
            </div>
          </div>

          {/* Project Switcher Dropdown */}
          {projects.length > 0 && (
            <div className="flex items-center gap-2">
              <label htmlFor="mentor-project-select" className="text-xs font-semibold text-slate-600 dark:text-slate-300 shrink-0">
                Active Project:
              </label>
              <select
                id="mentor-project-select"
                value={selectedProjectId}
                onChange={handleProjectChange}
                className="text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 py-1.5 px-3 text-slate-900 dark:text-white font-medium focus:outline-none focus:border-indigo-500"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Loading / Empty / Main Chatbot */}
        {loadingProjects ? (
          <div className="flex flex-col items-center justify-center py-24 text-slate-400">
            <svg className="animate-spin w-8 h-8 text-indigo-600 mb-3" viewBox="0 0 24 24" fill="none">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
            </svg>
            <p className="text-sm">Connecting to academic mentor...</p>
          </div>
        ) : projects.length === 0 ? (
          <div className="rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-800 p-12 text-center bg-white dark:bg-slate-900">
            <div className="w-12 h-12 mx-auto rounded-xl bg-indigo-50 dark:bg-indigo-950/60 flex items-center justify-center text-indigo-600 dark:text-indigo-400 mb-3">
              <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
              </svg>
            </div>
            <h3 className="text-base font-bold text-slate-800 dark:text-slate-200">
              No Projects Found
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
              Please create a project and upload your proposal or source materials first to chat with the context-aware mentor.
            </p>
            <Link
              to="/projects"
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-500"
            >
              Go to Projects
            </Link>
          </div>
        ) : selectedProjectId ? (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm">
            <ProjectChatbot
              projectId={selectedProjectId}
              projectTitle={currentProject?.title}
              token={token}
              user={user}
            />
          </div>
        ) : null}
      </div>
    </AppLayout>
  )
}
