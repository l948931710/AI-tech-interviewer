import { describe, it, expect } from 'vitest';
import { DIMENSION_WEIGHTS, computeOverallScore, buildAnchoredRubric, RUBRIC_VERSION } from '../../api/agent/scoring';

const DIMS = ['relevance', 'specificity', 'technicalDepth', 'ownership', 'evidence', 'clarity'] as const;

function scores(v: number): Record<string, number> {
  return Object.fromEntries(DIMS.map(d => [d, v]));
}

describe('DIMENSION_WEIGHTS', () => {
  it('every mode row sums to exactly 1.0 over exactly the six dimensions', () => {
    for (const [mode, row] of Object.entries(DIMENSION_WEIGHTS)) {
      const keys = Object.keys(row).sort();
      expect(keys, mode).toEqual([...DIMS].sort());
      const sum = Object.values(row).reduce((a, b) => a + b, 0);
      expect(Math.abs(sum - 1)).toBeLessThan(1e-9);
    }
  });
});

describe('computeOverallScore', () => {
  it('uniform scores map straight to the 0-100 scale (weights sum to 1)', () => {
    const r = computeOverallScore(
      [{ claimId: 'a', scores: scores(8) }],
      [{ id: 'a', rankingSignals: { interviewValue: 7 } }],
      'deep_dive'
    );
    expect(r!.score).toBe(80);
  });

  it('hand-computed weighted case (deep_dive)', () => {
    // depth 10*.25 + evidence 4*.25 + specificity 6*.15 + ownership 8*.15 + relevance 10*.10 + clarity 2*.10
    // = 2.5 + 1.0 + 0.9 + 1.2 + 1.0 + 0.2 = 6.8 → 68
    const r = computeOverallScore(
      [{ claimId: 'a', scores: { technicalDepth: 10, evidence: 4, specificity: 6, ownership: 8, relevance: 10, clarity: 2 } }],
      [{ id: 'a', rankingSignals: { interviewValue: 5 } }],
      'deep_dive'
    );
    expect(r!.score).toBe(68);
  });

  it('claim weighting: high-interviewValue claims dominate', () => {
    const r = computeOverallScore(
      [
        { claimId: 'a', scores: scores(10) }, // iv 10 → 100
        { claimId: 'b', scores: scores(0) },  // iv 5  → 0 (zeroed-out claim drags down)
      ],
      [
        { id: 'a', rankingSignals: { interviewValue: 10 } },
        { id: 'b', rankingSignals: { interviewValue: 5 } },
      ],
      'deep_dive'
    );
    // (100*10 + 0*5) / 15 = 66.67 → 67 (integer rounding pinned)
    expect(r!.score).toBe(67);
    expect(Number.isInteger(r!.score)).toBe(true);
  });

  it('defaults claim weight to 5 when interviewValue is missing/zero, matching by claimText fallback', () => {
    const r = computeOverallScore(
      [{ claimText: 'the claim', scores: scores(6) }],
      [{ claim: 'the claim', rankingSignals: { interviewValue: 0 } }],
      'mlsd'
    );
    expect(r!.score).toBe(60);
  });

  it('clamps out-of-range dimension values into [0,10]', () => {
    const r = computeOverallScore(
      [{ claimId: 'a', scores: { ...scores(10), clarity: 99, evidence: -5 } }],
      [{ id: 'a' }],
      'deep_dive'
    );
    // clarity clamps to 10; evidence clamps to 0 → 10*(1 - .25) = 7.5 → 75
    expect(r!.score).toBe(75);
  });

  it('returns null with no scoreable evaluations (caller keeps the LLM holistic score)', () => {
    expect(computeOverallScore([], [], 'deep_dive')).toBeNull();
    expect(computeOverallScore(undefined, [], 'deep_dive')).toBeNull();
    expect(computeOverallScore([{ claimId: 'a' }], [{ id: 'a' }], 'deep_dive')).toBeNull();
    expect(computeOverallScore([{ claimId: 'a', scores: { bogus: 'x' } as any }], [{ id: 'a' }], 'deep_dive')).toBeNull();
  });

  it('formula string reports coverage (evaluated/fetched claims) and the mode', () => {
    const r = computeOverallScore(
      [{ claimId: 'a', scores: scores(5) }],
      [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
      'behavioral'
    );
    expect(r!.formula).toContain('1/3 claims');
    expect(r!.formula).toContain('(behavioral)');
    expect(r!.formula).toContain('ownership 25%');
  });
});

describe('buildAnchoredRubric', () => {
  it('contains the five bands and all six dimension lenses', () => {
    const rubric = buildAnchoredRubric();
    for (const band of ['1-2 (absent)', '3-4 (surface)', '5-6 (competent)', '7-8 (strong)', '9-10 (exceptional)']) {
      expect(rubric).toContain(band);
    }
    for (const dim of DIMS) expect(rubric).toContain(`${dim} =`);
  });

  it('rubric version is pinned', () => {
    expect(RUBRIC_VERSION).toMatch(/^\d{4}-\d{2}-\d{2}\.\d+$/);
  });
});
