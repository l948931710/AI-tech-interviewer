-- LOCAL SEED — applied only by the local Supabase stack (supabase start / db reset).
-- Concatenation of the repo's scripts/*.sql that the live project already has
-- applied but which never became migrations. NEVER push this file to the cloud
-- project (plain CREATE POLICY statements are not idempotent).


-- ============================================================
-- SOURCE: scripts/add-invite-tokens.sql
-- ============================================================
-- Supabase SQL Migration to add invite_tokens and access logging

-- 1. Create invite_tokens table
CREATE TABLE IF NOT EXISTS public.invite_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID REFERENCES public.interview_sessions(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL,         -- SHA-256 hash of the generated raw token
  expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
  
  is_used BOOLEAN DEFAULT FALSE,    -- Soft marker for initial use
  max_uses INT DEFAULT 1,           -- How many distinct times this can be used
  use_count INT DEFAULT 0,          -- Track total starts

  created_by UUID REFERENCES auth.users(id), -- HR user who generated it
  created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
  revoked BOOLEAN DEFAULT FALSE
);

-- Index for fast token lookups
CREATE INDEX IF NOT EXISTS invite_tokens_hash_idx ON public.invite_tokens(token_hash);
CREATE INDEX IF NOT EXISTS invite_tokens_session_idx ON public.invite_tokens(session_id);

-- 2. Create invite_access_logs table
CREATE TABLE IF NOT EXISTS public.invite_access_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  token_id UUID REFERENCES public.invite_tokens(id) ON DELETE SET NULL,
  session_id UUID REFERENCES public.interview_sessions(id) ON DELETE CASCADE,
  accessed_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
  ip TEXT,
  user_agent TEXT,
  status TEXT  -- SUCCESS / DENIED
);

-- Index for log lookups
CREATE INDEX IF NOT EXISTS invite_access_logs_session_idx ON public.invite_access_logs(session_id);

-- 3. RLS Policies

-- Enable RLS
ALTER TABLE public.invite_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invite_access_logs ENABLE ROW LEVEL SECURITY;

-- invite_tokens: HR users can select tokens for their sessions, and insert tokens for their sessions
CREATE POLICY "Users can create tokens for their sessions"
ON public.invite_tokens FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.interview_sessions 
    WHERE id = session_id AND created_by = auth.uid()
  )
);

CREATE POLICY "Users can view tokens for their sessions"
ON public.invite_tokens FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.interview_sessions 
    WHERE id = session_id AND created_by = auth.uid()
  )
);

-- Note: edge APIs using SUPABASE_SERVICE_ROLE_KEY bypass RLS to read tokens and write to access logs


-- ============================================================
-- SOURCE: scripts/add-claim-invite-token-rpc.sql
-- ============================================================
-- M1 Fix: Atomic token claim function
-- Combines the "check use_count < max_uses" and "increment use_count" into a single SQL statement.
-- This eliminates the TOCTOU race where two concurrent requests can both read use_count=0
-- and both set use_count=1, bypassing the max_uses limit.
--
-- Usage: SELECT * FROM claim_invite_token('abc123hash', 'session-uuid');
-- Returns: the token row if successfully claimed, empty result if token is invalid/exhausted.

CREATE OR REPLACE FUNCTION public.claim_invite_token(
  p_token_hash TEXT,
  p_session_id UUID
)
RETURNS TABLE (
  token_id UUID,
  old_use_count INT,
  new_use_count INT
)
LANGUAGE plpgsql
SECURITY DEFINER  -- Runs with table owner privileges (bypasses RLS)
AS $$
BEGIN
  RETURN QUERY
  UPDATE public.invite_tokens
  SET
    is_used = TRUE,
    use_count = use_count + 1
  WHERE
    token_hash = p_token_hash
    AND session_id = p_session_id
    AND use_count < max_uses
    AND revoked = FALSE
    AND expires_at > now()
  RETURNING
    id AS token_id,
    use_count - 1 AS old_use_count,  -- What it was before this update
    use_count AS new_use_count;       -- What it is now
END;
$$;

