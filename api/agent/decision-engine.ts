import { Claim, InterviewMode } from '../../src/agent/types';

/**
 * Pure decision functions for the interview state machine.
 *
 * These functions contain the deterministic rules that gate, override, or
 * short-circuit the LLM's per-turn decision. They have ZERO side effects —
 * no DB, no network, no LLM calls — which keeps them fully unit-testable.
 *
 * IMPORTANT: buildDecisionRules() is the prompt-facing mirror of
 * applyDecisionOverrides(). The LLM is told the same constraints the ladder
 * enforces, so overrides should only fire on model mistakes. If you change a
 * threshold or rule in one place, update the other (and the tests) together.
 */

// ---------------------------------------------------------------------------
// 0. Mode phrasing packs
// ---------------------------------------------------------------------------
// Canned questions the engine speaks without an LLM call. The deep_dive (and
// undefined-mode) branches MUST stay byte-identical to the original literals —
// legacy sessions and the existing unit tests depend on them. Only the three
// new modes add wording. END_INTERVIEW closers are mode-agnostic and unchanged.

type PhraseMode = InterviewMode | undefined;

/** Fast-path claim-skip transition (first canned NEXT_CLAIM wording). */
function skipTransitionQuestion(mode: PhraseMode, language: 'zh-CN' | 'en-US', nextClaim: Claim): string {
  const zh = language === 'zh-CN';
  switch (mode) {
    case 'ml_breadth':
      return zh
        ? `好的，这个主题先到这里。我们进入下一个主题：${nextClaim.experienceName || nextClaim.topic}。关于"${nextClaim.claim}"，你能讲讲你的理解吗？`
        : `Alright, let's leave this topic here. Moving to the next topic: ${nextClaim.experienceName || nextClaim.topic}. Could you walk me through your understanding of "${nextClaim.claim}"?`;
    case 'behavioral':
      return zh
        ? `好的，明白了。我们聊下一个话题：${nextClaim.experienceName || '下一个行为维度'}。${nextClaim.claim}`
        : `Alright, understood. Let's move to the next topic: ${nextClaim.experienceName || 'the next competency'}. ${nextClaim.claim}`;
    case 'mlsd':
      return zh
        ? `好的，这个环节先到这里。我们进入下一个环节：${nextClaim.topic}。${nextClaim.claim}`
        : `Alright, let's move to the next stage: ${nextClaim.topic}. ${nextClaim.claim}`;
    default:
      return zh
        ? `好的，关于这点我了解了。接下来我们聊聊你的另一段经历：${nextClaim.experienceName || '相关项目'}。关于"${nextClaim.claim}"，你能详细说说吗？`
        : `Alright, I understand. Next, let's discuss another experience of yours: ${nextClaim.experienceName || 'a related project'}. Could you elaborate on "${nextClaim.claim}"?`;
  }
}

/** Gentle re-approach after a FIRST non-answer. */
function gentleRetryQuestion(mode: PhraseMode, language: 'zh-CN' | 'en-US'): string {
  const zh = language === 'zh-CN';
  switch (mode) {
    case 'ml_breadth':
      return zh
        ? "没关系，我们换个角度：这个概念主要解决什么问题？从直觉层面讲讲就好。"
        : "That's alright. Let's try another angle: what problem does this concept mainly solve? An intuitive explanation is fine.";
    case 'behavioral':
      return zh
        ? "没关系，可以先从背景讲起：当时是什么情况，你的角色是什么？"
        : "That's alright. Let's start with the context: what was the situation, and what was your role?";
    case 'mlsd':
      return zh
        ? "没关系，我们缩小一点范围：你会从哪里入手？先说说你的第一步。"
        : "That's alright. Let's narrow it down: where would you start? Walk me through your first step.";
    default:
      return zh
        ? "没关系，能换个角度聊聊你负责的具体工作吗？"
        : "That's alright. Could you talk about your responsibilities from another perspective?";
  }
}

