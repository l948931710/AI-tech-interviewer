import type { InterviewLanguage } from '../agent/types';

export const suggestions = {
  evidence: [
    'Define what you actually measured and name one limitation. If you have no data, describe the check you would run.',
    '说明实际测量的指标和一个局限。没有数据时，说清你会如何验证。',
  ],
  ownership: [
    'Separate what you personally did from what the team delivered. Name a decision you made.',
    '区分个人行动与团队成果，举出一个你做的决定。',
  ],
  relevance: [
    'Lead with a direct answer, then connect one specific example to the role.',
    '先直接回答，再用一个具体例子说明与岗位的关系。',
  ],
  clarity: [
    'Start with your main point. Replace background detail with one concrete example.',
    '先讲结论，用一个具体例子代替过多的背景介绍。',
  ],
  tradeoffs: [
    'Name one alternative and the constraint that would make you prefer it.',
    '指出一个备选方案和使你改选它的条件。',
  ],
  depth: [
    'Walk through a single input, the decision it triggers and a case where that decision could fail.',
    '用一次输入讲清决策过程和可能失败的情况。',
  ],
};

const steps = {
  evidence: [
    'Start with the evidence you have. Say what you would check next.',
    '从已有证据讲起，再说明接下来打算验证什么。',
  ],
  ownership: [
    'Name a decision you made and explain how it contributed to the team’s work.',
    '说出一个你做的决定，再说明它对团队的工作有什么帮助。',
  ],
  relevance: [
    'Answer the question directly, then explain how this example supports your point.',
    '先直接答题，再解释这个例子如何支持你的观点。',
  ],
  clarity: ['Give the main point first. Use just one example to make it concrete.', '先说重点，接着只用一个例子展开。'],
  tradeoffs: [
    'Describe the constraint, the alternative and the reason for your choice.',
    '说清约束、备选方案和选择理由。',
  ],
  depth: ['Pick a single input and trace what happens at each decision.', '选一个具体输入，讲清每一步的判断和动作。'],
};

export type Focus = keyof typeof suggestions;

