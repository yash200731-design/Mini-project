import { useCallback, useEffect, useRef, useState } from 'react'
import { apiClient } from '../lib/api'
import { supabase } from '../lib/supabase'

export default function ProjectChatbot({ projectId, projectTitle, token, user, documents = [] }) {
  const [chats, setChats] = useState([])
  const [activeChatId, setActiveChatId] = useState(null)
  const [messages, setMessages] = useState([])
  const [inputMessage, setInputMessage] = useState('')
  const [sending, setSending] = useState(false)
  const [loadingHistory, setLoadingHistory] = useState(false)
  const [chatError, setChatError] = useState('')
  const [ragStatus, setRagStatus] = useState(null)
  const [reindexing, setReindexing] = useState(false)
  const [reindexMessage, setReindexMessage] = useState('')
  const [copiedMsgId, setCopiedMsgId] = useState(null)
  const [expandedSourceIndex, setExpandedSourceIndex] = useState(null)

  const messagesEndRef = useRef(null)

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }

  // 1. Fetch RAG pipeline status (documents count, indexed chunks, Gemini key status)
  const fetchRagStatus = useCallback(async () => {
    if (!token && !user) return
    try {
      const res = await apiClient.get(`/api/projects/${projectId}/rag/status`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      setRagStatus(res.data)
    } catch {
      // Backend offline or running standalone
      setRagStatus({
        is_ai_configured: false,
        documents_total: documents.length,
        chunks_total: 0,
        message: 'FastAPI backend is offline or unreachable. Start the backend to enable vector search & Gemini AI.',
      })
    }
  }, [projectId, token, user, documents.length])

  // 2. Fetch list of chat sessions for this project
  const fetchChats = useCallback(async () => {
    if (!token && !user) return
    try {
      const res = await apiClient.get(`/api/projects/${projectId}/chats`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      const chatList = res.data || []
      setChats(chatList)
      if (chatList.length > 0 && !activeChatId) {
        setActiveChatId(chatList[0].id)
      }
    } catch (err) {
      // Fallback directly to Supabase if backend offline
      if (!err.response && supabase && user?.id) {
        try {
          const { data } = await supabase
            .from('chats')
            .select('id, project_id, title, created_at')
            .eq('project_id', projectId)
            .eq('user_id', user.id)
            .order('created_at', { ascending: false })
          setChats(data || [])
          if (data && data.length > 0 && !activeChatId) {
            setActiveChatId(data[0].id)
          }
        } catch {
          // ignore
        }
      }
    }
  }, [projectId, token, user, activeChatId])

  // 3. Fetch messages for active chat session
  const fetchMessages = useCallback(async (chatId) => {
    if (!chatId || (!token && !user)) return
    setLoadingHistory(true)
    setChatError('')
    try {
      const res = await apiClient.get(`/api/projects/${projectId}/chats/${chatId}/messages`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      setMessages(res.data || [])
    } catch (err) {
      // Fallback to Supabase
      if (!err.response && supabase && user?.id) {
        try {
          const { data } = await supabase
            .from('messages')
            .select('id, chat_id, role, content, created_at')
            .eq('chat_id', chatId)
            .eq('user_id', user.id)
            .order('created_at', { ascending: true })
          setMessages(data || [])
        } catch {
          // ignore
        }
      }
    } finally {
      setLoadingHistory(false)
    }
  }, [projectId, token, user])

  useEffect(() => {
    Promise.resolve().then(() => {
      fetchRagStatus()
      fetchChats()
    })
  }, [fetchRagStatus, fetchChats])

  useEffect(() => {
    Promise.resolve().then(() => {
      if (activeChatId) {
        fetchMessages(activeChatId)
      } else {
        setMessages([])
      }
    })
  }, [activeChatId, fetchMessages])

  useEffect(() => {
    scrollToBottom()
  }, [messages, sending])

  // 4. Send message to AI Project Mentor
  async function handleSendMessage(e) {
    e?.preventDefault()
    const query = inputMessage.trim()
    if (!query || sending) return

    setInputMessage('')
    setChatError('')

    // Optimistically append user message to UI
    const tempUserMsg = {
      id: `temp-${Date.now()}`,
      role: 'user',
      content: query,
      created_at: new Date().toISOString(),
    }
    setMessages((prev) => [...prev, tempUserMsg])
    setSending(true)

    try {
      const res = await apiClient.post(
        `/api/projects/${projectId}/chat`,
        {
          message: query,
          chat_id: activeChatId,
        },
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      )

      const aiResponse = res.data
      // Set active chat id if a new chat was created by backend
      if (!activeChatId && aiResponse.chat_id) {
        setActiveChatId(aiResponse.chat_id)
        fetchChats()
      }

      setMessages((prev) => [...prev, aiResponse])
    } catch (err) {
      const detail = err.response?.data?.detail
      if (!err.response) {
        setChatError(
          'Could not reach the FastAPI backend server. Ensure `uvicorn app.main:app --reload` is running on your computer.'
        )
      } else {
        setChatError(detail || 'Failed to get a response from AI Mentor.')
      }
    } finally {
      setSending(false)
    }
  }

  // 5. Create new chat conversation
  async function handleCreateNewChat() {
    try {
      const res = await apiClient.post(
        `/api/projects/${projectId}/chats`,
        { title: `Chat on ${new Date().toLocaleDateString()}` },
        { headers: { Authorization: `Bearer ${token}` } }
      )
      setChats((prev) => [res.data, ...prev])
      setActiveChatId(res.data.id)
      setMessages([])
      setChatError('')
    } catch {
      setActiveChatId(null)
      setMessages([])
    }
  }

  // 6. Delete active chat
  async function handleDeleteChat(chatId) {
    if (!window.confirm('Are you sure you want to delete this chat conversation?')) return
    try {
      await apiClient.delete(`/api/projects/${projectId}/chats/${chatId}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      setChats((prev) => prev.filter((c) => c.id !== chatId))
      if (activeChatId === chatId) {
        const remaining = chats.filter((c) => c.id !== chatId)
        setActiveChatId(remaining.length > 0 ? remaining[0].id : null)
      }
    } catch (err) {
      alert(err.response?.data?.detail || 'Failed to delete chat.')
    }
  }

  // 7. Re-index all uploaded project documents
  async function handleReindexAll() {
    if (!documents || documents.length === 0) return
    setReindexing(true)
    setReindexMessage('')
    let successCount = 0
    let totalChunks = 0

    try {
      for (const doc of documents) {
        try {
          const res = await apiClient.post(
            `/api/documents/${doc.id}/reindex`,
            {},
            { headers: { Authorization: `Bearer ${token}` } }
          )
          successCount++
          totalChunks += res.data.chunks_indexed || 0
        } catch {
          // continue with others
        }
      }
      setReindexMessage(
        `Indexed ${successCount} documents (${totalChunks} total vector chunks created).`
      )
      fetchRagStatus()
    } catch {
      setReindexMessage('Indexing process encountered an error.')
    } finally {
      setReindexing(false)
    }
  }

  function handleCopy(text, id) {
    navigator.clipboard.writeText(text)
    setCopiedMsgId(id)
    setTimeout(() => setCopiedMsgId(null), 2000)
  }

  const suggestedQuestions = [
    'Summarize the core objectives and scope of this project.',
    'What is the proposed system architecture and methodology?',
    'What are the key technical challenges or limitations highlighted?',
    'Generate 5 probable viva / presentation questions from my documents.',
  ]

  return (
    <div className="rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden flex flex-col h-[750px]">
      {/* Top Bar / Status */}
      <div className="border-b border-slate-200 p-4 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-xl bg-gradient-to-tr from-indigo-600 to-violet-500 text-white flex items-center justify-center font-bold shadow-xs">
            <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M12 2a4 4 0 0 1 4 4v2a4 4 0 0 1-8 0V6a4 4 0 0 1 4-4z" />
              <path d="M18 10v2a6 6 0 0 1-12 0v-2" />
              <line x1="12" y1="18" x2="12" y2="22" />
              <line x1="8" y1="22" x2="16" y2="22" />
            </svg>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-slate-900">AI Project Mentor</h2>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                RAG Active
              </span>
            </div>
            <p className="text-xs text-slate-500 truncate max-w-sm sm:max-w-md">
              Context-aware answers grounded in {documents.length} uploaded document{documents.length === 1 ? '' : 's'}.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-end sm:self-center">
          {/* Conversation Switcher Dropdown */}
          {chats.length > 0 && (
            <select
              value={activeChatId || ''}
              onChange={(e) => setActiveChatId(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:outline-none focus:border-indigo-500 max-w-[160px] truncate"
            >
              {chats.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={handleCreateNewChat}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer shadow-2xs"
            title="Start new conversation"
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            New Chat
          </button>

          {activeChatId && (
            <button
              type="button"
              onClick={() => handleDeleteChat(activeChatId)}
              className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
              title="Delete this chat"
            >
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <polyline points="3 6 5 6 21 6" />
                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
              </svg>
            </button>
          )}
        </div>
      </div>

      {/* RAG Context Banner */}
      <div className="bg-indigo-50/50 border-b border-indigo-100/60 px-4 py-2 flex flex-wrap items-center justify-between text-xs text-indigo-900 gap-2">
        <div className="flex items-center gap-2">
          <svg className="w-4 h-4 text-indigo-600 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="16" x2="12" y2="12" />
            <line x1="12" y1="8" x2="12.01" y2="8" />
          </svg>
          <span className="truncate">
            {ragStatus?.message || `Grounded in ${documents.length} project documents.`}
          </span>
        </div>

        {documents.length > 0 && (
          <button
            type="button"
            onClick={handleReindexAll}
            disabled={reindexing}
            className="text-[11px] font-semibold text-indigo-700 hover:text-indigo-900 underline disabled:opacity-50 cursor-pointer"
          >
            {reindexing ? 'Indexing chunks...' : 'Re-index Documents'}
          </button>
        )}
      </div>

      {reindexMessage && (
        <div className="bg-emerald-50 border-b border-emerald-200 px-4 py-1.5 text-xs text-emerald-800 flex justify-between items-center">
          <span>{reindexMessage}</span>
          <button type="button" onClick={() => setReindexMessage('')} className="text-emerald-600 font-bold ml-2">✕</button>
        </div>
      )}

      {/* Messages Scroll Area */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 bg-slate-50/30">
        {loadingHistory ? (
          <div className="flex items-center justify-center h-full">
            <div className="text-center space-y-2">
              <div className="h-6 w-6 mx-auto animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
              <p className="text-xs text-slate-500">Loading conversation history...</p>
            </div>
          </div>
        ) : messages.length === 0 ? (
          /* Empty Chat State with Suggestions */
          <div className="h-full flex flex-col items-center justify-center text-center max-w-lg mx-auto py-8 space-y-4">
            <div className="h-12 w-12 rounded-2xl bg-indigo-100 text-indigo-600 flex items-center justify-center shadow-inner">
              <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
              </svg>
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-800">
                Welcome to your AI Project Mentor
              </h3>
              <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                Ask any question about <strong>{projectTitle}</strong>. Your AI mentor uses the uploaded synopsis, research papers, and reports to give grounded, citation-backed answers.
              </p>
            </div>

            <div className="w-full pt-2 space-y-2 text-left">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Suggested Prompts
              </p>
              {suggestedQuestions.map((q, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => {
                    setInputMessage(q)
                  }}
                  className="w-full text-left text-xs bg-white hover:bg-indigo-50/60 border border-slate-200 hover:border-indigo-300 rounded-xl p-2.5 transition text-slate-700 font-medium cursor-pointer shadow-2xs"
                >
                  &rarr; {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          /* Message List */
          messages.map((msg, idx) => (
            <div
              key={msg.id || idx}
              className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              {/* Role Header */}
              <div className="flex items-center gap-1.5 mb-1 px-1 text-[11px] text-slate-400 font-medium">
                {msg.role === 'user' ? (
                  <span>You</span>
                ) : (
                  <span className="flex items-center gap-1 text-indigo-600 font-semibold">
                    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                    </svg>
                    ProjectMentor AI
                  </span>
                )}
                {msg.created_at && (
                  <span>• {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                )}
              </div>

              {/* Message Bubble */}
              <div
                className={`max-w-[85%] sm:max-w-[75%] rounded-2xl p-4 text-sm leading-relaxed ${
                  msg.role === 'user'
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-white border border-slate-200 text-slate-800 shadow-xs'
                }`}
              >
                <div className="whitespace-pre-line break-words">{msg.content}</div>

                {/* Sources & Citations (AI messages only) */}
                {msg.sources && msg.sources.length > 0 && (
                  <div className="mt-3 pt-3 border-t border-slate-100 space-y-2">
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                      <span className="flex items-center gap-1 text-indigo-700">
                        <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
                          <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
                        </svg>
                        Retrieved Sources ({msg.sources.length})
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {msg.sources.map((src, sIdx) => {
                        const isExpanded = expandedSourceIndex === `${idx}-${sIdx}`
                        return (
                          <div key={sIdx} className="w-full sm:w-auto">
                            <button
                              type="button"
                              onClick={() => setExpandedSourceIndex(isExpanded ? null : `${idx}-${sIdx}`)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-slate-100 hover:bg-indigo-50 border border-slate-200 hover:border-indigo-200 text-slate-700 cursor-pointer transition"
                            >
                              <span className="font-semibold text-indigo-600 truncate max-w-[140px]">
                                {src.filename}
                              </span>
                              {src.page_number && (
                                <span className="text-slate-400">p.{src.page_number}</span>
                              )}
                              <span className="text-[10px] text-slate-400 ml-1">
                                {(src.similarity * 100).toFixed(0)}%
                              </span>
                            </button>

                            {/* Snippet Popover / Drawer */}
                            {isExpanded && (
                              <div className="mt-1.5 p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 leading-normal">
                                <p className="font-semibold text-slate-700 mb-1">
                                  {src.filename} {src.page_number ? `(Page ${src.page_number})` : ''}
                                </p>
                                <p className="italic">"{src.snippet}"</p>
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}

                {/* Copy button on AI responses */}
                {msg.role === 'assistant' && (
                  <div className="mt-2 flex justify-end">
                    <button
                      type="button"
                      onClick={() => handleCopy(msg.content, msg.id || idx)}
                      className="text-[11px] text-slate-400 hover:text-slate-600 cursor-pointer flex items-center gap-1"
                    >
                      {copiedMsgId === (msg.id || idx) ? '✓ Copied' : 'Copy'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))
        )}

        {/* Loading / Generating State */}
        {sending && (
          <div className="flex flex-col items-start space-y-1">
            <span className="text-[11px] font-semibold text-indigo-600 px-1">
              ProjectMentor AI
            </span>
            <div className="rounded-2xl bg-white border border-slate-200 p-4 shadow-xs flex items-center gap-3">
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
              <p className="text-xs text-slate-500">
                Searching project vectors &amp; formulating mentor advice...
              </p>
            </div>
          </div>
        )}

        {/* Chat Error Alert */}
        {chatError && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800 flex items-start gap-2">
            <svg className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="8" x2="12" y2="12" />
              <line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
            <div className="flex-1">
              <p className="font-semibold">Unable to complete request</p>
              <p className="mt-0.5">{chatError}</p>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Input Area */}
      <form onSubmit={handleSendMessage} className="p-3 sm:p-4 border-t border-slate-200 bg-white">
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={inputMessage}
            onChange={(e) => setInputMessage(e.target.value)}
            placeholder="Ask your AI Mentor about your project methodology, synopsis, or viva prep..."
            disabled={sending}
            className="flex-1 rounded-xl border border-slate-300 px-4 py-2.5 text-sm focus:border-indigo-500 focus:outline-none disabled:bg-slate-50 placeholder:text-slate-400"
          />
          <button
            type="submit"
            disabled={!inputMessage.trim() || sending}
            className="rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-40 cursor-pointer flex items-center gap-1.5 shadow-xs transition shrink-0"
          >
            {sending ? (
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
            ) : (
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <line x1="22" y1="2" x2="11" y2="13" />
                <polygon points="22 2 15 22 11 13 2 9 22 2" />
              </svg>
            )}
            <span className="hidden sm:inline">Send</span>
          </button>
        </div>
        <div className="mt-1.5 flex items-center justify-between px-1 text-[11px] text-slate-400">
          <span>Grounded in project context • Academic mentor guidelines active</span>
          <span>Press Enter to send</span>
        </div>
      </form>
    </div>
  )
}