/** Override-ladder NEXT_CLAIM transition (second canned wording). */
function overrideTransitionQuestion(mode: PhraseMode, language: 'zh-CN' | 'en-US', nextClaim: Claim): string {
  const zh = language === 'zh-CN';
  switch (mode) {
    case 'ml_breadth':
      return zh
        ? `好的。下一个主题：${nextClaim.experienceName || nextClaim.topic}。关于"${nextClaim.claim}"，能讲讲你的理解吗？`
        : `Alright. Next topic: ${nextClaim.experienceName || nextClaim.topic}. Could you explain "${nextClaim.claim}"?`;
    case 'behavioral':
      return zh
        ? `好的。下一个话题：${nextClaim.experienceName || '下一个行为维度'}。${nextClaim.claim}`
        : `Alright. Next topic: ${nextClaim.experienceName || 'the next competency'}. ${nextClaim.claim}`;
    case 'mlsd':
      return zh
        ? `好的。下一个环节：${nextClaim.topic}。${nextClaim.claim}`
        : `Alright. Next stage: ${nextClaim.topic}. ${nextClaim.claim}`;
    default:
      return zh
        ? `好的。接下来聊聊另一段经历：${nextClaim.experienceName || nextClaim.topic}。关于"${nextClaim.claim}"，能详细说说吗？`
        : `Alright. Let's move to ${nextClaim.experienceName || nextClaim.topic}. Could you elaborate on "${nextClaim.claim}"?`;
  }
}

/** Override-ladder FOLLOW_UP targeting a known missing must-verify point. */
function targetedFollowUpQuestion(mode: PhraseMode, language: 'zh-CN' | 'en-US', targetPoint: string): string {
  const zh = language === 'zh-CN';
  switch (mode) {
    case 'ml_breadth':
      return zh
        ? `关于这个主题，我还想听你讲讲「${targetPoint}」，能展开说说吗？`
        : `On this topic, I'd like to hear more about "${targetPoint}". Could you elaborate?`;
    case 'behavioral':
      return zh
        ? `关于这件事，我还想具体了解「${targetPoint}」，能展开说说吗？`
        : `About this experience, I'd like to hear more about "${targetPoint}". Could you walk me through it?`;
    case 'mlsd':
      return zh
        ? `在这个环节里，我还想听你讲讲「${targetPoint}」，能展开吗？`
        : `Within this stage, I'd like to hear more about "${targetPoint}". Could you expand on it?`;
    default:
      return zh
        ? `关于这段经历，我还想具体了解「${targetPoint}」，能展开说说吗？`
        : `On this experience, I'd like to hear more about "${targetPoint}". Could you walk me through it?`;
  }
}

/** Override-ladder FOLLOW_UP with no specific missing point. */
function genericDeepenQuestion(mode: PhraseMode, language: 'zh-CN' | 'en-US'): string {
  const zh = language === 'zh-CN';
  switch (mode) {
    case 'behavioral':
      return zh
        ? "能再具体一些吗？比如你当时具体做了什么、结果如何？"
        : "Could you be more specific — what exactly did you do, and what was the outcome?";
    case 'mlsd':
      return zh
        ? "能再深入讲讲这里的设计取舍吗？"
        : "Could you go deeper into the design trade-offs here?";
    case 'ml_breadth':
      return zh
        ? "关于这一点，你能再深入讲讲原理和取舍吗？"
        : "Could you go deeper into the underlying mechanics and trade-offs?";
    default:
      return zh
        ? "关于这一点，你能再深入讲讲技术细节吗？"
        : "Regarding that, could you dive deeper into the technical details?";
  }
}

// ---------------------------------------------------------------------------
// 1. Non-answer fast-path detection
// ---------------------------------------------------------------------------

const NON_ANSWER_PATTERNS = /^(不知道|不清楚|不了解|没做过|没有|不会|不记得|不太清楚|不太了解|不太知道|我不知道|我不清楚|我不了解|我没做过|我不会|我不记得|没什么|没有了|就这些|说不上来|想不起来|pass|skip|i don['’]?t know|no idea|not sure|i['’]?m not sure)$/i;

