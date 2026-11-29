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
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            Academic Profile
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Manage your account identity, security, and project mentoring preferences.
          </p>
        </div>

        {/* Identity Card */}
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 sm:p-8 shadow-sm space-y-6">
          <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5">
            <div className="w-20 h-20 rounded-2xl bg-gradient-to-tr from-indigo-600 via-indigo-500 to-violet-600 flex items-center justify-center text-white text-2xl font-black shadow-lg shadow-indigo-500/25 shrink-0">
              {initials}
            </div>

            <div className="space-y-1 text-center sm:text-left flex-1 min-w-0">
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                <h2 className="text-xl font-bold text-slate-900 dark:text-white">{fullName}</h2>
                <span className="text-[10px] font-bold uppercase tracking-wider bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-400 px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800">
                  Active Scholar
                </span>
              </div>
              <p className="text-sm text-slate-500 dark:text-slate-400 truncate">{user?.email}</p>
              <p className="text-xs text-slate-400 pt-1 font-mono">
                Student ID: {user?.id?.substring(0, 16)}...
              </p>
            </div>
          </div>

          {/* Academic Stats Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-slate-100 dark:border-slate-800">
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-4 text-center space-y-1">
              <div className="text-2xl font-extrabold text-indigo-600 dark:text-indigo-400">
                {loadingStats ? '...' : stats.total_projects}
              </div>
              <div className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                Projects Created
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-4 text-center space-y-1">
              <div className="text-2xl font-extrabold text-emerald-600 dark:text-emerald-400">
                {loadingStats ? '...' : stats.total_documents}
              </div>
              <div className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                Documents Indexed
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-4 text-center space-y-1">
              <div className="text-2xl font-extrabold text-purple-600 dark:text-purple-400">
                {loadingStats ? '...' : stats.total_messages}
              </div>
              <div className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                AI Mentor Queries
              </div>
            </div>
          </div>
        </div>

        {/* Preferences & Theme */}
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">Interface Preferences</h3>

          <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800">
            <div>
              <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                Appearance Theme
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Switch between high-contrast Dark Mode and clean Light Mode.
              </div>
            </div>
            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition cursor-pointer"
            >
              <span>{isDark ? '☀️ Light Mode' : '🌙 Dark Mode'}</span>
            </button>
          </div>

          <div className="flex items-center justify-between py-2">
            <div>
              <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                Authentication Security
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Protected by Supabase JWT and Row-Level Security (RLS).
              </div>
            </div>
            <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              Secure Session
            </span>
          </div>
        </div>

        {/* Quick Links & Logout */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-2">
          <Link
            to="/dashboard"
            className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
          >
            ← Return to Dashboard
          </Link>
          <button
            type="button"
            onClick={logout}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 px-4 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/50 transition cursor-pointer"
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
