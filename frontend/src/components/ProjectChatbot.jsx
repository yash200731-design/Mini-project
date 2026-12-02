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
    <div className="pm-card overflow-hidden flex flex-col h-[700px] sm:h-[740px]">
      {/* Top Bar / Status */}
      <div className="border-b border-[var(--pm-border)] p-4 sm:px-5 bg-[var(--pm-card)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-xl bg-[var(--pm-lavender-soft)] border border-[var(--pm-lavender-border)] text-[var(--pm-lavender-ink)] flex items-center justify-center shrink-0">
            <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
              <path d="M12 2a4 4 0 0 1 4 4v2a4 4 0 0 1-8 0V6a4 4 0 0 1 4-4z" />
              <path d="M18 10v2a6 6 0 0 1-12 0v-2" />
              <line x1="12" y1="18" x2="12" y2="22" />
              <line x1="8" y1="22" x2="16" y2="22" />
            </svg>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-heading text-base font-bold text-[var(--pm-text)]">AI Project Mentor</h2>
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--pm-sage)] text-[var(--pm-primary)] border border-[var(--pm-sage-border)]">
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--pm-primary)]" />
                RAG Active
              </span>
            </div>
            <p className="text-xs text-[var(--pm-text-muted)] truncate max-w-sm sm:max-w-md">
              Context-aware answers grounded in {documents.length} uploaded document{documents.length === 1 ? '' : 's'}.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-end sm:self-center">
          {chats.length > 0 && (
            <select
              value={activeChatId || ''}
              onChange={(e) => setActiveChatId(e.target.value)}
              className="pm-input px-2.5 py-1.5 text-xs max-w-[160px] truncate"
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
            className="pm-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold cursor-pointer"
            title="Start new conversation"
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            New Chat
          </button>

          {activeChatId && (
            <button
              type="button"
              onClick={() => handleDeleteChat(activeChatId)}
              className="p-1.5 rounded-xl border border-[var(--pm-border)] bg-[var(--pm-card)] text-[var(--pm-text-muted)] hover:text-[#8B3A3A] hover:bg-[#FDF2F2] transition-colors cursor-pointer"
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

      {/* Soft Sage RAG Context Banner */}
      <div className="bg-[var(--pm-sage)]/55 border-b border-[var(--pm-sage-border)] px-4 sm:px-5 py-2 flex flex-wrap items-center justify-between text-xs text-[var(--pm-text)] gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <svg className="w-4 h-4 text-[var(--pm-primary)] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="16" x2="12" y2="12" />
            <line x1="12" y1="8" x2="12.01" y2="8" />
          </svg>
          <span className="truncate text-[var(--pm-text-muted)]">
            {ragStatus?.message || `Grounded in ${documents.length} project documents.`}
          </span>
        </div>

        {documents.length > 0 && (
          <button
            type="button"
            onClick={handleReindexAll}
            disabled={reindexing}
            className="text-[11px] font-semibold text-[var(--pm-primary)] hover:underline underline-offset-4 disabled:opacity-50 cursor-pointer shrink-0"
          >
            {reindexing ? 'Indexing chunks...' : 'Re-index Documents'}
          </button>
        )}
      </div>

      {reindexMessage && (
        <div className="bg-[var(--pm-sage)] border-b border-[var(--pm-sage-border)] px-4 sm:px-5 py-1.5 text-xs text-[var(--pm-text)] flex justify-between items-center">
          <span>{reindexMessage}</span>
          <button type="button" onClick={() => setReindexMessage('')} className="text-[var(--pm-primary)] font-bold ml-2 cursor-pointer">✕</button>
        </div>
      )}

      {/* Messages Scroll Area */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 bg-[var(--pm-bg)]">
        {loadingHistory ? (
          <div className="flex items-center justify-center h-full">
            <div className="text-center space-y-2.5">
              <div className="h-6 w-6 mx-auto animate-spin rounded-full border-2 border-[var(--pm-primary)] border-t-transparent" />
              <p className="text-xs text-[var(--pm-text-muted)]">Loading conversation history...</p>
            </div>
          </div>
        ) : messages.length === 0 ? (
          /* Empty Chat State with Suggestions */
          <div className="h-full flex flex-col items-center justify-center text-center max-w-lg mx-auto py-8 space-y-5">
            <div className="h-12 w-12 rounded-2xl bg-[var(--pm-lavender-soft)] border border-[var(--pm-lavender-border)] text-[var(--pm-lavender-ink)] flex items-center justify-center">
              <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
              </svg>
            </div>
            <div>
              <h3 className="font-heading text-base font-bold text-[var(--pm-text)]">
                Welcome to your AI Project Mentor
              </h3>
              <p className="mt-1.5 text-xs text-[var(--pm-text-muted)] leading-relaxed">
                Ask any question about <strong className="text-[var(--pm-text)]">{projectTitle}</strong>. Your AI mentor uses the uploaded synopsis, research papers, and reports to give grounded, citation-backed answers.
              </p>
            </div>

            <div className="w-full pt-1 space-y-2 text-left">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--pm-text-muted)]">
                Suggested Prompts
              </p>
              {suggestedQuestions.map((q, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => {
                    setInputMessage(q)
                  }}
                  className="w-full text-left text-xs bg-[var(--pm-card)] hover:bg-[var(--pm-sage)]/45 border border-[var(--pm-border)] hover:border-[var(--pm-sage-border)] rounded-xl p-3 transition-colors text-[var(--pm-text)] font-medium cursor-pointer"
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
              <div className="flex items-center gap-1.5 mb-1.5 px-1 text-[11px] text-[var(--pm-text-muted)] font-medium">
                {msg.role === 'user' ? (
                  <span>You</span>
                ) : (
                  <span className="flex items-center gap-1.5 text-[var(--pm-lavender-ink)] font-semibold">
                    <span className="w-2 h-2 rounded-full bg-[var(--pm-lavender)]" />
                    ProjectMentor AI
                  </span>
                )}
                {msg.created_at && (
                  <span>&bull; {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                )}
              </div>

              {/* Message Bubble */}
              <div
                className={`max-w-[88%] sm:max-w-[78%] rounded-2xl p-4 text-sm leading-relaxed ${
                  msg.role === 'user'
                    ? 'bg-[var(--pm-primary)] text-[#FAF9F6]'
                    : 'bg-[var(--pm-card)] border border-[var(--pm-border)] text-[var(--pm-text)] shadow-2xs'
                }`}
              >
                <div className="whitespace-pre-line break-words">{msg.content}</div>

                {/* Sources & Citations (AI messages only) */}
                {msg.sources && msg.sources.length > 0 && (
                  <div className="mt-3.5 pt-3 border-t border-[var(--pm-border)] space-y-2">
                    <div className="flex items-center justify-between text-xs font-semibold text-[var(--pm-text-muted)]">
                      <span className="flex items-center gap-1.5 text-[var(--pm-lavender-ink)]">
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
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-[var(--pm-sage)]/55 hover:bg-[var(--pm-sage)] border border-[var(--pm-sage-border)] text-[var(--pm-text)] cursor-pointer transition-colors"
                            >
                              <span className="font-semibold text-[var(--pm-primary)] truncate max-w-[140px]">
                                {src.filename}
                              </span>
                              {src.page_number && (
                                <span className="text-[var(--pm-text-muted)]">p.{src.page_number}</span>
                              )}
                              <span className="pm-lavender-pill text-[10px] px-1.5 py-0.2 rounded-full">
                                {(src.similarity * 100).toFixed(0)}%
                              </span>
                            </button>

                            {isExpanded && (
                              <div className="mt-1.5 p-3 rounded-xl bg-[var(--pm-bg)] border border-[var(--pm-border)] text-xs text-[var(--pm-text-muted)] leading-normal">
                                <p className="font-semibold text-[var(--pm-text)] mb-1">
                                  {src.filename} {src.page_number ? `(Page ${src.page_number})` : ''}
                                </p>
                                <p className="italic">&ldquo;{src.snippet}&rdquo;</p>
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
                  <div className="mt-2.5 flex justify-end">
                    <button
                      type="button"
                      onClick={() => handleCopy(msg.content, msg.id || idx)}
                      className="text-[11px] text-[var(--pm-text-muted)] hover:text-[var(--pm-text)] cursor-pointer flex items-center gap-1 transition-colors"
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
          <div className="flex flex-col items-start space-y-1.5">
            <span className="text-[11px] font-semibold text-[var(--pm-lavender-ink)] px-1 flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[var(--pm-lavender)]" />
              ProjectMentor AI
            </span>
            <div className="rounded-2xl bg-[var(--pm-card)] border border-[var(--pm-border)] p-4 flex items-center gap-3">
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-[var(--pm-lavender-ink)] border-t-transparent" />
              <p className="text-xs text-[var(--pm-text-muted)]">
                Searching project vectors &amp; formulating mentor advice...
              </p>
            </div>
          </div>
        )}

        {/* Chat Error Alert */}
        {chatError && (
          <div className="rounded-xl bg-[#FDF2F2] border border-[#EED5D5] p-3.5 text-xs text-[#8B3A3A] flex items-start gap-2">
            <svg className="w-4 h-4 shrink-0 mt-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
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
      <form onSubmit={handleSendMessage} className="p-3 sm:p-4 border-t border-[var(--pm-border)] bg-[var(--pm-card)]">
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={inputMessage}
            onChange={(e) => setInputMessage(e.target.value)}
            placeholder="Ask your AI Mentor about methodology, synopsis, or viva prep..."
            disabled={sending}
            className="pm-input flex-1 px-4 py-2.5 text-sm disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={!inputMessage.trim() || sending}
            className="pm-btn-primary px-4 py-2.5 text-sm font-semibold disabled:opacity-40 cursor-pointer flex items-center gap-1.5 shrink-0"
          >
            {sending ? (
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#FAF9F6] border-t-transparent" />
            ) : (
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <line x1="22" y1="2" x2="11" y2="13" />
                <polygon points="22 2 15 22 11 13 2 9 22 2" />
              </svg>
            )}
            <span className="hidden sm:inline">Send</span>
          </button>
        </div>
        <div className="mt-1.5 flex items-center justify-between px-1 text-[11px] text-[var(--pm-text-muted)]">
          <span>Grounded in project context &bull; Academic mentor guidelines active</span>
          <span>Press Enter to send</span>
        </div>
      </form>
    </div>
  )
}