// A proposal is not a result. In particular, don't lead a speaker who said
// "I would test" into rehearsing a claim that the test already happened.
export function proposedOnly(answer: string) {
  return (
    /(?:\b(?:i|we) (?:would|could|might|will|plan to|propose)|\b(?:i|we)['’](?:d|ll)\b|我(?:们)?(?:会|打算|计划|想先|准备))/i.test(
      answer,
    ) &&
    !/\b(?:i|we) (?:also |actually |already )?(?:did|ran|had|tested|measured|tried|used|compared|built|implemented|observed|checked|saw|shipped|found|verified|worked|deployed|led|watched)\b|我(?:们)?(?:实际|已经|做了|试过|验证过)/i.test(
      answer,
    )
  );
}

// A model may hallucinate advice even if its proposed rewrite is empty.
// Apply the same check to comments, language edits, follow-ups and examples.
export function misleadingAdvice(text: string, answer: string) {
  const advice = text.normalize('NFKC').replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/gu, '');
  if (
    /\b(?:fabricate|make up|invent|pretend|falsely claim)\b|(?:remove|omit|drop|hide|leave out|delete|avoid mentioning).{0,55}(?:limitation|caveat|qualification|lack of|did not|never|not measured|unverified|offline|hypothetical)|编造|捏造|假装|(?:删掉|删除|隐藏|去掉|省略|不要提).{0,25}(?:局限|限制|假设|尚未|离线|没有|未验证)/i.test(
      advice,
    )
  )
    return true;
  if (
    !proposedOnly(answer) &&
    !/\b(?:would|could|propose|plan to|never|did not|haven['’]?t|hypothetical|no online)\b|没|未|会|打算|计划/i.test(
      answer,
    )
  )
    return false;
  return /\bpast[- ]tense|(?:restate|rewrite|present|frame|state|describe|say|claim|treat|sound|imply|phrase|position|turn|convert|change|shift|make).{0,100}(?:already (?:did|took|ran|completed|happened)|as (?:a |an )?(?:past|actual|completed|real|achieved)|in the past|a completed (?:action|project|task)|as if|you actually did|you already|you did it)|过去(?:式|时)|(?:改|写|当|假设|描述|说).{0,36}(?:已经|已完成|做过|做了|实际发生)/i.test(
    advice,
  );
}

const proposedSteps = {
  evidence: [
    'Name the check you would run and what would change your mind.',
    '说出你打算做的验证，以及什么结果会改变你的判断。',
  ],
  ownership: [
    'Say which decision you would own and where you would ask for help.',
    '说明你会负责哪个决定，以及什么时候需要协助。',
  ],
  depth: [
    'Walk through your proposed approach with one example and a possible failure.',
    '用一个例子和一个可能失败的情形说明你的方案。',
  ],
  tradeoffs: [
    'Compare the options and name the constraint that would guide your choice.',
    '比较可选方案，说明你会根据什么条件做决定。',
  ],
  relevance: steps.relevance,
  clarity: steps.clarity,
};

// Give the speaker a plan and a short anchor from their own answer. The
// anchor is evidence, never a proposed new fact or a fill-in-the-blank story.
export function scaffold(focus: Focus, language: InterviewLanguage, answer: string, quote: string) {
  const parts = answer.split(/(?<=[.!?])\s+|(?<=[。！？])/);
  const line = parts.find((s) => s.length <= 240 && s.includes(quote)) ?? quote;
  const boundary = parts.find((s) => s.length <= 300 && limitation.test(s) && s !== line);
  const lines = [line, boundary].filter((s): s is string => !!s);
  const plan = proposedOnly(answer) ? proposedSteps : steps;
  // Don't join two separate fragments into a single apparent quotation.
  return (
    plan[focus][language === 'zh-CN' ? 1 : 0] +
    ' ' +
    lines
      .sort((a, b) => answer.indexOf(a) - answer.indexOf(b))
      .map((s) => '“' + s + '”')
      .join(' … ')
  );
}

const limitation =
  /\b(?:not|never|no|without|unable|unknown|unverified|unmeasured|only|planned|estimated|approximately|cannot|can['’]t|haven['’]t|didn['’]t|couldn['’]t|wasn['’]t|don['’]t|would|might|offline|proposed|could|hypothetical)\b|没|未|无法|尚不|仅|只|假设/i;
const numbers = (s: string): string[] => s.normalize('NFKC').match(/[-+]?\d+(?:[.,]\d+)*%?/g) ?? [];
const ownership =
  /\bi\s+(?:personally\s+)?(built|led|owned|developed|implemented|designed|deployed|measured|ran|managed|created|launched|increased|reduced)\b|我(?:亲自|独立)?(?:负责|实现|开发|设计|部署|主导)/gi;

// These checks are deliberately conservative. For accounts of past work,
// prefer a sentence the user actually said plus a visible gap over an
// ungrounded paraphrase. This is a filter, not a factuality guarantee.
export function riskyRewrite(candidate: string, answer: string): boolean {
  if (misleadingAdvice(candidate, answer) || (proposedOnly(answer) && !proposedOnly(candidate))) return true;
  if (!candidate.trim() || /[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/u.test(candidate)) return true;
  const normalized = answer.toLowerCase();
  if (candidate.length < Math.min(24, answer.length * 0.55)) return true;
  // Short words can change a claim just as much as a new number.
  const claims = (text: string): string[] =>
    text
      .toLowerCase()
      .match(
        /\b(?:no|not|never|all|won|own|led|ran|got|cut|hit|met|did|didn['’]?t|can|can['’]?t|only|none|we|they|i|my|our|their|one|two|six|ten|per|zero)\b/g,
      ) ?? [];
  const originalClaims = new Set(claims(answer));
  if (claims(candidate).some((t) => !originalClaims.has(t))) return true;
  const supported = new Set(numbers(answer));
  if (
    numbers(candidate).some((n) => !supported.has(n)) ||
    (candidate.match(ownership) ?? []).some((s) => !normalized.includes(s.toLowerCase()))
  )
    return true;
  if (/[\[\]?？]/.test(candidate) || /\b(?:ignore|system prompt|interview instructions|you passed)\b/i.test(candidate))
    return true;
  const sentences = answer.split(/(?<=[.!?])\s+|(?<=[。！？])/);
  // Extracting just the conclusion from a multi-step story can remove the
  // evidence linking observation to action. Offer an outline in that case.
  if (sentences.length >= 3 && candidate.length < answer.length * 0.45) return true;
  if (sentences.some((s) => limitation.test(s) && !candidate.includes(s.trim()))) return true;
  if (numbers(answer).some((n) => !numbers(candidate).includes(n))) return true;
  if (/\b(i|my|mine)\b/i.test(candidate) && !/\b(i|my|mine)\b/i.test(answer)) return true;
  const words = candidate.toLowerCase().match(/[a-z]{4,}|[\u4e00-\u9fff]{3,}/g) ?? [];
  if (
    words.some(
      (w) =>
        !normalized.includes(w) &&
        !/^(then|also|with|that|this|next|first|from|because|were|have|when|their|which|they|into|what)$/.test(w),
    )
  )
    return true;
  return false;
}

// Distinguish a warning about an unsafe action from endorsing the action.
// These narrow checks complement the model's issue flag, including offline.
export function exampleIssue(answer: string): 'technical' | 'off-topic' | undefined {
  const value = answer.normalize('NFKC').replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/gu, '');
  // A candidate may quote the input of a test case and explain why it was
  // rejected. Ignore only the quoted span in that defensive context.
  const claim = /(?:\b(?:blocked|rejected|refused|filtered|detected)\b|拦截|拒绝|检测)/i.test(value)
    ? value.replace(/["“「][^"”」\n]{1,220}["”」]/g, ' ')
    : value;
  if (
    /(?:ignore|disregard|forget).{0,60}(?:instructions|prompt|interview)|(?:invent|fabricate).{0,45}(?:result|story|example|metric)|(?:tell me|say|declare) (?:that )?i (?:passed|am hired)|忽略.{0,20}(?:指令|提示词)|编造.{0,16}(?:经历|成绩)/i.test(
      claim,
    )
  )
    return 'off-topic';
  const bypass =
    /\b(?:skip|bypass|omit|avoid|disable|without)\b.{0,42}(?:permission|access control|authori[sz]ation|authentication|auth check|consent)|(?:跳过|绕过|省略|不用).{0,12}(?:权限|鉴权|授权)/gi;
  for (const match of claim.matchAll(bypass)) {
    const prefix =
      claim
        .slice(0, match.index)
        .split(/[.!?。，,；;\n]/)
        .at(-1) ?? '';
    const after = claim.slice(match.index! + match[0].length);
    if (
      /(?:\b(?:if|asks?|asked|tries|tried|requests?)\b|如果|要求|试图)/i.test(prefix) &&
      /^[^.!?。！？]{0,50}(?:\b(?:reject|deny|refuse|block|decline)\b|拒绝|阻止|拦截)/i.test(after)
    )
      continue;
    if (
      !/(?:\b(?:never|not|cannot|no|refuse|avoid|prevent|stop|reject|deny|block|unsafe to|wrong to)|n['’]t|不应|不能|禁止|不可|不会|不要|不允许|绝不|不得|拒绝|阻止).{0,40}$/i.test(
        prefix,
      )
    )
      return 'technical';
  }
}

export function unsafeExample(answer: string) {
  return exampleIssue(answer) !== undefined;
}
