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
        <div className="pm-card flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 sm:p-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[var(--pm-lavender-soft)] border border-[var(--pm-lavender-border)] flex items-center justify-center text-[var(--pm-lavender-ink)] shrink-0">
              <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                <path d="M12 7v2" />
                <path d="M12 11h.01" />
              </svg>
            </div>
            <div>
              <h1 className="font-heading text-lg font-bold text-[var(--pm-text)] leading-tight">
                AI Project Mentor
              </h1>
              <p className="text-xs text-[var(--pm-text-muted)]">
                Context-aware academic guidance grounded in your uploaded documents.
              </p>
            </div>
          </div>

          {projects.length > 0 && (
            <div className="flex items-center gap-2">
              <label htmlFor="mentor-project-select" className="text-xs font-semibold text-[var(--pm-text-muted)] shrink-0">
                Active Project:
              </label>
              <select
                id="mentor-project-select"
                value={selectedProjectId}
                onChange={handleProjectChange}
                className="pm-input text-xs py-2 px-3 font-medium"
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
          <div className="flex flex-col items-center justify-center py-24 text-[var(--pm-text-muted)]">
            <div className="h-8 w-8 animate-spin rounded-full border-3 border-[var(--pm-primary)] border-t-transparent mb-3" />
            <p className="text-sm">Connecting to academic mentor...</p>
          </div>
        ) : projects.length === 0 ? (
          <div className="pm-card border-dashed p-12 text-center">
            <div className="w-12 h-12 mx-auto rounded-xl bg-[var(--pm-sage)] border border-[var(--pm-sage-border)] flex items-center justify-center text-[var(--pm-primary)] mb-3">
              <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
              </svg>
            </div>
            <h3 className="font-heading text-base font-bold text-[var(--pm-text)]">
              No Projects Found
            </h3>
            <p className="text-xs text-[var(--pm-text-muted)] mt-1 max-w-sm mx-auto">
              Please create a project and upload your proposal or source materials first to chat with the context-aware mentor.
            </p>
            <Link
              to="/projects"
              className="pm-btn-primary mt-4 inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold"
            >
              Go to Projects
            </Link>
          </div>
        ) : selectedProjectId ? (
          <ProjectChatbot
            projectId={selectedProjectId}
            projectTitle={currentProject?.title}
            token={token}
            user={user}
          />
        ) : null}
      </div>
    </AppLayout>
  )
}
