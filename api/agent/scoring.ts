import type { InterviewMode } from '../../src/agent/types';

/**
 * Deterministic report scoring + anchored rubric (helper module, no default
 * export — not a Vercel route).
 *
 * The evaluator LLM scores each dimension 1-10 against the anchored rubric
 * below; the FINAL overallScore is then recomputed here as an explicit
 * weighted mean so it is reproducible and explainable — the LLM's holistic
 * number is only a fallback when no per-claim scores exist.
 *
 * RUBRIC_VERSION is stamped into report.meta; bump it whenever the rubric
 * text, dimension weights, or the formula change.
 */

export const RUBRIC_VERSION = '2026-08-05.1';

export type ScoreDimension = 'relevance' | 'specificity' | 'technicalDepth' | 'ownership' | 'evidence' | 'clarity';

/** Per-mode dimension weights. Each row MUST sum to exactly 1.0 (unit-tested). */
export const DIMENSION_WEIGHTS: Record<InterviewMode, Record<ScoreDimension, number>> = {
  deep_dive: { technicalDepth: 0.25, evidence: 0.25, specificity: 0.15, ownership: 0.15, relevance: 0.10, clarity: 0.10 },
  ml_breadth: { technicalDepth: 0.35, evidence: 0.20, specificity: 0.15, relevance: 0.10, ownership: 0.10, clarity: 0.10 },
  behavioral: { ownership: 0.25, specificity: 0.20, evidence: 0.20, clarity: 0.15, relevance: 0.10, technicalDepth: 0.10 },
  mlsd: { technicalDepth: 0.30, evidence: 0.25, specificity: 0.15, relevance: 0.10, ownership: 0.10, clarity: 0.10 },
};

/**
 * Anchored rubric block for the report system prompt. One shared 5-band
 * ladder on the existing 1-10 scale plus a per-dimension lens, so a score is
 * a band judgment against written criteria rather than a vibe.
 */
export function buildAnchoredRubric(): string {
  return `ANCHORED SCORING RUBRIC — every dimension score MUST be justified against this ladder (same bands for all dimensions, read through each dimension's lens):
- 1-2 (absent): cannot explain the core concept or dodges it; no first-hand signal.
- 3-4 (surface): names concepts or outcomes but cannot apply or explain how/why; statements a non-participant could make.
- 5-6 (competent): explains a working approach correctly with some concrete detail; thin on trade-offs, failure modes, or quantification.
- 7-8 (strong): discusses trade-offs, failure handling, and scale with specific first-hand detail and credible numbers.
- 9-10 (exceptional): mature end-to-end reasoning, quantified evidence, edge cases, and self-aware limitations.

Dimension lenses: relevance = how directly answers address what was asked; specificity = concrete names/numbers/steps vs. generalities; technicalDepth = mechanism-level understanding and trade-off reasoning; ownership = clear personal contribution vs. team attribution; evidence = verifiable facts, metrics, and methodology; clarity = structured, followable communication.`;
}

export interface ComputedScore {
  score: number;
  formula: string;
}

/**
 * Deterministic overall score: per-claim weighted dimension mean (0-10, using
 * the mode's weights) scaled to 0-100, aggregated across claims weighted by
 * each claim's rankingSignals.interviewValue (clamped [1,10], default 5).
 *
 * Returns null when no scoreable claim evaluations exist — callers keep the
 * LLM's holistic number in that case (legacy failure behavior preserved).
 * Zeroed-out claims (all-non-answer post-processing) participate with score 0
 * and full claim weight, dragging the overall score down by design.
 */
export function computeOverallScore(
  claimEvaluations: Array<{ claimId?: string; claimText?: string; scores?: Record<string, unknown> }> | undefined | null,
  claims: Array<{ id?: string; claim?: string; rankingSignals?: { interviewValue?: unknown } }>,
  mode: InterviewMode
): ComputedScore | null {
  const weights = DIMENSION_WEIGHTS[mode] || DIMENSION_WEIGHTS.deep_dive;
  const evals = (claimEvaluations || []).filter(e => e && e.scores && typeof e.scores === 'object');
  if (evals.length === 0) return null;

  let numerator = 0;
  let denominator = 0;
  let counted = 0;

  for (const ev of evals) {
    let claimScore = 0;
    let hasFiniteDim = false;
    for (const [dim, w] of Object.entries(weights)) {
      const v = Number((ev.scores as Record<string, unknown>)[dim]);
      if (Number.isFinite(v)) {
        claimScore += Math.max(0, Math.min(10, v)) * w;
        hasFiniteDim = true;
      }
    }
    if (!hasFiniteDim) continue;

    const src =
      (ev.claimId ? claims.find(c => c.id === ev.claimId) : undefined) ||
      claims.find(c => c.claim === ev.claimText);
    const ivRaw = Number(src?.rankingSignals?.interviewValue);
    const claimWeight = Number.isFinite(ivRaw) && ivRaw > 0 ? Math.max(1, Math.min(10, ivRaw)) : 5;

    numerator += claimScore * 10 * claimWeight; // claimScore 0-10 → 0-100
    denominator += claimWeight;
    counted++;
  }

  if (denominator === 0) return null;

  const score = Math.round(numerator / denominator);
  const formula =
    `weighted mean over ${counted}/${claims.length} claims; dimension weights (${mode}): ` +
    Object.entries(weights).map(([k, v]) => `${k} ${Math.round(v * 100)}%`).join(', ') +
    `; claim weight = rankingSignals.interviewValue clamped [1,10], default 5`;

  return { score, formula };
}
