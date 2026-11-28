import { useEffect, useState } from 'react'
import { apiClient } from '../lib/api'
import { supabase } from '../lib/supabase'
import { AuthContext } from './useAuth'

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [session, setSession] = useState(null)
  const [loading, setLoading] = useState(Boolean(supabase))

  useEffect(() => {
    if (!supabase) {
      return undefined
    }

    let isMounted = true

    // 1. Load any existing persisted session on initial page load / refresh
    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!isMounted) return
        if (error) {
          console.error('Error loading Supabase session:', error.message)
        }
        const initialSession = data?.session ?? null
        setSession(initialSession)
        setUser(initialSession?.user ?? null)
        setLoading(false)
      })
      .catch(() => {
        if (!isMounted) return
        setLoading(false)
      })

    // 2. Listen for auth state changes (login, logout, token refresh)
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!isMounted) return
      setSession(nextSession)
      setUser(nextSession?.user ?? null)
      setLoading(false)
    })

    // Clean up listener on unmount to avoid duplicate listeners and memory leaks
    return () => {
      isMounted = false
      subscription.unsubscribe()
    }
  }, [])

  /**
   * Register a new student using Supabase Auth and attach full_name metadata
   * so the database trigger automatically populates public.profiles.
   */
  async function register({ fullName, email, password }) {
    if (!supabase) {
      return {
        data: null,
        error: new Error('Supabase client is not configured.'),
        needsEmailConfirmation: false,
      }
    }

    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: {
          full_name: fullName.trim(),
        },
      },
    })

    if (error) {
      return { data: null, error, needsEmailConfirmation: false }
    }

    // When email confirmation is enabled, Supabase returns empty identities for duplicate emails
    if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      return {
        data: null,
        error: new Error('An account with this email already exists. Please sign in instead.'),
        needsEmailConfirmation: false,
      }
    }

    const needsEmailConfirmation = Boolean(data?.user && !data?.session)
    return { data, error: null, needsEmailConfirmation }
  }

  /**
   * Sign in an existing student with email and password.
   */
  async function login({ email, password }) {
    if (!supabase) {
      return {
        data: null,
        error: new Error('Supabase client is not configured.'),
      }
    }

    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    })

    return { data, error }
  }

  /**
   * Terminate both the server-side Supabase session (via FastAPI) and
   * the local browser session (via supabase.auth.signOut).
   */
  async function logout() {
    if (!supabase) {
      setSession(null)
      setUser(null)
      return
    }

    const currentToken = session?.access_token
    if (currentToken) {
      try {
        await apiClient.post(
          '/api/auth/logout',
          {},
          {
            headers: {
              Authorization: `Bearer ${currentToken}`,
            },
          }
        )
      } catch {
        // Proceed to local signOut even if the token was already expired or backend is offline
      }
    }

    await supabase.auth.signOut()
    setSession(null)
    setUser(null)
  }

  const value = {
    user,
    session,
    loading,
    register,
    login,
    logout,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
