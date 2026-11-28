-- ====================================================================
-- ProjectMentor AI — Step 7 & Step 8: Vector Database & RAG Migration
-- Run this script in your Supabase SQL Editor:
-- https://supabase.com/dashboard/project/_/sql
-- ====================================================================

-- 1. Enable pgvector extension (if not already enabled)
CREATE EXTENSION IF NOT EXISTS vector;

-- 2. Create the document_chunks table
CREATE TABLE IF NOT EXISTS public.document_chunks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id UUID NOT NULL REFERENCES public.documents(id) ON DELETE CASCADE,
    project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    chunk_index INTEGER NOT NULL,
    content TEXT NOT NULL,
    embedding vector(768),
    page_number INTEGER,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 3. Create high-performance indexes
CREATE INDEX IF NOT EXISTS idx_document_chunks_document_id 
    ON public.document_chunks(document_id);

CREATE INDEX IF NOT EXISTS idx_document_chunks_project_id 
    ON public.document_chunks(project_id);

CREATE INDEX IF NOT EXISTS idx_document_chunks_user_id 
    ON public.document_chunks(user_id);

-- HNSW Vector index for fast cosine distance similarity search
CREATE INDEX IF NOT EXISTS idx_document_chunks_embedding 
    ON public.document_chunks 
    USING hnsw (embedding vector_cosine_ops);

-- 4. Enable Row Level Security (RLS) on document_chunks
ALTER TABLE public.document_chunks ENABLE ROW LEVEL SECURITY;

-- 5. RLS Policies for document_chunks (Enforces strict user isolation)
DROP POLICY IF EXISTS "Users can view own document chunks" ON public.document_chunks;
CREATE POLICY "Users can view own document chunks"
    ON public.document_chunks FOR SELECT
    TO authenticated
    USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own document chunks" ON public.document_chunks;
CREATE POLICY "Users can insert own document chunks"
    ON public.document_chunks FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own document chunks" ON public.document_chunks;
CREATE POLICY "Users can update own document chunks"
    ON public.document_chunks FOR UPDATE
    TO authenticated
    USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own document chunks" ON public.document_chunks;
CREATE POLICY "Users can delete own document chunks"
    ON public.document_chunks FOR DELETE
    TO authenticated
    USING (auth.uid() = user_id);

-- Service role bypass policy for backend background indexing
DROP POLICY IF EXISTS "Service role full access on document chunks" ON public.document_chunks;
CREATE POLICY "Service role full access on document chunks"
    ON public.document_chunks FOR ALL
    TO service_role
    USING (true)
    WITH CHECK (true);

-- 6. Ensure RLS policies on existing chats and messages tables
ALTER TABLE public.chats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own chats" ON public.chats;
CREATE POLICY "Users can view own chats"
    ON public.chats FOR SELECT
    TO authenticated
    USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own chats" ON public.chats;
CREATE POLICY "Users can insert own chats"
    ON public.chats FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own chats" ON public.chats;
CREATE POLICY "Users can update own chats"
    ON public.chats FOR UPDATE
    TO authenticated
    USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own chats" ON public.chats;
CREATE POLICY "Users can delete own chats"
    ON public.chats FOR DELETE
    TO authenticated
    USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Service role full access on chats" ON public.chats;
CREATE POLICY "Service role full access on chats"
    ON public.chats FOR ALL
    TO service_role
    USING (true)
    WITH CHECK (true);

DROP POLICY IF EXISTS "Users can view own messages" ON public.messages;
CREATE POLICY "Users can view own messages"
    ON public.messages FOR SELECT
    TO authenticated
    USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own messages" ON public.messages;
CREATE POLICY "Users can insert own messages"
    ON public.messages FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own messages" ON public.messages;
CREATE POLICY "Users can delete own messages"
    ON public.messages FOR DELETE
    TO authenticated
    USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Service role full access on messages" ON public.messages;
CREATE POLICY "Service role full access on messages"
    ON public.messages FOR ALL
    TO service_role
    USING (true)
    WITH CHECK (true);

-- 7. Vector Similarity Search Function (used by the RAG pipeline)
CREATE OR REPLACE FUNCTION match_document_chunks(
    query_embedding vector(768),
    match_count int DEFAULT 5,
    filter_project_id uuid DEFAULT NULL,
    filter_user_id uuid DEFAULT NULL,
    similarity_threshold float DEFAULT 0.0
)
RETURNS TABLE (
    id uuid,
    document_id uuid,
    project_id uuid,
    user_id uuid,
    chunk_index int,
    content text,
    page_number int,
    similarity float
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
    RETURN QUERY
    SELECT
        dc.id,
        dc.document_id,
        dc.project_id,
        dc.user_id,
        dc.chunk_index,
        dc.content,
        dc.page_number,
        (1 - (dc.embedding <=> query_embedding))::float AS similarity
    FROM public.document_chunks dc
    WHERE
        (filter_project_id IS NULL OR dc.project_id = filter_project_id)
        AND (filter_user_id IS NULL OR dc.user_id = filter_user_id)
        AND (1 - (dc.embedding <=> query_embedding)) >= similarity_threshold
    ORDER BY dc.embedding <=> query_embedding ASC
    LIMIT match_count;
END;
$$;

-- Grant execution permissions
GRANT EXECUTE ON FUNCTION match_document_chunks TO authenticated, service_role, anon;
