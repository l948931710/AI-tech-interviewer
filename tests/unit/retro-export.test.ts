import { describe, it, expect } from 'vitest';
import { buildRetroMarkdown } from '../../src/components/ReportScreen';
import type { Claim, InterviewReport } from '../../src/agent/types';

const CLAIMS: Claim[] = [
  {
    id: 'c1', topic: '混合检索架构', claim: '设计了三路混合检索', experienceName: 'Fuling',
    mustVerify: ['三路各自的失效模式', '重排序器的训练数据来源'], evidenceHints: ['具体数字与消融对比'],
    rankingSignals: { relevanceToRole: 9, technicalImportance: 9, ambiguityRisk: 5, businessImpact: 8, interviewValue: 9 },
    rationale: 'r',
  } as Claim,
  {
    id: 'c2', topic: '量化蒸馏', claim: '蒸馏+INT8 量化', experienceName: 'Tencent',
    mustVerify: ['校准集怎么选'], evidenceHints: ['精度损失的测量口径'],
    rankingSignals: { relevanceToRole: 8, technicalImportance: 8, ambiguityRisk: 6, businessImpact: 7, interviewValue: 8 },
    rationale: 'r',
  } as Claim,
];

const REPORT: InterviewReport = {
  overallRecommendation: 'LEAN_HIRE',
  overallScore: 68,
  summary: '候选人整体表现中等，检索架构证据不足。',
  strongestAreas: ['评估体系设计'],
  riskFlags: ['数字口径含糊'],
  suggestedNextRoundFocus: ['深挖检索失效模式'],
  uncertainties: ['重排序器训练数据来源未确认'],
  meta: { rubricVersion: '2026-08-05.1', model: 'gemini-3.1-pro-preview' },
  claimEvaluations: [
    {
      claimId: 'c1', claimText: '设计了三路混合检索', experienceName: 'Fuling',
      verificationStatus: 'weak', riskLevel: 'high',
      missingPoints: ['三路各自的失效模式'], strengths: [], weaknesses: ['只讲了结构没讲取舍'],
      scores: { relevance: 7, specificity: 4, technicalDepth: 4, ownership: 6, evidence: 3, clarity: 6 },
      turnEvaluations: [],
      confidence: 0.62,
    },
    {
      claimId: 'c2', claimText: '蒸馏+INT8 量化', experienceName: 'Tencent',
      verificationStatus: 'strong', riskLevel: 'low',
      missingPoints: [], strengths: ['校准集选择讲得很具体'], weaknesses: [],
      scores: { relevance: 8, specificity: 8, technicalDepth: 8, ownership: 8, evidence: 8, clarity: 8 },
      turnEvaluations: [],
    },
  ],
};

describe('buildRetroMarkdown', () => {
  const md = buildRetroMarkdown({
    report: REPORT,
    candidateInfo: { name: 'Sam', education: [], workExperience: [], technicalSkills: [] },
    claims: CLAIMS,
    mode: 'deep_dive',
    roleContext: 'GenAI 平台工程师',
    date: '2026-08-05',
  });

  it('renders the Chinese scaffold when the report is Chinese', () => {
    expect(md).toContain('# Mock 复盘 · 2026-08-05 · Deep Dive');
    expect(md).toContain('总分: 68/100 (LEAN_HIRE)');
    expect(md).toContain('岗位背景: GenAI 平台工程师');
  });

  it('lists only non-strong claims in the backfill section, paired with probe baselines', () => {
    expect(md).toContain('[WEAK] 混合检索架构（Fuling）');
    expect(md).not.toContain('[STRONG]');
    expect(md).toContain('没答上的必验点: 三路各自的失效模式');
    // Paired from the ORIGINAL claim, not the report: mustVerify + evidenceHints
    expect(md).toContain('强答案特征（出题基准）: 三路各自的失效模式；重排序器的训练数据来源；具体数字与消融对比');
    expect(md).toContain('项目深挖材料');
  });

  it('emits spaced-repetition checklist lines for each missing point', () => {
    expect(md).toContain('- [ ] 混合检索架构: 三路各自的失效模式 (2026-08-05 失分)');
  });

  it('collects strong-claim strengths as reusable narrative material', () => {
    expect(md).toContain('[Tencent] 校准集选择讲得很具体');
    expect(md).toContain('- 评估体系设计');
  });

  it('carries next-focus and risk flags', () => {
    expect(md).toContain('- 深挖检索失效模式');
    expect(md).toContain('注意事项（风险旗标）: 数字口径含糊');
  });

  it('surfaces the audit stamp, confidence, and uncertainties (rubric v2026-08-05+)', () => {
    expect(md).toContain('评分口径: rubric 2026-08-05.1 · gemini-3.1-pro-preview · deterministic weighted');
    expect(md).toContain('｜证据置信度 62%');
    expect(md).toContain('本场未能确认（下场主动补证）: 重排序器训练数据来源未确认');
  });

  it('falls back to an English scaffold for an English report and survives missing claims', () => {
    const en = buildRetroMarkdown({
      report: { ...REPORT, summary: 'Solid but unproven retrieval claims.', claimEvaluations: [{ ...REPORT.claimEvaluations[0], weaknesses: ['structure only'] }] },
      candidateInfo: { name: 'Sam', education: [], workExperience: [], technicalSkills: [] },
      mode: 'ml_breadth',
      date: '2026-08-05',
    });
    expect(en).toContain('# Mock Debrief · 2026-08-05 · ML Breadth');
    expect(en).toContain('Missed must-verify points');
    expect(en).toContain('ML theory syllabus topic');
  });
});
