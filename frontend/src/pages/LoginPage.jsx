import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { AuthLayout, PasswordInput } from '../components/AuthLayout'
import { useAuth } from '../context/useAuth'

export default function LoginPage() {
  const { user, session, login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errorMessage, setErrorMessage] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const redirectTo = location.state?.from?.pathname || '/dashboard'

  // Redirect already authenticated students directly to the dashboard
  if (session && user) {
    return <Navigate to={redirectTo} replace />
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setErrorMessage('')

    const trimmedEmail = email.trim()
    if (!trimmedEmail || !password) {
      setErrorMessage('Please enter both your email and password.')
      return
    }

    setSubmitting(true)
    try {
      const { error } = await login({
        email: trimmedEmail,
        password,
      })

      if (error) {
        setErrorMessage(error.message || 'Invalid email or password.')
        return
      }

      navigate(redirectTo, { replace: true })
    } catch {
      setErrorMessage('An unexpected error occurred while signing in.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthLayout
      title="Welcome back"
      subtitle="Sign in to access your ProjectMentor AI workspace."
      footer={
        <>
          Don&apos;t have an account?{' '}
          <Link
            to="/register"
            className="font-semibold text-[var(--pm-primary)] hover:underline underline-offset-4"
          >
            Create one
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {errorMessage && (
          <div
            role="alert"
            className="rounded-xl border border-[#EED5D5] bg-[#FDF2F2] px-4 py-3 text-sm text-[#8B3A3A]"
          >
            {errorMessage}
          </div>
        )}

        <div>
          <label
            htmlFor="login-email"
            className="block text-xs font-semibold text-[var(--pm-text)] mb-1.5"
          >
            Email Address
          </label>
          <input
            id="login-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@college.edu"
            autoComplete="email"
            disabled={submitting}
            className="pm-input w-full px-3.5 py-2.5 text-sm disabled:opacity-60"
          />
        </div>

        <PasswordInput
          id="login-password"
          label="Password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Enter your password"
          autoComplete="current-password"
          disabled={submitting}
        />

        <button
          type="submit"
          disabled={submitting}
          className="pm-btn-primary w-full flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold disabled:opacity-60 cursor-pointer mt-2"
        >
          {submitting && (
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#FAF9F6] border-t-transparent" />
          )}
          {submitting ? 'Signing in...' : 'Sign In'}
        </button>
      </form>
    </AuthLayout>
  )
}
