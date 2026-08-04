-- Base tables bootstrap — for the LOCAL Supabase stack (supabase start).
--
-- The live project's base tables were created in the dashboard and never
-- landed in this repo (see docs/DB-HARDENING-NOTES.md). This migration
-- reconstructs the three core tables from the columns the code actually
-- reads/writes, so a fresh local stack can run the full interview engine.
--
-- CLOUD SAFETY: every statement is CREATE TABLE IF NOT EXISTS — applying this
-- against the live project (where the tables already exist) is a strict no-op.
-- It is timestamped BEFORE the existing migrations because
-- 20260708000002_transcript_idempotency.sql references session_transcripts
-- unconditionally and must run after the table exists on a fresh database.
--
-- NOTE (local vs cloud drift): column types below are inferred from code use
-- and in-repo FK evidence (interview_sessions.id / session_transcripts.id are
-- UUID per scripts/add-llm-usage-logs.sql). session_claims.id's live type is
-- unverifiable from the repo; locally it is uuid. New-mode claim ordering does
-- not depend on id ordering (session_claims.position pins it), so this drift
-- is harmless.

CREATE TABLE IF NOT EXISTS public.interview_sessions (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  status           TEXT NOT NULL DEFAULT 'PENDING',
  phase            TEXT,
  jd_text          TEXT,
  job_role_context TEXT,
  candidate_info   JSONB,
  report           JSONB,
  created_by       UUID REFERENCES auth.users(id),
  first_question   TEXT,
  started_at       TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.session_claims (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id      UUID REFERENCES public.interview_sessions(id) ON DELETE CASCADE,
  topic           TEXT,
  claim           TEXT,
  experience_name TEXT,
  source_bullet   TEXT,
  claim_type      TEXT,
  must_verify     JSONB,
  nice_to_have    JSONB,
  evidence_hints  JSONB,
  ranking_signals JSONB,
  rationale       TEXT
);

CREATE INDEX IF NOT EXISTS session_claims_session_idx ON public.session_claims(session_id);

CREATE TABLE IF NOT EXISTS public.session_transcripts (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id      UUID REFERENCES public.interview_sessions(id) ON DELETE CASCADE,
  request_id      TEXT,
  question_id     TEXT,
  "timestamp"     TIMESTAMPTZ NOT NULL DEFAULT now(),
  question        TEXT,
  answer          TEXT,
  claim_id        TEXT,
  claim_text      TEXT,
  experience_name TEXT,
  turn_type       TEXT,
  answer_status   TEXT,
  decision        TEXT,
  covered_points  JSONB,
  missing_points  JSONB,
  next_question   TEXT
);

CREATE INDEX IF NOT EXISTS session_transcripts_session_idx ON public.session_transcripts(session_id);