-- Grant execute permission to authenticated users and service role
GRANT EXECUTE ON FUNCTION public.claim_invite_token(TEXT, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_invite_token(TEXT, UUID) TO service_role;


-- ============================================================
-- SOURCE: scripts/add-llm-usage-logs.sql
-- ============================================================
-- =============================================================================
-- LLM Usage Logging — Schema Migration
-- =============================================================================
-- Run in Supabase SQL Editor.
-- Creates the llm_usage_logs table, adds denormalized counters to
-- interview_sessions, and installs a trigger to keep them in sync.
-- =============================================================================

-- 1. Create llm_usage_logs table
CREATE TABLE IF NOT EXISTS public.llm_usage_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.interview_sessions(id) ON DELETE CASCADE,
  transcript_id UUID NULL REFERENCES public.session_transcripts(id) ON DELETE SET NULL,
  request_id UUID NULL,

  -- Call metadata
  endpoint TEXT NOT NULL,
  provider TEXT NOT NULL DEFAULT 'google',
  model TEXT NOT NULL,
  billing_mode TEXT NOT NULL DEFAULT 'text',

  -- Token usage (from Gemini usageMetadata)
  prompt_tokens INT NULL,
  completion_tokens INT NULL,
  total_tokens INT NULL,

  -- Performance & cost
  latency_ms INT NULL,
  estimated_cost NUMERIC(12,6) NULL,

  -- Status
  success BOOLEAN NOT NULL DEFAULT TRUE,
  error_code TEXT NULL,

  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  -- Constraints
  CONSTRAINT chk_endpoint CHECK (endpoint IN ('start', 'next-step', 'generate-report', 'tts-stream')),
  CONSTRAINT chk_billing_mode CHECK (billing_mode IN ('text', 'tts_audio', 'approx_tts'))
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_llm_usage_logs_session_id ON public.llm_usage_logs(session_id);
CREATE INDEX IF NOT EXISTS idx_llm_usage_logs_request_id ON public.llm_usage_logs(request_id);
CREATE INDEX IF NOT EXISTS idx_llm_usage_logs_created_at ON public.llm_usage_logs(created_at);
CREATE INDEX IF NOT EXISTS idx_llm_usage_logs_endpoint ON public.llm_usage_logs(endpoint);

-- RLS: server-side writes only (service_role bypasses RLS)
ALTER TABLE public.llm_usage_logs ENABLE ROW LEVEL SECURITY;

-- HR can read logs for sessions they own (for dashboard cost display)
CREATE POLICY "HR can read own session logs"
  ON public.llm_usage_logs
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.interview_sessions
      WHERE id = session_id AND created_by = auth.uid()
    )
  );

-- 2. Add denormalized counters to interview_sessions
ALTER TABLE public.interview_sessions
  ADD COLUMN IF NOT EXISTS llm_call_count INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_token_usage INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS estimated_total_cost NUMERIC(12,6) NOT NULL DEFAULT 0;

-- 3. Trigger function: auto-increment session counters on log INSERT
CREATE OR REPLACE FUNCTION public.fn_update_session_llm_counters()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  UPDATE public.interview_sessions
  SET
    llm_call_count = llm_call_count + 1,
    total_token_usage = total_token_usage + COALESCE(NEW.total_tokens, 0),
    estimated_total_cost = estimated_total_cost + COALESCE(NEW.estimated_cost, 0)
  WHERE id = NEW.session_id;
  RETURN NEW;
END;
$$;

-- Attach trigger
DROP TRIGGER IF EXISTS trg_update_session_llm_counters ON public.llm_usage_logs;
CREATE TRIGGER trg_update_session_llm_counters
  AFTER INSERT ON public.llm_usage_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_update_session_llm_counters();


-- ============================================================
-- SOURCE: scripts/add-segment-index.sql
-- ============================================================
-- Add segment_index column to llm_usage_logs if it doesn't exist
ALTER TABLE public.llm_usage_logs ADD COLUMN IF NOT EXISTS segment_index INTEGER DEFAULT NULL;


-- ============================================================
-- SOURCE: scripts/supabase-rls.sql
-- ============================================================
-- =============================================================================
-- M4 Fix: Tightened Row-Level Security (RLS) Policies
-- =============================================================================
-- Run this script in the Supabase SQL Editor AFTER dropping the old permissive policies.
--
-- Changes from original:
-- 1. HR SELECT scoped to created_by = auth.uid() (was USING (true))
-- 2. HR UPDATE scoped to created_by = auth.uid() (was USING (true))
-- 3. HR DELETE scoped to created_by = auth.uid() (was USING (true))
-- 4. No anon policies — all candidate access goes through server-side
--    endpoints using SUPABASE_SERVICE_ROLE_KEY (bypasses RLS)
-- =============================================================================

-- =====================
-- interview_sessions
-- =====================

-- Drop old permissive policies
DROP POLICY IF EXISTS "Authenticated users can read sessions" ON interview_sessions;
DROP POLICY IF EXISTS "Authenticated users can insert sessions" ON interview_sessions;
DROP POLICY IF EXISTS "Authenticated users can update sessions" ON interview_sessions;
DROP POLICY IF EXISTS "Authenticated users can delete sessions" ON interview_sessions;

