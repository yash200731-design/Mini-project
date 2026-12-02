import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import AppLayout from '../components/AppLayout'
import { useAuth } from '../context/useAuth'
import { useTheme } from '../context/ThemeContext'
import { apiClient } from '../lib/api'
import { supabase } from '../lib/supabase'

export default function ProfilePage() {
  const { user, session, logout } = useAuth()
  const { isDark, toggleTheme } = useTheme()
  const token = session?.access_token

  const [stats, setStats] = useState({
    total_projects: 0,
    total_documents: 0,
    total_messages: 0,
  })
  const [loadingStats, setLoadingStats] = useState(true)

  useEffect(() => {
    async function fetchStats() {
      if (!token && !user) return
      setLoadingStats(true)
      try {
        const res = await apiClient.get('/api/dashboard/stats', {
          headers: { Authorization: `Bearer ${token}` },
        })
        setStats(res.data)
      } catch {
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
            })
          } catch (dbErr) {
            console.error('Failed to fetch counts from supabase:', dbErr)
          }
        }
      } finally {
        setLoadingStats(false)
      }
    }

    fetchStats()
  }, [token, user])

  const fullName =
    user?.user_metadata?.full_name ||
    user?.user_metadata?.name ||
    user?.email?.split('@')[0] ||
    'Student Scholar'

  const initials = fullName
    .split(' ')
    .map((w) => w[0])
    .join('')
    .substring(0, 2)
    .toUpperCase()

  return (
    <AppLayout>
      <div className="max-w-4xl mx-auto space-y-6">
        <div>
          <h1 className="font-heading text-2xl sm:text-3xl font-bold tracking-tight text-[var(--pm-text)]">
            Academic Profile &amp; Settings
          </h1>
          <p className="text-sm text-[var(--pm-text-muted)] mt-1">
            Manage your account identity, security, and project mentoring preferences.
          </p>
        </div>

        {/* Identity Card */}
        <div className="pm-card p-6 sm:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5">
            <div className="w-20 h-20 rounded-2xl bg-[var(--pm-primary)] flex items-center justify-center text-[#FAF7F6] font-heading text-2xl font-bold shrink-0">
              {initials}
            </div>

            <div className="space-y-1 text-center sm:text-left flex-1 min-w-0">
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5">
                <h2 className="font-heading text-xl font-bold text-[var(--pm-text)]">{fullName}</h2>
                <span className="text-[11px] font-semibold uppercase tracking-wider bg-[var(--pm-rose)] text-[var(--pm-accent-ink)] px-2.5 py-0.5 rounded-full border border-[var(--pm-rose-border)]">
                  Active Scholar
                </span>
              </div>
              <p className="text-sm text-[var(--pm-text-muted)] truncate">{user?.email}</p>
              <p className="text-xs text-[var(--pm-text-muted)] pt-1 font-mono">
                Student ID: {user?.id?.substring(0, 16)}...
              </p>
            </div>
          </div>

          {/* Academic Stats Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-5 border-t border-[var(--pm-border)]">
            <div className="rounded-xl bg-[var(--pm-rose)]/65 border border-[var(--pm-rose-border)] p-4 text-center space-y-1">
              <div className="font-heading text-2xl font-bold text-[var(--pm-primary)]">
                {loadingStats ? '...' : stats.total_projects}
              </div>
              <div className="text-xs font-semibold text-[var(--pm-text)]">
                Projects Created
              </div>
            </div>

            <div className="rounded-xl bg-[var(--pm-rose)]/65 border border-[var(--pm-rose-border)] p-4 text-center space-y-1">
              <div className="font-heading text-2xl font-bold text-[var(--pm-primary)]">
                {loadingStats ? '...' : stats.total_documents}
              </div>
              <div className="text-xs font-semibold text-[var(--pm-text)]">
                Documents Indexed
              </div>
            </div>

            <div className="rounded-xl bg-[var(--pm-accent-soft)] border border-[var(--pm-accent-border)] p-4 text-center space-y-1">
              <div className="font-heading text-2xl font-bold text-[var(--pm-accent-ink)]">
                {loadingStats ? '...' : stats.total_messages}
              </div>
              <div className="text-xs font-semibold text-[var(--pm-text)]">
                AI Mentor Queries
              </div>
            </div>
          </div>
        </div>

        {/* Preferences & Theme */}
        <div className="pm-card p-6 space-y-4">
          <h3 className="font-heading text-base font-bold text-[var(--pm-text)]">Interface Preferences</h3>

          <div className="flex items-center justify-between py-3 border-b border-[var(--pm-border)] gap-4">
            <div>
              <div className="text-sm font-semibold text-[var(--pm-text)]">
                Appearance Theme
              </div>
              <div className="text-xs text-[var(--pm-text-muted)]">
                Switch between Porcelain (default) and Deep Charcoal Dark Mode.
              </div>
            </div>
            <button
              type="button"
              onClick={toggleTheme}
              className="pm-btn-secondary inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold cursor-pointer shrink-0"
            >
              <span>{isDark ? 'Porcelain Mode' : 'Dark Mode'}</span>
            </button>
          </div>

          <div className="flex items-center justify-between py-2 gap-4">
            <div>
              <div className="text-sm font-semibold text-[var(--pm-text)]">
                Authentication Security
              </div>
              <div className="text-xs text-[var(--pm-text-muted)]">
                Protected by Supabase JWT and Row-Level Security (RLS).
              </div>
            </div>
            <span className="text-xs font-semibold text-[var(--pm-accent-ink)] bg-[var(--pm-rose)] border border-[var(--pm-rose-border)] px-2.5 py-1 rounded-full flex items-center gap-1.5 shrink-0">
              <span className="w-2 h-2 rounded-full bg-[var(--pm-accent)]" />
              Secure Session
            </span>
          </div>
        </div>

        {/* Quick Links & Logout */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-2">
          <Link
            to="/dashboard"
            className="text-xs font-semibold text-[var(--pm-primary)] hover:underline underline-offset-4"
          >
            &larr; Return to Dashboard
          </Link>
          <button
            type="button"
            onClick={logout}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--pm-danger-bg)] border border-[var(--pm-danger-border)] px-4 py-2 text-xs font-semibold text-[var(--pm-danger-text)] hover:opacity-90 transition-opacity cursor-pointer"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <polyline points="16 17 21 12 16 7" />
              <line x1="21" y1="12" x2="9" y2="12" />
            </svg>
            Sign Out of Account
          </button>
        </div>
      </div>
    </AppLayout>
  )
}
