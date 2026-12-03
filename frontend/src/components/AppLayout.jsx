import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { useTheme } from '../context/useTheme'

export default function AppLayout({ children, activeProjectId = null, activeProjectTitle = null }) {
  const { user, logout } = useAuth()
  const { isDark, toggleTheme } = useTheme()
  const location = useLocation()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  const navItems = [
    {
      name: 'Dashboard',
      path: '/dashboard',
      icon: (
        <svg className="w-[18px] h-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="3" width="7" height="7" rx="1.5" />
          <rect x="14" y="3" width="7" height="7" rx="1.5" />
          <rect x="14" y="14" width="7" height="7" rx="1.5" />
          <rect x="3" y="14" width="7" height="7" rx="1.5" />
        </svg>
      ),
    },
    {
      name: 'My Projects',
      path: '/projects',
      icon: (
        <svg className="w-[18px] h-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
        </svg>
      ),
    },
    {
      name: 'AI Mentor Chat',
      path: activeProjectId ? `/projects/${activeProjectId}` : '/chat',
      badge: 'RAG',
      icon: (
        <svg className="w-[18px] h-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
          <path d="M12 7v2" />
          <path d="M12 11h.01" />
        </svg>
      ),
    },
    {
      name: 'Requirement Analyzer',
      path: activeProjectId ? `/projects/${activeProjectId}/analyzer` : '/analyzer',
      badge: 'SRS',
      icon: (
        <svg className="w-[18px] h-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9 11l3 3L22 4" />
          <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
        </svg>
      ),
    },
    {
      name: 'Research Summarizer',
      path: activeProjectId ? `/projects/${activeProjectId}/summarizer` : '/summarizer',
      badge: 'AI',
      icon: (
        <svg className="w-[18px] h-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <polyline points="14 2 14 8 20 8" />
          <line x1="16" y1="13" x2="8" y2="13" />
          <line x1="16" y1="17" x2="8" y2="17" />
          <polyline points="10 9 9 9 8 9" />
        </svg>
      ),
    },
    {
      name: 'Viva Preparation',
      path: activeProjectId ? `/projects/${activeProjectId}/viva` : '/viva',
      badge: 'Prep',
      icon: (
        <svg className="w-[18px] h-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
          <path d="M6 12v5c3 3 9 3 12 0v-5" />
        </svg>
      ),
    },
    {
      name: 'GitHub Analyzer',
      path: activeProjectId ? `/projects/${activeProjectId}/github-analyzer` : '/github-analyzer',
      badge: 'Repo',
      icon: (
        <svg className="w-[18px] h-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="16 18 22 12 16 6" />
          <polyline points="8 6 2 12 8 18" />
        </svg>
      ),
    },
    {
      name: 'Profile & Settings',
      path: '/profile',
      icon: (
        <svg className="w-[18px] h-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
          <circle cx="12" cy="7" r="4" />
        </svg>
      ),
    },
  ]

  const isCurrentPath = (path) => {
    if (path === '/dashboard') return location.pathname === '/dashboard'
    if (path === '/projects') return location.pathname === '/projects'
    return location.pathname.startsWith(path) || location.pathname === path
  }

  const displayName = user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'Student'
  const initials = displayName
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

  return (
    <div className="min-h-screen bg-[var(--pm-bg)] text-[var(--pm-text)] flex flex-col md:flex-row transition-colors duration-200">
      {/* Mobile Top Header */}
      <header className="md:hidden flex items-center justify-between px-4 py-3 bg-[var(--pm-rose)] border-b border-[var(--pm-rose-border)] sticky top-0 z-40">
        <Link to="/dashboard" className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-[var(--pm-primary)] flex items-center justify-center text-[#FAF7F6] font-heading font-bold text-xs tracking-tight">
            PM
          </div>
          <span className="font-heading font-bold text-base text-[var(--pm-text)]">
            ProjectMentor AI
          </span>
        </Link>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={toggleTheme}
            className="p-2 rounded-xl text-[var(--pm-text)] hover:bg-[var(--pm-rose-hover)] transition-colors cursor-pointer"
            title={isDark ? 'Switch to Porcelain theme' : 'Switch to Dark theme'}
            aria-label="Toggle theme"
          >
            {isDark ? (
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="5" />
                <line x1="12" y1="1" x2="12" y2="3" />
                <line x1="12" y1="21" x2="12" y2="23" />
                <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
                <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
                <line x1="1" y1="12" x2="3" y2="12" />
                <line x1="21" y1="12" x2="23" y2="12" />
                <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" />
                <line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
              </svg>
            ) : (
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
              </svg>
            )}
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            aria-label="Toggle navigation menu"
            aria-expanded={mobileMenuOpen}
            aria-controls="sidebar-navigation"
            className="p-2 rounded-xl text-[var(--pm-text)] hover:bg-[var(--pm-rose-hover)] transition-colors cursor-pointer"
          >
            <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              {mobileMenuOpen ? (
                <path d="M18 6L6 18M6 6l12 12" />
              ) : (
                <path d="M4 6h16M4 12h16M4 18h16" />
              )}
            </svg>
          </button>
        </div>
      </header>

      {/* Dusty Rose Sidebar Navigation (20% Surface) */}
      <aside
        id="sidebar-navigation"
        className={`${
          mobileMenuOpen ? 'flex' : 'hidden'
        } md:flex md:sticky md:top-0 md:h-screen w-full md:w-68 shrink-0 bg-[var(--pm-rose)] border-b md:border-b-0 md:border-r border-[var(--pm-rose-border)] flex-col justify-between p-4 sm:p-5 z-30 overflow-y-auto`}
      >
        <div className="space-y-6">
          {/* Brand Logo */}
          <Link to="/dashboard" className="hidden md:flex items-center gap-3 px-1.5 py-1">
            <div className="w-9 h-9 rounded-xl bg-[var(--pm-primary)] flex items-center justify-center text-[#FAF7F6] font-heading font-bold text-sm tracking-tight">
              PM
            </div>
            <div>
              <div className="font-heading font-bold text-[var(--pm-text)] text-base leading-tight">
                ProjectMentor
              </div>
              <div className="text-[11px] font-medium text-[var(--pm-text-muted)] mt-0.5 flex items-center gap-1.5">
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-[var(--pm-accent)]" />
                Academic AI Suite
              </div>
            </div>
          </Link>

          {/* Active Project Context Pill */}
          {activeProjectTitle && (
            <div className="rounded-xl bg-[var(--pm-card)] border border-[var(--pm-rose-border)] p-3.5 shadow-2xs">
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[var(--pm-accent)] shrink-0" />
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--pm-text-muted)]">
                  Active Workspace
                </span>
              </div>
              <p className="font-heading font-semibold text-xs text-[var(--pm-text)] truncate mt-1">
                {activeProjectTitle}
              </p>
            </div>
          )}

          {/* Navigation Links */}
          <nav className="space-y-1" aria-label="Primary navigation">
            {navItems.map((item) => {
              const active = isCurrentPath(item.path)
              return (
                <Link
                  key={item.name}
                  to={item.path}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`flex items-center justify-between px-3 py-2.5 rounded-xl text-[13px] font-medium transition-all duration-150 ${
                    active
                      ? 'bg-[var(--pm-primary)] text-[#FAF7F6] shadow-xs'
                      : 'text-[var(--pm-text)] hover:bg-[var(--pm-rose-hover)]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className={active ? 'text-[#FAF7F6]' : 'text-[var(--pm-text-muted)]'}>
                      {item.icon}
                    </span>
                    <span className="truncate">{item.name}</span>
                  </div>
                  {item.badge && (
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase tracking-wide shrink-0 ${
                        active
                          ? 'bg-[#FAF7F6]/15 text-[#FAF7F6] border border-[#FAF7F6]/25'
                          : 'pm-burgundy-pill'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </Link>
              )
            })}
          </nav>
        </div>

        {/* Footer Info & Logout */}
        <div className="pt-5 mt-6 border-t border-[var(--pm-rose-border)] space-y-3">
          {/* Appearance Toggle (Desktop) */}
          <div className="hidden md:flex items-center justify-between px-1.5 text-xs text-[var(--pm-text-muted)]">
            <span>Appearance</span>
            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--pm-card)] border border-[var(--pm-rose-border)] text-[var(--pm-text)] hover:bg-[var(--pm-hover)] text-[11px] font-medium transition-colors cursor-pointer"
            >
              {isDark ? 'Porcelain Mode' : 'Dark Mode'}
            </button>
          </div>

          {/* User Profile Card */}
          <div className="flex items-center justify-between gap-2.5 rounded-xl bg-[var(--pm-card)] border border-[var(--pm-rose-border)] p-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-[var(--pm-accent-soft)] border border-[var(--pm-accent-border)] text-[var(--pm-accent-ink)] flex items-center justify-center text-xs font-heading font-bold shrink-0">
                {initials}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[var(--pm-text)] truncate">
                  {displayName}
                </p>
                <p className="text-[11px] text-[var(--pm-text-muted)] truncate">{user?.email}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={logout}
              title="Sign Out"
              aria-label="Sign Out"
              className="p-1.5 rounded-lg text-[var(--pm-text-muted)] hover:text-[var(--pm-danger-text)] hover:bg-[var(--pm-danger-bg)] transition-colors cursor-pointer shrink-0"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                <polyline points="16 17 21 12 16 7" />
                <line x1="21" y1="12" x2="9" y2="12" />
              </svg>
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Canvas (70% Porcelain) */}
      <main className="flex-1 min-w-0 px-4 sm:px-6 lg:px-10 py-6 sm:py-8">
        <div className="max-w-7xl mx-auto">
          {children}
        </div>
      </main>
    </div>
  )
}
