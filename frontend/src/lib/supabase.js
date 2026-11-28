import { createClient } from '@supabase/supabase-js'

// Read public Supabase configuration from frontend/.env (Vite exposes only VITE_* variables)
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim() || ''
const supabasePublishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() || ''

/**
 * Returns whether the required frontend Supabase environment variables are present.
 * Never returns the actual credential values.
 */
export function getSupabaseConfigStatus() {
  return {
    urlLoaded: Boolean(supabaseUrl),
    keyLoaded: Boolean(supabasePublishableKey),
  }
}

/**
 * Safely initializes the Supabase client so missing env vars produce a clear warning
 * instead of crashing the entire React application on load.
 */
function initializeSupabaseClient() {
  if (!supabaseUrl || !supabasePublishableKey) {
    console.error(
      'Supabase configuration is incomplete. Check VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in frontend/.env.'
    )
    return null
  }

  try {
    return createClient(supabaseUrl, supabasePublishableKey)
  } catch (error) {
    console.error('Failed to initialize Supabase client:', error.message)
    return null
  }
}

export const supabase = initializeSupabaseClient()

/**
 * Runs a safe, read-only Supabase connection test without inserting or modifying any data.
 * Verifies:
 * 1. VITE_SUPABASE_URL is loaded
 * 2. VITE_SUPABASE_PUBLISHABLE_KEY is loaded
 * 3. Supabase client initialized
 * 4. A read-only query against the `profiles` table executes cleanly under RLS
 */
export async function testSupabaseConnection() {
  const { urlLoaded, keyLoaded } = getSupabaseConfigStatus()
  const clientInitialized = Boolean(supabase)

  if (!urlLoaded || !keyLoaded || !clientInitialized) {
    return {
      ok: false,
      checks: {
        urlLoaded,
        keyLoaded,
        clientInitialized,
        querySucceeded: false,
      },
      message: 'Supabase client is not configured. Check frontend/.env.',
      rowCount: null,
    }
  }

  try {
    // Safe read-only query against `profiles` (does not insert or modify records).
    // With RLS enabled and no user signed in, Supabase returns 0 rows cleanly if connected.
    const { data, error } = await supabase.from('profiles').select('id').limit(1)

    if (error) {
      return {
        ok: false,
        checks: {
          urlLoaded,
          keyLoaded,
          clientInitialized,
          querySucceeded: false,
        },
        message: `Query error: ${error.message}`,
        rowCount: null,
      }
    }

    return {
      ok: true,
      checks: {
        urlLoaded,
        keyLoaded,
        clientInitialized,
        querySucceeded: true,
      },
      message: 'Connected to Supabase successfully (RLS-protected read query executed).',
      rowCount: Array.isArray(data) ? data.length : 0,
    }
  } catch (err) {
    return {
      ok: false,
      checks: {
        urlLoaded,
        keyLoaded,
        clientInitialized,
        querySucceeded: false,
      },
      message: `Unexpected connection error: ${err instanceof Error ? err.message : String(err)}`,
      rowCount: null,
    }
  }
}