-- Audit stamping: prompt_version on llm_usage_logs (additive).
--
-- Every LLM call already logs model / tokens / latency / cost here; adding the
-- engine prompt version makes a stored evaluation fully reconstructable
-- (which prompt generation asked the question / scored the answer).
--
-- NOT load-bearing — unlike 20260804000003 (position ordering), this migration
-- has no deploy gate: the logger is fire-and-forget and retries without the
-- column when it does not exist yet (api/llm-logger.ts), so code and migration
-- can ship in either order.

ALTER TABLE public.llm_usage_logs
  ADD COLUMN IF NOT EXISTS prompt_version TEXT;
