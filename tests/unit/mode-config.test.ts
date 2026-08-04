import { describe, it, expect, vi } from 'vitest';
import {
  resolveInterviewConfig,
  normalizeMode,
  selectClaimsOrdered,
  modeIntroText,
  modePersonaLine,
  modeFirstQuestionInstruction,
  modeReportFocus,
  reportLocalizationRule,
} from '../../api/agent/mode-config';

// ===========================================================================
// 1. resolveInterviewConfig — the defaults are load-bearing
// ===========================================================================
describe('resolveInterviewConfig — legacy defaults are byte-equivalent to the old constants', () => {
  it('empty session resolves to exactly the pre-mode engine constants', () => {
    const cfg = resolveInterviewConfig({});
    expect(cfg.mode).toBe('deep_dive');
    expect(cfg.hardMs).toBe(40 * 60 * 1000);
    expect(cfg.gracefulMs).toBe(35 * 60 * 1000);
    expect(cfg.minQuestionsPerClaim).toBe(2);
    expect(cfg.maxFollowUpsPerClaim).toBe(2);
    expect(cfg.hardLimitFollowUps).toBe(3);
    expect(cfg.reportLanguage).toBe('zh-CN');
    expect(cfg.defaultLanguage).toBe('zh-CN');
  });

  it('null / undefined / junk session data resolves identically', () => {
    for (const junk of [null, undefined, { mode: 'hacker', interview_config: 'not-an-object' }, { interview_config: 42 }]) {
      const cfg = resolveInterviewConfig(junk);
      expect(cfg.mode).toBe('deep_dive');
      expect(cfg.hardMs).toBe(40 * 60 * 1000);
      expect(cfg.gracefulMs).toBe(35 * 60 * 1000);
      expect(cfg.minQuestionsPerClaim).toBe(2);
    }
  });

  it('unknown strictness falls back to standard', () => {
    const cfg = resolveInterviewConfig({ interview_config: { strictness: 'brutal' } });
    expect(cfg.maxFollowUpsPerClaim).toBe(2);
    expect(cfg.hardLimitFollowUps).toBe(3);
  });
});

describe('resolveInterviewConfig — strictness table', () => {
  it('lenient = 1/1/2', () => {
    const cfg = resolveInterviewConfig({ interview_config: { strictness: 'lenient' } });
    expect(cfg.minQuestionsPerClaim).toBe(1);
    expect(cfg.maxFollowUpsPerClaim).toBe(1);
    expect(cfg.hardLimitFollowUps).toBe(2);
  });

  it('strict = 2/3/4', () => {
    const cfg = resolveInterviewConfig({ interview_config: { strictness: 'strict' } });
    expect(cfg.minQuestionsPerClaim).toBe(2);
    expect(cfg.maxFollowUpsPerClaim).toBe(3);
    expect(cfg.hardLimitFollowUps).toBe(4);
  });
});

describe('resolveInterviewConfig — mode × strictness precedence (pinned in review)', () => {
  it('mlsd forces minQuestionsPerClaim=1 regardless of strictness', () => {
    expect(resolveInterviewConfig({ mode: 'mlsd' }).minQuestionsPerClaim).toBe(1);
    expect(resolveInterviewConfig({ mode: 'mlsd', interview_config: { strictness: 'strict' } }).minQuestionsPerClaim).toBe(1);
    expect(resolveInterviewConfig({ mode: 'mlsd', interview_config: { strictness: 'lenient' } }).minQuestionsPerClaim).toBe(1);
  });

  it('mlsd strictness still owns the follow-up caps', () => {
    const strict = resolveInterviewConfig({ mode: 'mlsd', interview_config: { strictness: 'strict' } });
    expect(strict.maxFollowUpsPerClaim).toBe(3);
    expect(strict.hardLimitFollowUps).toBe(4);
  });

  it('non-mlsd modes take min from strictness', () => {
    expect(resolveInterviewConfig({ mode: 'ml_breadth' }).minQuestionsPerClaim).toBe(2);
    expect(resolveInterviewConfig({ mode: 'behavioral', interview_config: { strictness: 'lenient' } }).minQuestionsPerClaim).toBe(1);
  });
});

describe('resolveInterviewConfig — duration clamp [10,40] (reaper-safe)', () => {
  it('clamps below 10 and above 40 (the 45-min reaper margin)', () => {
    expect(resolveInterviewConfig({ interview_config: { durationMin: 5 } }).hardMs).toBe(10 * 60 * 1000);
    expect(resolveInterviewConfig({ interview_config: { durationMin: 60 } }).hardMs).toBe(40 * 60 * 1000);
    expect(resolveInterviewConfig({ interview_config: { durationMin: 9999 } }).hardMs).toBe(40 * 60 * 1000);
  });

  it('graceful window is 5 minutes before hard', () => {
    const cfg = resolveInterviewConfig({ interview_config: { durationMin: 20 } });
    expect(cfg.hardMs).toBe(20 * 60 * 1000);
    expect(cfg.gracefulMs).toBe(15 * 60 * 1000);
  });

  it('non-numeric duration falls back to 40', () => {
    expect(resolveInterviewConfig({ interview_config: { durationMin: 'long' } }).hardMs).toBe(40 * 60 * 1000);
  });
});

