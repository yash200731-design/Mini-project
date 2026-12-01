import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import AppLayout from '../components/AppLayout'
import { useAuth } from '../context/useAuth'
import { apiClient } from '../lib/api'
import { supabase } from '../lib/supabase'
import ProjectChatbot from '../components/ProjectChatbot'

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024 // 10 MB
const ALLOWED_EXTENSIONS = ['.pdf', '.docx', '.txt']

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

export default function ProjectDetailPage() {
  const { projectId } = useParams()
  const { user, session } = useAuth()
  const navigate = useNavigate()

  const [project, setProject] = useState(null)
  const [loading, setLoading] = useState(Boolean(session?.access_token && projectId))
  const [error, setError] = useState('')
  const [activeTab, setActiveTab] = useState('chat') // 'chat' | 'documents'

  // Edit project state
  const [isEditing, setIsEditing] = useState(false)
  const [editTitle, setEditTitle] = useState('')
  const [editDesc, setEditDesc] = useState('')
  const [editTechStack, setEditTechStack] = useState('')
  const [updatingProject, setUpdatingProject] = useState(false)
  const [editError, setEditError] = useState('')

  // Delete project state
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  const [deletingProject, setDeletingProject] = useState(false)

  // Document upload state
  const [selectedFile, setSelectedFile] = useState(null)
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState('')
  const [uploadSuccess, setUploadSuccess] = useState('')

  // Document deletion state
  const [deletingDocId, setDeletingDocId] = useState(null)

  // Document download state
  const [downloadingDocId, setDownloadingDocId] = useState(null)

  const token = session?.access_token

  const fetchProjectDetails = useCallback(async (showLoading = false) => {
    if ((!token && !user) || !projectId) return
    if (showLoading) setLoading(true)
    setError('')
    try {
      // 1. Try FastAPI backend first
      const res = await apiClient.get(`/api/projects/${projectId}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      setProject(res.data)
      setEditTitle(res.data.title)
      setEditDesc(res.data.description || '')
      setEditTechStack(res.data.tech_stack || '')
    } catch (err) {
      // 2. If backend is offline or 503 unconfigured, fallback directly to Supabase cloud
      if ((!err.response || err.response?.status === 503) && supabase && user?.id) {
        try {
          const { data: projData, error: projErr } = await supabase
            .from('projects')
            .select('id, user_id, title, description, created_at, updated_at')
            .eq('id', projectId)
            .eq('user_id', user.id)
            .single()

          if (projErr) throw projErr

          const { data: docsData } = await supabase
            .from('documents')
            .select('id, user_id, project_id, filename, storage_path, file_type, status, created_at')
            .eq('project_id', projectId)
            .eq('user_id', user.id)
            .order('created_at', { ascending: false })

          const { description, tech_stack } = parseDescriptionAndTechStack(projData.description)
          const projectDetails = {
            id: projData.id,
            user_id: projData.user_id,
            title: projData.title,
            description,
            tech_stack,
            created_at: projData.created_at,
            updated_at: projData.updated_at,
            documents: docsData || [],
          }
          setProject(projectDetails)
          setEditTitle(projData.title)
          setEditDesc(description || '')
          setEditTechStack(tech_stack || '')
          return
        } catch (dbErr) {
          setError(dbErr.message || 'Failed to load project.')
          return
        }
      }
      setError(
        err.response?.data?.detail || 'Failed to load project. It may have been deleted.'
      )
    } finally {
      setLoading(false)
    }
  }, [projectId, token, user])

  useEffect(() => {
    if ((!token && !user) || !projectId) {
      return
    }

    Promise.resolve().then(() => {
      fetchProjectDetails(false)
    })
  }, [fetchProjectDetails, projectId, token, user])

  async function handleUpdateProject(e) {
    e.preventDefault()
    if (!editTitle.trim()) {
      setEditError('Project title cannot be empty.')
      return
    }
    setUpdatingProject(true)
    setEditError('')
    try {
      const res = await apiClient.put(
        `/api/projects/${projectId}`,
        {
          title: editTitle.trim(),
          description: editDesc.trim() || null,
          tech_stack: editTechStack.trim() || null,
        },
        { headers: { Authorization: `Bearer ${token}` } }
      )
      setProject((prev) => ({
        ...prev,
        title: res.data.title,
        description: res.data.description,
        tech_stack: res.data.tech_stack,
        updated_at: res.data.updated_at,
      }))
      setIsEditing(false)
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
            .eq('id', projectId)
            .eq('user_id', user.id)
            .select()

          if (updateErr) throw updateErr
          if (updated && updated.length > 0) {
            const up = updated[0]
            const { description, tech_stack } = parseDescriptionAndTechStack(up.description)
            setProject((prev) => ({
              ...prev,
              title: up.title,
              description,
              tech_stack,
              updated_at: up.updated_at,
            }))
            setIsEditing(false)
            return
          }
        } catch (dbErr) {
          setEditError(dbErr.message || 'Failed to update project.')
          return
        }
      }
      setEditError(err.response?.data?.detail || 'Failed to update project.')
    } finally {
      setUpdatingProject(false)
    }
  }

  async function handleDeleteProject() {
    setDeletingProject(true)
    try {
      await apiClient.delete(`/api/projects/${projectId}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      navigate('/dashboard', { replace: true })
    } catch (err) {
      if ((!err.response || err.response?.status === 503) && supabase && user?.id) {
        try {
          // Remove docs from storage
          const { data: docs } = await supabase
            .from('documents')
            .select('storage_path')
            .eq('project_id', projectId)
            .eq('user_id', user.id)

          const paths = (docs || []).map((d) => d.storage_path).filter(Boolean)
          if (paths.length > 0) {
            await supabase.storage.from('project-documents').remove(paths)
          }

          await supabase
            .from('documents')
            .delete()
            .eq('project_id', projectId)
            .eq('user_id', user.id)

          const { error: delErr } = await supabase
            .from('projects')
            .delete()
            .eq('id', projectId)
            .eq('user_id', user.id)

          if (delErr) throw delErr
          navigate('/dashboard', { replace: true })
          return
        } catch (dbErr) {
          alert(dbErr.message || 'Failed to delete project.')
          setDeletingProject(false)
          setShowDeleteConfirm(false)
          return
        }
      }
      alert(err.response?.data?.detail || 'Failed to delete project.')
      setDeletingProject(false)
      setShowDeleteConfirm(false)
    }
  }

  function handleFileSelection(e) {
    setUploadError('')
    setUploadSuccess('')
    const file = e.target.files?.[0]
    if (!file) return

    const ext = '.' + file.name.split('.').pop().toLowerCase()
    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      setUploadError('Invalid file type. Only PDF (.pdf), DOCX (.docx), and TXT (.txt) files are supported.')
      setSelectedFile(null)
      e.target.value = ''
      return
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      setUploadError(`File exceeds maximum 10 MB limit (${(file.size / (1024 * 1024)).toFixed(2)} MB).`)
      setSelectedFile(null)
      e.target.value = ''
      return
    }

    setSelectedFile(file)
  }

  async function handleUpload(e) {
    e.preventDefault()
    if (!selectedFile) {
      setUploadError('Please select a file to upload.')
      return
    }

    setUploading(true)
    setUploadError('')
    setUploadSuccess('')

    const formData = new FormData()
    formData.append('file', selectedFile)

    try {
      // 1. Try FastAPI backend (which runs text extraction)
      const res = await apiClient.post(
        `/api/projects/${projectId}/documents/upload`,
        formData,
        {
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'multipart/form-data',
          },
        }
      )

      const chars = res.data.extracted_characters
      const charMsg = chars !== null && chars !== undefined ? ` Extracted ${chars} characters of text.` : ''
      setUploadSuccess(`"${res.data.filename}" uploaded successfully!${charMsg}`)
      setSelectedFile(null)
      const fileInput = document.getElementById('doc-file-input')
      if (fileInput) fileInput.value = ''

      fetchProjectDetails()
    } catch (err) {
      // 2. Fallback to direct Supabase storage upload if backend is offline
      if (!err.response && supabase && user?.id) {
        try {
          const ext = '.' + selectedFile.name.split('.').pop().toLowerCase()
          const storagePath = `${user.id}/${projectId}/${Date.now()}_${selectedFile.name}`
          const { error: uploadStorageErr } = await supabase.storage
            .from('project-documents')
            .upload(storagePath, selectedFile, {
              cacheControl: '3600',
              upsert: false,
            })

          if (uploadStorageErr) throw uploadStorageErr

          const { error: docDbErr } = await supabase
            .from('documents')
            .insert([
              {
                user_id: user.id,
                project_id: projectId,
                filename: selectedFile.name,
                storage_path: storagePath,
                file_type: ext.replace('.', '').toUpperCase(),
                status: 'uploaded',
              },
            ])

          if (docDbErr) throw docDbErr

          setUploadSuccess(`"${selectedFile.name}" uploaded to cloud storage! (Text extraction will process when backend is running)`)
          setSelectedFile(null)
          const fileInput = document.getElementById('doc-file-input')
          if (fileInput) fileInput.value = ''

          fetchProjectDetails()
          return
        } catch (dbErr) {
          setUploadError(dbErr.message || 'Upload failed. Please check storage bucket permissions.')
          return
        }
      }
      setUploadError(err.response?.data?.detail || 'Upload failed. Please try again.')
    } finally {
      setUploading(false)
    }
  }

  async function handleDownload(docId, filename) {
    setDownloadingDocId(docId)
    try {
      const res = await apiClient.get(`/api/documents/${docId}/download`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (res.data?.download_url) {
        const link = document.createElement('a')
        link.href = res.data.download_url
        link.target = '_blank'
        link.rel = 'noopener noreferrer'
        link.download = filename
        document.body.appendChild(link)
        link.click()
        document.body.removeChild(link)
      }
    } catch (err) {
      if (!err.response && supabase) {
        try {
          const doc = project?.documents?.find((d) => d.id === docId)
          if (doc?.storage_path) {
            const { data: signed, error: signErr } = await supabase.storage
              .from('project-documents')
              .createSignedUrl(doc.storage_path, 3600)
            if (signErr) throw signErr
            if (signed?.signedUrl) {
              const link = document.createElement('a')
              link.href = signed.signedUrl
              link.target = '_blank'
              link.rel = 'noopener noreferrer'
              link.download = filename
              document.body.appendChild(link)
              link.click()
              document.body.removeChild(link)
              return
            }
          }
        } catch (signErr) {
          alert(signErr.message || 'Could not generate download link.')
          return
        }
      }
      alert(err.response?.data?.detail || 'Could not generate secure download URL.')
    } finally {
      setDownloadingDocId(null)
    }
  }

  async function handleDeleteDocument(docId) {
    if (!window.confirm('Are you sure you want to delete this document from storage and database?')) {
      return
    }
    setDeletingDocId(docId)
    try {
      await apiClient.delete(`/api/documents/${docId}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      setProject((prev) => ({
        ...prev,
        documents: prev.documents.filter((d) => d.id !== docId),
      }))
    } catch (err) {
      if (!err.response && supabase) {
        try {
          const doc = project?.documents?.find((d) => d.id === docId)
          if (doc?.storage_path) {
            await supabase.storage.from('project-documents').remove([doc.storage_path])
          }
          await supabase.from('documents').delete().eq('id', docId)
          setProject((prev) => ({
            ...prev,
            documents: prev.documents.filter((d) => d.id !== docId),
          }))
          return
        } catch (dbErr) {
          alert(dbErr.message || 'Failed to delete document.')
          return
        }
      }
      alert(err.response?.data?.detail || 'Failed to delete document.')
    } finally {
      setDeletingDocId(null)
    }
  }

  return (
    <AppLayout activeProjectId={projectId} activeProjectTitle={project?.title}>
      <div className="space-y-6">
        {loading ? (
          <div className="rounded-2xl bg-white border border-slate-200 p-12 text-center">
            <div className="h-8 w-8 mx-auto animate-spin rounded-full border-4 border-indigo-600 border-t-transparent" />
            <p className="mt-3 text-sm text-slate-500">Loading project details...</p>
          </div>
        ) : error ? (
          <div className="rounded-2xl bg-rose-50 border border-rose-200 p-6 text-center">
            <p className="text-sm font-semibold text-rose-800">{error}</p>
            <Link
              to="/dashboard"
              className="mt-4 inline-block rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500"
            >
              Return to Dashboard
            </Link>
          </div>
        ) : (
          <>
            {/* Project Overview Card */}
            <section className="rounded-2xl bg-white border border-slate-200 p-6 shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="space-y-2 max-w-2xl">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-block text-xs font-semibold uppercase tracking-wider text-indigo-700 bg-indigo-50 border border-indigo-100 px-2.5 py-0.5 rounded-full">
                      Academic Project
                    </span>
                    {project.tech_stack && (
                      <span className="inline-block text-xs font-medium text-slate-600 bg-slate-100 px-2.5 py-0.5 rounded-full">
                        {project.tech_stack}
                      </span>
                    )}
                  </div>
                  <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
                    {project.title}
                  </h1>
                  <p className="text-sm text-slate-600 whitespace-pre-line leading-relaxed">
                    {project.description || 'No description provided.'}
                  </p>
                  <p className="text-xs text-slate-400 pt-1">
                    Created on {new Date(project.created_at).toLocaleDateString()}
                  </p>
                </div>

                <div className="flex items-center gap-2 self-start">
                  <button
                    type="button"
                    onClick={() => {
                      setIsEditing(true)
                      setEditError('')
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                      <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                    </svg>
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowDeleteConfirm(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer"
                  >
                    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <polyline points="3 6 5 6 21 6" />
                      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                    </svg>
                    Delete
                  </button>
                </div>
              </div>
            </section>

            {/* Navigation Tabs (AI Mentor vs Documents vs AI Tools) */}
            <div className="flex flex-wrap border-b border-slate-200 dark:border-slate-800 gap-1 sm:gap-2">
              <button
                type="button"
                onClick={() => setActiveTab('chat')}
                className={`pb-3 px-3.5 text-xs sm:text-sm font-semibold transition border-b-2 flex items-center gap-1.5 cursor-pointer ${
                  activeTab === 'chat'
                    ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                    : 'border-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <svg className="w-4 h-4 text-indigo-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                </svg>
                AI Mentor
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                  RAG
                </span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('documents')}
                className={`pb-3 px-3.5 text-xs sm:text-sm font-semibold transition border-b-2 flex items-center gap-1.5 cursor-pointer ${
                  activeTab === 'documents'
                    ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                    : 'border-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <svg className="w-4 h-4 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                  <polyline points="14 2 14 8 20 8" />
                </svg>
                Documents
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  {project.documents?.length || 0}
                </span>
              </button>
              <Link
                to={`/projects/${projectId}/analyzer`}
                className="pb-3 px-3.5 text-xs sm:text-sm font-semibold transition border-b-2 border-transparent text-slate-500 hover:text-emerald-600 dark:text-slate-400 dark:hover:text-emerald-400 flex items-center gap-1.5"
              >
                <svg className="w-4 h-4 text-emerald-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M9 11l3 3L22 4" />
                  <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
                </svg>
                SRS Analyzer
              </Link>
              <Link
                to={`/projects/${projectId}/summarizer`}
                className="pb-3 px-3.5 text-xs sm:text-sm font-semibold transition border-b-2 border-transparent text-slate-500 hover:text-amber-600 dark:text-slate-400 dark:hover:text-amber-400 flex items-center gap-1.5"
              >
                <svg className="w-4 h-4 text-amber-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                  <polyline points="14 2 14 8 20 8" />
                </svg>
                Paper Summarizer
              </Link>
              <Link
                to={`/projects/${projectId}/viva`}
                className="pb-3 px-3.5 text-xs sm:text-sm font-semibold transition border-b-2 border-transparent text-slate-500 hover:text-purple-600 dark:text-slate-400 dark:hover:text-purple-400 flex items-center gap-1.5"
              >
                <svg className="w-4 h-4 text-purple-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
                  <path d="M6 12v5c3 3 9 3 12 0v-5" />
                </svg>
                Viva Prep
              </Link>
              <Link
                to={`/projects/${projectId}/github-analyzer`}
                className="pb-3 px-3.5 text-xs sm:text-sm font-semibold transition border-b-2 border-transparent text-slate-500 hover:text-sky-600 dark:text-slate-400 dark:hover:text-sky-400 flex items-center gap-1.5"
              >
                <svg className="w-4 h-4 text-sky-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <polyline points="16 18 22 12 16 6" />
                  <polyline points="8 6 2 12 8 18" />
                </svg>
                GitHub Repo
              </Link>
            </div>

            {/* Tab 1: AI Mentor Chatbot */}
            {activeTab === 'chat' && (
              <ProjectChatbot
                projectId={projectId}
                projectTitle={project?.title}
                token={token}
                user={user}
                documents={project?.documents || []}
              />
            )}

            {/* Tab 2: Document Management Grid */}
            {activeTab === 'documents' && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Upload Document Box (Left 1 col) */}
              <section className="rounded-2xl bg-white border border-slate-200 p-6 shadow-sm lg:col-span-1 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold text-slate-900">
                    Upload Document
                  </h2>
                  <span className="text-xs text-slate-500">Max 10 MB</span>
                </div>
                <p className="text-xs text-slate-500">
                  Upload project report, IEEE paper, synopsis or notes (.pdf, .docx, .txt). Text will be extracted automatically.
                </p>

                {uploadError && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
                    {uploadError}
                  </div>
                )}

                {uploadSuccess && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-700">
                    {uploadSuccess}
                  </div>
                )}

                <form onSubmit={handleUpload} className="space-y-4">
                  <div className="border-2 border-dashed border-slate-200 rounded-xl p-4 text-center hover:border-indigo-400 transition cursor-pointer">
                    <input
                      id="doc-file-input"
                      type="file"
                      accept=".pdf,.docx,.txt"
                      onChange={handleFileSelection}
                      disabled={uploading}
                      className="hidden"
                    />
                    <label
                      htmlFor="doc-file-input"
                      className="cursor-pointer block space-y-1.5"
                    >
                      <svg className="w-8 h-8 mx-auto text-indigo-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                        <polyline points="17 8 12 3 7 8" />
                        <line x1="12" y1="3" x2="12" y2="15" />
                      </svg>
                      <span className="text-xs font-semibold text-indigo-600 hover:text-indigo-500 block">
                        {selectedFile ? 'Change selected file' : 'Choose a file or click to browse'}
                      </span>
                      <span className="text-[11px] text-slate-400 block">
                        PDF, Word (.docx), or Text (.txt)
                      </span>
                    </label>
                  </div>

                  {selectedFile && (
                    <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 flex items-center justify-between text-xs">
                      <div className="truncate mr-2">
                        <p className="font-medium text-slate-800 truncate">{selectedFile.name}</p>
                        <p className="text-slate-400">{(selectedFile.size / 1024).toFixed(1)} KB</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedFile(null)}
                        className="text-slate-400 hover:text-slate-600 cursor-pointer"
                      >
                        ✕
                      </button>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={!selectedFile || uploading}
                    className="w-full rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-indigo-500 disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2"
                  >
                    {uploading && (
                      <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                    )}
                    {uploading ? 'Extracting text & uploading...' : 'Upload & Process Document'}
                  </button>
                </form>
              </section>

              {/* Uploaded Documents List (Right 2 cols) */}
              <section className="rounded-2xl bg-white border border-slate-200 p-6 shadow-sm lg:col-span-2 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <h2 className="text-base font-semibold text-slate-900">
                    Project Documents ({project.documents?.length || 0})
                  </h2>
                  <span className="text-xs text-slate-500">Private &amp; RLS Protected</span>
                </div>

                {!project.documents || project.documents.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center space-y-2">
                    <svg className="w-10 h-10 mx-auto text-slate-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                      <polyline points="14 2 14 8 20 8" />
                      <line x1="16" y1="13" x2="8" y2="13" />
                      <line x1="16" y1="17" x2="8" y2="17" />
                      <polyline points="10 9 9 9 8 9" />
                    </svg>
                    <p className="text-sm font-medium text-slate-700">No documents uploaded yet</p>
                    <p className="text-xs text-slate-500">
                      Upload your project synopsis, architecture notes, or research papers using the upload form.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {project.documents.map((doc) => (
                      <div
                        key={doc.id}
                        className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/60 p-2 rounded-xl transition"
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <span
                            className={`px-2 py-1 text-[11px] font-bold rounded-lg ${
                              doc.file_type === 'PDF'
                                ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                : doc.file_type === 'DOCX'
                                  ? 'bg-blue-50 text-blue-700 border border-blue-200'
                                  : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            }`}
                          >
                            {doc.file_type}
                          </span>
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-900 truncate">
                              {doc.filename}
                            </p>
                            <p className="text-xs text-slate-400">
                              Uploaded {new Date(doc.created_at).toLocaleDateString()} •{' '}
                              <span className="text-emerald-700 font-medium">Text Extracted</span>
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 self-end sm:self-center">
                          <button
                            type="button"
                            onClick={() => handleDownload(doc.id, doc.filename)}
                            disabled={downloadingDocId === doc.id}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
                          >
                            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                              <polyline points="7 10 12 15 17 10" />
                              <line x1="12" y1="15" x2="12" y2="3" />
                            </svg>
                            {downloadingDocId === doc.id ? 'Signing...' : 'Download'}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDeleteDocument(doc.id)}
                            disabled={deletingDocId === doc.id}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-100 bg-white px-2.5 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50 cursor-pointer"
                          >
                            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <polyline points="3 6 5 6 21 6" />
                              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
                            </svg>
                            {deletingDocId === doc.id ? 'Deleting...' : 'Delete'}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
            )}
          </>
        )}
      </div>

      {/* Edit Project Modal */}
      {isEditing && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200 space-y-4">
            <h3 className="text-lg font-bold text-slate-900">Edit Project</h3>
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
                  placeholder="e.g. React, Python, Supabase"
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
                  onClick={() => setIsEditing(false)}
                  disabled={updatingProject}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={updatingProject}
                  className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 cursor-pointer"
                >
                  {updatingProject ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Project Confirmation Modal */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-xl border border-slate-200 space-y-4">
            <h3 className="text-lg font-bold text-slate-900">Delete Project?</h3>
            <p className="text-sm text-slate-600">
              Are you sure you want to delete <strong>{project?.title}</strong>? All uploaded documents and files in storage will also be deleted permanently.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(false)}
                disabled={deletingProject}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteProject}
                disabled={deletingProject}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-500 cursor-pointer"
              >
                {deletingProject ? 'Deleting...' : 'Yes, Delete Project'}
              </button>
            </div>
          </div>
        </div>
      )}
    </AppLayout>
  )
}
