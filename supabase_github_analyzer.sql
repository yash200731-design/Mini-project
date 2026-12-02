-- ====================================================================
-- ProjectMentor AI — GitHub Repository Analyzer & PDF Reports Migration
-- Run this script in your Supabase SQL Editor:
-- https://supabase.com/dashboard/project/_/sql
-- ====================================================================

-- 1. Create the github_analyses table (only if it does not already exist)
CREATE TABLE IF NOT EXISTS public.github_analyses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    project_id UUID REFERENCES public.projects(id) ON DELETE SET NULL,
    repo_url TEXT NOT NULL,
    repository_name TEXT NOT NULL,
    owner TEXT NOT NULL DEFAULT '',
    analysis_results JSONB NOT NULL,
    report_storage_path TEXT,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 2. Indexes for fast user history lookup
CREATE INDEX IF NOT EXISTS idx_github_analyses_user_id_created
    ON public.github_analyses(user_id, created_at DESC);

-- 3. Enable Row Level Security (RLS)
ALTER TABLE public.github_analyses ENABLE ROW LEVEL SECURITY;

-- 4. User-specific RLS policies (enforces strict ownership)
DROP POLICY IF EXISTS "Users can view own github analyses" ON public.github_analyses;
CREATE POLICY "Users can view own github analyses"
    ON public.github_analyses FOR SELECT
    TO authenticated
    USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own github analyses" ON public.github_analyses;
CREATE POLICY "Users can insert own github analyses"
    ON public.github_analyses FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own github analyses" ON public.github_analyses;
CREATE POLICY "Users can update own github analyses"
    ON public.github_analyses FOR UPDATE
    TO authenticated
    USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own github analyses" ON public.github_analyses;
CREATE POLICY "Users can delete own github analyses"
    ON public.github_analyses FOR DELETE
    TO authenticated
    USING (auth.uid() = user_id);

-- Service role policy for backend persistence
DROP POLICY IF EXISTS "Service role full access on github analyses" ON public.github_analyses;
CREATE POLICY "Service role full access on github analyses"
    ON public.github_analyses FOR ALL
    TO service_role
    USING (true)
    WITH CHECK (true);