// The client submits these exact markers when the silence-escalation ladder
// auto-skips a question. They are machine-generated, so handle them
// deterministically here instead of spending an LLM call to interpret them.
const SKIP_MARKER_PATTERNS = [/^（候选人长时间未作答/, /^\(Candidate did not answer/i];

export interface NonAnswerContext {
  consecutiveNonAnswers: number;
  isGracefulEnd: boolean;
  nextClaim: Claim | null;
  consecutiveFailedClaims: number;
  currentClaimMustVerify: string[];
  previouslyCoveredPoints: string[];
  language: 'zh-CN' | 'en-US';
  /** Depth/time limit reached — a retry follow-up is no longer allowed. */
  forceNextClaim?: boolean;
  /** Interview mode for canned phrasing. Omitted/deep_dive → original wording. */
  mode?: InterviewMode;
}

export function isNonAnswer(answer: string): boolean {
  const trimmed = answer.trim();
  const isSkipMarker = SKIP_MARKER_PATTERNS.some((p) => p.test(trimmed));
  // ASR often appends terminal punctuation ("不知道。", "not sure..."); strip
  // it so the exact-match patterns still hit the fast path.
  const normalized = trimmed.replace(/[\s。．.，,！!？?~～…]+$/g, '');
  return isSkipMarker || (trimmed.length < 30 && NON_ANSWER_PATTERNS.test(normalized));
}

/**
 * Detects if a candidate answer is a non-answer and returns a deterministic
 * fast-path response if so. Returns null if the answer should go to the LLM.
 */
export function detectNonAnswer(
  answer: string,
  ctx: NonAnswerContext
): Record<string, any> | null {
  if (!isNonAnswer(answer)) return null;

  const mustVerifyPoints = ctx.currentClaimMustVerify;
  const missingPts = mustVerifyPoints.filter(p => !ctx.previouslyCoveredPoints.includes(p));

  // forceNextClaim means the depth/time budget for this claim is spent — a
  // gentle retry follow-up is no longer an option even on a first non-answer.
  if (ctx.consecutiveNonAnswers >= 1 || ctx.isGracefulEnd || !!ctx.forceNextClaim) {
    if (ctx.nextClaim && !ctx.isGracefulEnd && ctx.consecutiveFailedClaims < 2) {
      const fallbackQ = skipTransitionQuestion(ctx.mode, ctx.language, ctx.nextClaim);
      return {
        answerStatus: 'non_answer', decision: 'NEXT_CLAIM',
        nextQuestion: fallbackQ, spokenQuestion: fallbackQ,
        decisionRationale: '[FastPath] Skipping claim.',
        coveredPoints: ctx.previouslyCoveredPoints,
        missingPoints: missingPts
      };
    } else {
      const fallbackQ = ctx.language === 'zh-CN'
        ? "非常感谢你的回答。我们今天的面试就到此结束了。感谢你抽出时间与我交流。祝你生活愉快，再见！"
        : "Thank you for your answers. We will conclude our interview here for today. Have a great day, goodbye!";
      return {
        answerStatus: 'non_answer', decision: 'END_INTERVIEW',
        nextQuestion: fallbackQ, spokenQuestion: fallbackQ,
        decisionRationale: '[FastPath] Ending interview.',
        coveredPoints: ctx.previouslyCoveredPoints,
        missingPoints: missingPts
      };
    }
  } else {
    const fallbackQ = gentleRetryQuestion(ctx.mode, ctx.language);
    return {
      answerStatus: 'non_answer', decision: 'FOLLOW_UP',
      followUpIntent: 'CLARIFY_GAP',
      nextQuestion: fallbackQ, spokenQuestion: fallbackQ,
      decisionRationale: '[FastPath] First non-answer.',
      coveredPoints: ctx.previouslyCoveredPoints,
      missingPoints: missingPts
    };
  }
}

// ---------------------------------------------------------------------------
// 2. Decision override logic (post-LLM)
// ---------------------------------------------------------------------------

// Structured generation can still return incomplete JSON. Refuse a bad
// turn before it can be persisted or applied to the replayed transcript.
export function isTurnDecision(value: any): boolean {
  return !!value && ['FOLLOW_UP', 'NEXT_CLAIM', 'END_INTERVIEW', 'REPEAT_QUESTION'].includes(value.decision) &&
    ['answered', 'partial', 'non_answer', 'clarification_request'].includes(value.answerStatus) &&
    [value.nextQuestion, value.spokenQuestion].every(q => typeof q === 'string' && !!q.trim()) &&
    [value.coveredPoints, value.missingPoints].every(a => Array.isArray(a) && a.every(p => typeof p === 'string'));
}

export interface OverrideContext {
  question: string;
  repeatCountForCurrentQuestion: number;
  forceNextClaim: boolean;
  consecutiveNonAnswers: number;
  totalQuestionsAskedForCurrentClaim: number;
  minQuestionsPerClaim: number;
  followUpCountForCurrentClaim: number;
  maxFollowUpsPerClaim: number;
  hardLimitFollowUps: number;
  nextClaim: Claim | null;
  currentClaimMustVerify: string[];
  language: 'zh-CN' | 'en-US';
  /** Points covered on earlier turns — keeps the LLM from resurrecting them as "missing". */
  previouslyCoveredPoints?: string[];
  /** Interview mode for canned phrasing. Omitted/deep_dive → original wording. */
  mode?: InterviewMode;
}

/**
 * Applies deterministic override rules to the LLM's parsed decision.
 * Mutates `parsed` in place and returns whether any override was applied.
 *
 * Rule precedence (first match wins):
 * 1. forceNextClaim or consecutive non-answers → NEXT_CLAIM or END_INTERVIEW
 * 2. First clarification request → REPEAT_QUESTION
 * 3. Invalid repeat → rephrase or move on at the depth limit
 * 4. too few questions asked + LLM says leave → FOLLOW_UP (min-question floor)
 * 5. follow-up limit reached + LLM says FOLLOW_UP → NEXT_CLAIM or END_INTERVIEW
 * 6. Advance only when a next claim exists, otherwise close
 */
export function applyDecisionOverrides(parsed: Record<string, any>, ctx: OverrideContext): boolean {
  // Sanitize coveredPoints and missingPoints against mustVerify. A point the
  // LLM lists as missing but that an earlier turn already covered is dropped,
  // so covered points can never be resurrected into the missing list.
  const mustVerifyPoints = ctx.currentClaimMustVerify;
  const prevCovered = ctx.previouslyCoveredPoints || [];
  parsed.coveredPoints = (parsed.coveredPoints || []).filter((p: string) => mustVerifyPoints.includes(p));
  parsed.missingPoints = (parsed.missingPoints || []).filter((p: string) =>
    mustVerifyPoints.includes(p) && !parsed.coveredPoints.includes(p) && !prevCovered.includes(p));

  let decisionOverridden = false;

  const advance = ctx.nextClaim ? 'NEXT_CLAIM' : 'END_INTERVIEW';
  const canRepeat = parsed.answerStatus === 'clarification_request' && ctx.repeatCountForCurrentQuestion === 0;
  if (ctx.forceNextClaim || (parsed.answerStatus === 'non_answer' && ctx.consecutiveNonAnswers >= 1)) {
    decisionOverridden = parsed.decision !== advance;
    parsed.decision = advance;
  } else if (canRepeat && parsed.decision !== 'REPEAT_QUESTION') {
    parsed.decision = 'REPEAT_QUESTION';
    parsed.nextQuestion = ctx.question;
    parsed.spokenQuestion = ctx.question;
    decisionOverridden = true;
  } else if (!canRepeat && parsed.decision === 'REPEAT_QUESTION') {
    parsed.decision = ctx.followUpCountForCurrentClaim >= ctx.maxFollowUpsPerClaim ? advance : 'FOLLOW_UP';
    decisionOverridden = true;
  } else if ((parsed.answerStatus === 'partial' || parsed.answerStatus === 'answered') && ctx.totalQuestionsAskedForCurrentClaim < ctx.minQuestionsPerClaim && (parsed.decision === 'NEXT_CLAIM' || parsed.decision === 'END_INTERVIEW') && !ctx.forceNextClaim) {
    parsed.decision = 'FOLLOW_UP';
    decisionOverridden = true;
  } else if (ctx.followUpCountForCurrentClaim >= ctx.maxFollowUpsPerClaim && parsed.decision === 'FOLLOW_UP') {
    const hasMissing = (parsed.missingPoints || []).length > 0;
    if (!hasMissing || ctx.followUpCountForCurrentClaim >= ctx.hardLimitFollowUps) {
      parsed.decision = ctx.nextClaim ? 'NEXT_CLAIM' : 'END_INTERVIEW';
      decisionOverridden = true;
    }
  } else if ((parsed.decision === 'NEXT_CLAIM' || parsed.decision === 'END_INTERVIEW') && parsed.decision !== advance) {
    parsed.decision = advance;
    decisionOverridden = true;
  }

  if (decisionOverridden) {
    if (parsed.decision === 'NEXT_CLAIM' && ctx.nextClaim) {
      parsed.nextQuestion = overrideTransitionQuestion(ctx.mode, ctx.language, ctx.nextClaim);
      parsed.spokenQuestion = parsed.nextQuestion;
    } else if (parsed.decision === 'END_INTERVIEW') {
      parsed.nextQuestion = ctx.language === 'zh-CN'
        ? "非常感谢你的回答。我们今天的面试就到此结束了。祝你生活愉快，再见！"
        : "Thank you for your answers. We will conclude our interview here for today. Have a great day, goodbye!";
      parsed.spokenQuestion = parsed.nextQuestion;
    } else if (parsed.decision === 'FOLLOW_UP') {
      // Target a concrete missing must-verify point when we know one, instead
      // of a contextless "go deeper" prompt.
      const targetPoint = (parsed.missingPoints || [])[0];
      if (targetPoint) {
        parsed.nextQuestion = targetedFollowUpQuestion(ctx.mode, ctx.language, targetPoint);
      } else {
        parsed.nextQuestion = genericDeepenQuestion(ctx.mode, ctx.language);
      }
      parsed.spokenQuestion = parsed.nextQuestion;
    }
  }

  return decisionOverridden;
}

// ---------------------------------------------------------------------------
// 2b. Follow-up probe taxonomy (prompt-side)
// ---------------------------------------------------------------------------
// The eight probe shapes a real senior interviewer rotates through. Values are
// response-protocol only (never persisted, never runtime-validated) — but
// simulationJudge.ts and test fixtures compare these string literals, so the
// three legacy names are pinned by tests and must not be renamed.

export const FOLLOW_UP_INTENTS = [
  'CLARIFY_GAP', 'DEEPEN', 'CHALLENGE', 'COUNTERFACTUAL',
  'TRADEOFF', 'OWNERSHIP', 'EVIDENCE', 'FAILURE',
] as const;

/**
 * Prompt block defining the probe shapes. Interpolated into next-step's
 * system instruction as section "2b" — deliberately separate from
 * buildDecisionRules(), whose output is verbatim-asserted by tests.
 */
export function buildFollowUpTaxonomy(): string {
  return `2b. Follow-up Probe Taxonomy — when the decision is FOLLOW_UP, pick the ONE probe shape that best fits the gap, set followUpIntent to it, and craft the question in that shape:
   - CLARIFY_GAP: a required point is unclear or unstated — pin down what they actually meant or did. ("What exactly did the 40% refer to?")
   - DEEPEN: the answer is correct but shallow — push to mechanism level. ("Walk me through what actually happens internally when that runs.")
   - CHALLENGE: stress the claim under changed conditions or scale. ("What breaks first if traffic grows 10x?")
   - COUNTERFACTUAL: remove their chosen tool or approach — test transferable understanding. ("If you couldn't use a vector database at all, what would you do?")
   - TRADEOFF: make them defend the choice against a named alternative. ("Why this over X — what did you give up?")
   - OWNERSHIP: separate their personal contribution from the team's. ("Which part did you personally design and build?")
   - EVIDENCE: verify how a result was measured. ("How was that number measured — what was the baseline and the eval set?")
   - FAILURE: probe failure modes and lessons. ("Where did this approach fail or nearly fail, and what did you change?")
   Vary the shape: check "Questions Already Asked For This Claim" and do NOT reuse the same probe shape on consecutive follow-ups for the same claim unless the candidate's answer specifically demands it.`;
}

// ---------------------------------------------------------------------------
// 3. Prompt-side decision rules (pre-LLM)
// ---------------------------------------------------------------------------

export interface DecisionRulesContext {
  forceNextClaim: boolean;
  hasNextClaim: boolean;
  repeatCountForCurrentQuestion: number;
  consecutiveNonAnswers: number;
  totalQuestionsAskedForCurrentClaim: number;
  minQuestionsPerClaim: number;
  followUpCountForCurrentClaim: number;
  maxFollowUpsPerClaim: number;
  hardLimitFollowUps: number;
}

/**
 * Renders the decision rules for the system prompt from the same state that
 * applyDecisionOverrides() enforces. Telling the LLM the real constraints
 * upfront keeps its streamed spoken question consistent with the decision the
 * state machine will accept — the override ladder stays as a backstop for
 * model mistakes rather than the normal path for claim transitions.
 */
export function buildDecisionRules(ctx: DecisionRulesContext): string {
  const advanceTarget = ctx.hasNextClaim ? 'NEXT_CLAIM' : 'END_INTERVIEW';

  if (ctx.forceNextClaim) {
    return ctx.hasNextClaim
      ? `- CRITICAL: You MUST decide NEXT_CLAIM — a time/depth limit was reached. Formulate the next question as a natural transition into the Next Claim.`
      : `- CRITICAL: You MUST decide END_INTERVIEW — a time/depth limit was reached. nextQuestion/spokenQuestion must be a brief, courteous closing statement (not a question).`;
  }

  const lines: string[] = [];

  if (ctx.repeatCountForCurrentQuestion === 0) {
    lines.push(`- REPEAT_QUESTION: Only if answerStatus is 'clarification_request' (candidate didn't hear or asked you to repeat).`);
  } else {
    lines.push(`- NEVER decide REPEAT_QUESTION: this question was already repeated once. If the candidate is still confused, decide FOLLOW_UP and rephrase it more simply.`);
  }

  if (ctx.consecutiveNonAnswers >= 1) {
    lines.push(`- If answerStatus is 'non_answer': decide ${advanceTarget} — do not press this claim again.`);
  } else {
    lines.push(`- If answerStatus is 'non_answer': decide FOLLOW_UP, re-approaching the same claim from an easier, more concrete angle.`);
  }

  if (ctx.totalQuestionsAskedForCurrentClaim < ctx.minQuestionsPerClaim) {
    lines.push(`- If answerStatus is 'answered' or 'partial': decide FOLLOW_UP. Do NOT choose NEXT_CLAIM or END_INTERVIEW yet — this claim still needs at least one more probing question.`);
  } else if (ctx.followUpCountForCurrentClaim >= ctx.maxFollowUpsPerClaim) {
    lines.push(`- Depth limit on this claim: decide FOLLOW_UP ONLY if a Must-Verify point is still missing (at most one more follow-up); otherwise decide ${advanceTarget}.`);
  } else {
    lines.push(`- If all Must-Verify points are covered, or the answers are consistently strong and further probing is low-value: decide ${advanceTarget} rather than over-probing.`);
    lines.push(`- Otherwise decide FOLLOW_UP, targeting the highest-value item in Remaining Missing Points (probe depth, ownership, and concrete evidence).`);
  }

  if (ctx.hasNextClaim) {
    lines.push(`- If you decide NEXT_CLAIM: formulate the next question as a natural transition into the Next Claim (briefly acknowledge the current topic first).`);
  } else {
    lines.push(`- There is no Next Claim left: never output NEXT_CLAIM; once this claim is done, decide END_INTERVIEW.`);
  }
  lines.push(`- If you decide END_INTERVIEW: nextQuestion/spokenQuestion must be a brief, courteous closing statement thanking the candidate (not a question).`);

  return lines.join('\n   ');
}
