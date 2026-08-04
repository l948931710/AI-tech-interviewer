-- Interview modes + per-session configuration (additive, backward compatible).
--
-- Rollout order (deploy gate): apply this migration BEFORE deploying code that
-- writes `mode`/`interview_config`/`position`. The read path has a legacy-order
-- fallback and keeps working either way, but session creation with the new
-- columns requires them to exist.
--
-- Legacy compatibility:
--  * Existing rows get mode='deep_dive', interview_config='{}', position=0 —
--    all code paths treat those defaults as exactly today's behavior.
--  * position=0 is also written for NEW deep_dive sessions, so deep_dive
--    ordering stays byte-identical (experience_name ASC NULLS LAST, id ASC
--    as the tiebreak). Only ml_breadth / behavioral / mlsd sessions write
--    position 1..N to pin the planner's stage/topic order.

ALTER TABLE public.interview_sessions
  ADD COLUMN IF NOT EXISTS mode text NOT NULL DEFAULT 'deep_dive',
  ADD COLUMN IF NOT EXISTS interview_config jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.session_claims
  ADD COLUMN IF NOT EXISTS position integer NOT NULL DEFAULT 0;
