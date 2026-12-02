import { useState } from 'react'
import { Link } from 'react-router-dom'

export function AuthLayout({ title, subtitle, children, footer }) {
  return (
    <main className="min-h-screen bg-[var(--pm-bg)] text-[var(--pm-text)] flex flex-col justify-between p-4 sm:p-8">
      <div className="max-w-md w-full mx-auto flex items-center justify-between pt-1 pb-4">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--pm-text-muted)] hover:text-[var(--pm-text)] transition-colors"
        >
          <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M19 12H5M12 19l-7-7 7-7" />
          </svg>
          Back to home
        </Link>
        <span className="pm-burgundy-pill text-[11px] font-medium px-2.5 py-0.5 rounded-full">
          Academic Workspace
        </span>
      </div>

      <div className="w-full max-w-md mx-auto my-auto py-4">
        {/* Brand Header */}
        <div className="text-center mb-7">
          <Link
            to="/"
            className="inline-flex items-center gap-2.5 rounded-xl bg-[var(--pm-primary)] px-4 py-2.5 text-[#FAF7F6] shadow-xs"
          >
            <svg
              className="h-4 w-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
              <path d="M6 12v5c3 3 9 3 12 0v-5" />
            </svg>
            <span className="font-heading text-sm font-semibold tracking-tight">
              ProjectMentor AI
            </span>
          </Link>
          <h1 className="mt-5 font-heading text-2xl sm:text-3xl font-bold tracking-tight text-[var(--pm-text)]">
            {title}
          </h1>
          <p className="mt-2 text-sm text-[var(--pm-text-muted)]">{subtitle}</p>
        </div>

        {/* Auth Card */}
        <div className="pm-card p-6 sm:p-8">
          {children}
        </div>

        {footer && (
          <div className="mt-6 text-center text-sm text-[var(--pm-text-muted)]">{footer}</div>
        )}
      </div>

      <div className="text-center text-[11px] text-[var(--pm-text-muted)] pt-6">
        Protected by Supabase Authentication &amp; Row-Level Security
      </div>
    </main>
  )
}

export function PasswordInput({
  id,
  label,
  value,
  onChange,
  placeholder,
  autoComplete,
  disabled = false,
}) {
  const [visible, setVisible] = useState(false)

  return (
    <div>
      <label
        htmlFor={id}
        className="block text-xs font-semibold text-[var(--pm-text)] mb-1.5"
      >
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          autoComplete={autoComplete}
          disabled={disabled}
          className="pm-input w-full px-3.5 py-2.5 pr-11 text-sm disabled:opacity-60"
        />
        <button
          type="button"
          onClick={() => setVisible((prev) => !prev)}
          aria-label={visible ? `Hide ${label}` : `Show ${label}`}
          className="absolute inset-y-0 right-0 flex items-center px-3 text-[var(--pm-text-muted)] hover:text-[var(--pm-text)] cursor-pointer transition-colors"
        >
          {visible ? (
            <svg
              className="h-4 w-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
              <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
              <line x1="1" y1="1" x2="23" y2="23" />
            </svg>
          ) : (
            <svg
              className="h-4 w-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
          )}
        </button>
      </div>
    </div>
  )
}