-- HR can only read sessions they created
CREATE POLICY "HR can read own sessions"
  ON interview_sessions
  FOR SELECT
  TO authenticated
  USING (created_by = auth.uid());

-- HR can insert sessions (created_by is set on insert)
CREATE POLICY "HR can insert sessions"
  ON interview_sessions
  FOR INSERT
  TO authenticated
  WITH CHECK (created_by = auth.uid());

-- HR can only update their own sessions
CREATE POLICY "HR can update own sessions"
  ON interview_sessions
  FOR UPDATE
  TO authenticated
  USING (created_by = auth.uid())
  WITH CHECK (created_by = auth.uid());

-- HR can only delete their own sessions
CREATE POLICY "HR can delete own sessions"
  ON interview_sessions
  FOR DELETE
  TO authenticated
  USING (created_by = auth.uid());

-- =====================
-- session_claims
-- =====================

-- Drop old permissive policies
DROP POLICY IF EXISTS "Authenticated users can read claims" ON session_claims;
DROP POLICY IF EXISTS "Authenticated users can insert claims" ON session_claims;

-- HR can only read claims for sessions they own
CREATE POLICY "HR can read own session claims"
  ON session_claims
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM interview_sessions
      WHERE id = session_id AND created_by = auth.uid()
    )
  );

-- HR can insert claims for sessions they own
CREATE POLICY "HR can insert own session claims"
  ON session_claims
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM interview_sessions
      WHERE id = session_id AND created_by = auth.uid()
    )
  );

-- =====================
-- session_transcripts
-- =====================

-- Drop old permissive policies
DROP POLICY IF EXISTS "Authenticated users can read transcripts" ON session_transcripts;
DROP POLICY IF EXISTS "Authenticated users can insert transcripts" ON session_transcripts;
DROP POLICY IF EXISTS "Authenticated users can delete transcripts" ON session_transcripts;

-- HR can only read transcripts for sessions they own
CREATE POLICY "HR can read own session transcripts"
  ON session_transcripts
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM interview_sessions
      WHERE id = session_id AND created_by = auth.uid()
    )
  );

-- HR can insert transcripts for sessions they own
CREATE POLICY "HR can insert own session transcripts"
  ON session_transcripts
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM interview_sessions
      WHERE id = session_id AND created_by = auth.uid()
    )
  );

-- HR can delete transcripts for sessions they own
CREATE POLICY "HR can delete own session transcripts"
  ON session_transcripts
  FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM interview_sessions
      WHERE id = session_id AND created_by = auth.uid()
    )
  );

-- =============================================================================
-- NOTE: All candidate-facing API endpoints (start, next-step, load-session,
-- update-status, tts-stream) use SUPABASE_SERVICE_ROLE_KEY which bypasses RLS.
-- This is intentional — candidate access is authenticated via invite tokens
-- in verifyAuth(), not via Supabase auth.
-- =============================================================================


-- ============================================================
-- SOURCE: scripts/schema-updates.sql
-- ============================================================
ALTER TABLE interview_sessions ADD COLUMN IF NOT EXISTS started_at timestamp with time zone;


-- ============================================================
-- LOCAL ADDITION: the cloud project had RLS enabled via the dashboard;
-- a fresh local database must enable it explicitly or the policies
-- above are not enforced.
-- ============================================================
ALTER TABLE public.interview_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.session_claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.session_transcripts ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- LOCAL ADDITION: grants. Dashboard-created tables on the cloud project get
-- Supabase's default privileges automatically; tables created by raw local
-- migrations do not. RLS still gates anon/authenticated; service_role bypasses.
-- ============================================================
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL ROUTINES IN SCHEMA public TO anon, authenticated, service_role;

-- ============================================================
-- LOCAL ADDITION: login-free local mode. The loginless browser uses the anon
-- key for HR dashboard reads and session creation, so anon needs full access
-- LOCALLY. Names are deliberately local_dev_* — these must never reach the
-- cloud project (see file header).
-- ============================================================
CREATE POLICY local_dev_anon_all_interview_sessions ON public.interview_sessions
  FOR ALL TO anon USING (true) WITH CHECK (true);
CREATE POLICY local_dev_anon_all_session_claims ON public.session_claims
  FOR ALL TO anon USING (true) WITH CHECK (true);
CREATE POLICY local_dev_anon_all_session_transcripts ON public.session_transcripts
  FOR ALL TO anon USING (true) WITH CHECK (true);
