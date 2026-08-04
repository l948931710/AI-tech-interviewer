import { describe, it, expect } from 'vitest';
import { normalizeAnalysis } from '../../src/agent/resumeParser';
import type { ResumeAnalysis } from '../../src/agent/types';

function rawClaim(i: number, overrides: Record<string, any> = {}): any {
  return {
    id: `c${i}`,
    topic: `Topic ${i}`,
    claim: `Claim ${i}`,
    sourceBullet: `Bullet ${i}`,
    claimType: 'implementation',
    mustVerify: [`point-${i}`],
    rankingSignals: { relevanceToRole: 5, technicalImportance: 5, ambiguityRisk: 5, businessImpact: 5, interviewValue: 5 },
    rationale: 'r',
    ...overrides,
  };
}

function rawAnalysis(claimCount: number): ResumeAnalysis {
  return {
    jobRoleContext: 'ctx',
    candidateInfo: { name: 'A', education: [], workExperience: [], technicalSkills: [] },
    prioritizedClaims: Array.from({ length: claimCount }, (_, i) => rawClaim(i + 1)),
  } as any;
}

describe('normalizeAnalysis — maxClaims (B2: the 6-stage mlsd plan must survive)', () => {
  it('defaults to 5 (deep-dive behavior unchanged)', () => {
    const out = normalizeAnalysis(rawAnalysis(7));
    expect(out.prioritizedClaims).toHaveLength(5);
    expect(out.prioritizedClaims.map(c => c.topic)).toEqual(['Topic 1', 'Topic 2', 'Topic 3', 'Topic 4', 'Topic 5']);
  });

  it('maxClaims=6 keeps all six mlsd stages in order', () => {
    const out = normalizeAnalysis(rawAnalysis(6), { maxClaims: 6 });
    expect(out.prioritizedClaims).toHaveLength(6);
    expect(out.prioritizedClaims.map(c => c.topic))
      .toEqual(['Topic 1', 'Topic 2', 'Topic 3', 'Topic 4', 'Topic 5', 'Topic 6']);
  });

  it('still trims beyond maxClaims', () => {
    const out = normalizeAnalysis(rawAnalysis(8), { maxClaims: 6 });
    expect(out.prioritizedClaims).toHaveLength(6);
  });
});

describe('normalizeAnalysis — original normalization behaviors preserved', () => {
  it('falls back to implementation for unknown claimType', () => {
    const raw = rawAnalysis(1);
    (raw.prioritizedClaims[0] as any).claimType = 'wizardry';
    expect(normalizeAnalysis(raw).prioritizedClaims[0].claimType).toBe('implementation');
  });

  it('keeps domain_knowledge and system_design (used by the new planners)', () => {
    const raw = rawAnalysis(2);
    (raw.prioritizedClaims[0] as any).claimType = 'domain_knowledge';
    (raw.prioritizedClaims[1] as any).claimType = 'system_design';
    const out = normalizeAnalysis(raw);
    expect(out.prioritizedClaims[0].claimType).toBe('domain_knowledge');
    expect(out.prioritizedClaims[1].claimType).toBe('system_design');
  });

  it('clamps ranking signals to [1,10] and defaults missing ids', () => {
    const raw = rawAnalysis(1);
    (raw.prioritizedClaims[0] as any).id = undefined;
    (raw.prioritizedClaims[0] as any).rankingSignals = { relevanceToRole: 99, technicalImportance: -3 };
    const out = normalizeAnalysis(raw);
    expect(out.prioritizedClaims[0].id).toBe('claim-0');
    expect(out.prioritizedClaims[0].rankingSignals.relevanceToRole).toBe(10);
    expect(out.prioritizedClaims[0].rankingSignals.technicalImportance).toBe(1);
  });

  it('handles a missing claims array and empty candidateInfo', () => {
    const out = normalizeAnalysis({} as any);
    expect(out.prioritizedClaims).toEqual([]);
    expect(out.candidateInfo.name).toBe('Unknown Candidate');
    expect(out.jobRoleContext).toBe('Software Engineering Role');
  });
});