describe('normalizeMode', () => {
  it('accepts the four valid modes and falls back otherwise', () => {
    expect(normalizeMode('ml_breadth')).toBe('ml_breadth');
    expect(normalizeMode('behavioral')).toBe('behavioral');
    expect(normalizeMode('mlsd')).toBe('mlsd');
    expect(normalizeMode('deep_dive')).toBe('deep_dive');
    expect(normalizeMode('DEEP_DIVE')).toBe('deep_dive');
    expect(normalizeMode(undefined)).toBe('deep_dive');
    expect(normalizeMode(123)).toBe('deep_dive');
  });
});

// ===========================================================================
// 2. selectClaimsOrdered — position-first ordering + legacy fallback
// ===========================================================================
function makeQueryStub(results: Array<{ data: any[] | null; error: any }>) {
  const orderCalls: string[][] = [];
  let call = -1;
  const client = {
    from: vi.fn(() => {
      call++;
      orderCalls.push([]);
      const chain: any = {
        select: vi.fn(() => chain),
        eq: vi.fn(() => chain),
        order: vi.fn((col: string) => { orderCalls[call].push(col); return chain; }),
        then: (resolve: any) => Promise.resolve(results[Math.min(call, results.length - 1)]).then(resolve),
      };
      return chain;
    }),
  };
  return { client, orderCalls };
}

describe('selectClaimsOrdered', () => {
  it('orders by position, then experience_name, then id', async () => {
    const { client, orderCalls } = makeQueryStub([{ data: [{ id: 'c1' }], error: null }]);
    const res = await selectClaimsOrdered(client, 'sess-1');
    expect(res.error).toBeNull();
    expect(orderCalls[0]).toEqual(['position', 'experience_name', 'id']);
    expect(client.from).toHaveBeenCalledTimes(1);
  });

  it('falls back to the legacy ORDER BY on ANY error from the ordered query', async () => {
    const { client, orderCalls } = makeQueryStub([
      { data: null, error: { code: '42703', message: 'column session_claims.position does not exist' } },
      { data: [{ id: 'c1' }], error: null },
    ]);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const res = await selectClaimsOrdered(client, 'sess-1');
    warn.mockRestore();
    expect(res.error).toBeNull();
    expect(res.data).toEqual([{ id: 'c1' }]);
    expect(client.from).toHaveBeenCalledTimes(2);
    expect(orderCalls[1]).toEqual(['experience_name', 'id']);
  });
});

// ===========================================================================
// 3. deep_dive text byte-equivalence locks
// ===========================================================================
describe('deep_dive text is byte-identical to the original engine strings', () => {
  it('intro text (both languages)', () => {
    expect(modeIntroText('deep_dive', 'zh-CN'))
      .toBe("你好！欢迎参加今天的技术面试。在正式开始深入探讨你的项目之前，能先简单做个自我介绍吗？");
    expect(modeIntroText('deep_dive', 'en-US'))
      .toBe("Hello! Welcome to your technical interview today. Before we dive deep into your projects, could you give me a brief self-introduction?");
  });

  it('per-turn persona line', () => {
    expect(modePersonaLine('deep_dive'))
      .toBe("You are an expert technical AI interviewer evaluating a candidate's answer.");
  });

  it('first-question instruction (zh) matches the original template', () => {
    const s = modeFirstQuestionInstruction('deep_dive', 'zh-CN');
    expect(s.startsWith('You are an expert technical AI interviewer.\nGenerate the first deep-dive technical interview question for the candidate based on\nthe resume data and claim provided in the user message below.')).toBe(true);
    expect(s).toContain('Pick ONE specific angle to probe from: technical depth, implementation details, architecture/design decisions, tradeoffs, debugging/failure handling, metric attribution, or personal contribution/ownership. Avoid generic questions. It should feel like a real experienced interviewer is asking it.');
    expect(s).toContain('CRITICAL: You MUST ask exactly ONE focused question per turn. Do NOT combine multiple questions with "and" or list sub-questions. A good interview drills deep on one point at a time.');
    expect(s).toContain('IMPORTANT: This is the first technical question AFTER the candidate\'s self-introduction. You MUST include a brief, natural transition acknowledging their intro.');
    expect(s).toContain('IMPORTANT: You MUST explicitly mention the specific experience, project, or company that you are asking about to make it conversational and natural.');
    expect(s).toContain('IMPORTANT: The generated question MUST be in Chinese (Simplified).');
    expect(modeFirstQuestionInstruction('deep_dive', 'en-US')).toContain('IMPORTANT: The generated question MUST be in English.');
  });

  it('report focus is empty for deep_dive and non-empty for the new modes', () => {
    expect(modeReportFocus('deep_dive')).toBe('');
    expect(modeReportFocus('ml_breadth')).toContain('THEORY TOPIC');
    expect(modeReportFocus('behavioral')).toContain('behavioral competency');
    expect(modeReportFocus('mlsd')).toContain('DESIGN STAGE');
  });

  it('zh-CN localization rule matches the original report prompt line', () => {
    expect(reportLocalizationRule('zh-CN'))
      .toBe('10. **CRITICAL LOCALIZATION RULE**: All generated text MUST be in Chinese (zh-CN), EXCEPT for the enum values `verificationStatus`, `riskLevel`, and `overallRecommendation` which must strictly remain in English as defined below. Output `summary`, `strongestAreas`, `riskFlags`, `suggestedNextRoundFocus`, `missingPoints`, `strengths`, `weaknesses`, and `notes` entirely in Chinese.');
    expect(reportLocalizationRule('en-US')).toContain('MUST be in English (en-US)');
  });
});
