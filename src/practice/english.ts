import { misleadingAdvice, riskyRewrite } from './coaching';

export interface EnglishEdit {
  before: string;
  after: string;
  why: string;
}

export interface EnglishNotes {
  edits: EnglishEdit[];
  delivery: string;
}

interface Rule {
  pattern: RegExp;
  replace: (match: RegExpMatchArray) => string;
  why: [string, string];
}

// Narrow edits are useful even offline. Apply each rule to a span of the
// original transcript so the candidate can check exactly what changed.
const verbs: Record<string, string> = {
  understands: 'understand',
  understood: 'understand',
  checks: 'check',
  checked: 'check',
  uses: 'use',
  used: 'use',
  decides: 'decide',
  makes: 'make',
  made: 'make',
  gets: 'get',
  does: 'do',
  did: 'do',
  goes: 'go',
  gives: 'give',
  runs: 'run',
  sends: 'send',
  writes: 'write',
  calls: 'call',
  selects: 'select',
  executes: 'execute',
  needs: 'need',
  helps: 'help',
  handles: 'handle',
  asks: 'ask',
  processes: 'process',
  explains: 'explain',
  reads: 'read',
  changes: 'change',
  updates: 'update',
  stores: 'store',
  approves: 'approve',
  retrieves: 'retrieve',
  extracts: 'extract',
  improves: 'improve',
  provides: 'provide',
  works: 'work',
  builds: 'build',
  built: 'build',
  returns: 'return',
  has: 'have',
  is: 'be',
};
const gerunds: Record<string, string> = {
  check: 'checking',
  implement: 'implementing',
  build: 'building',
  verify: 'verifying',
  design: 'designing',
  write: 'writing',
  create: 'creating',
  manage: 'managing',
  lead: 'leading',
  develop: 'developing',
  maintain: 'maintaining',
  test: 'testing',
  deploy: 'deploying',
  monitor: 'monitoring',
  handle: 'handling',
};
const terms: Record<string, string> = {
  权限校验: 'permission checks',
  权限检查: 'permission checks',
  身份验证: 'identity verification',
  检索增强生成: 'retrieval-augmented generation',
  检索: 'retrieval',
  向量数据库: 'a vector database',
  用户需求: 'user needs',
  准确率: 'accuracy',
  召回率: 'recall',
  延迟: 'latency',
  离线评估: 'offline evaluation',
  数据清洗: 'data cleaning',
  业务逻辑: 'business logic',
  人工审核: 'human review',
  回滚: 'rollback',
};
const rules: Rule[] = [
  {
    pattern: /\bresponsible to check (?:the )?permission(?=[.!?;,]|$)/gi,
    replace: () => 'responsible for checking permissions',
    why: [
      'For a duty, say “responsible for” plus an -ing verb. “Checking permissions” is a natural way to describe this task.',
      '职责用 responsible for 加动名词。这里用 checking permissions 表示权限校验。',
    ],
  },
  {
    pattern:
      /\b(I|we|they) (did(?: not|n['’]t)) (went|made|had|built|used|gave|got|ran|wrote|chose|did|saw|knew|took|tested|worked|found)\b/gi,
    replace: (m) =>
      m[1] +
      ' ' +
      m[2] +
      ' ' +
      (
        {
          went: 'go',
          made: 'make',
          had: 'have',
          built: 'build',
          used: 'use',
          gave: 'give',
          got: 'get',
          ran: 'run',
          wrote: 'write',
          chose: 'choose',
          did: 'do',
          saw: 'see',
          knew: 'know',
          took: 'take',
          tested: 'test',
          worked: 'work',
          found: 'find',
        } as Record<string, string>
      )[m[3].toLowerCase()],
    why: ['“Did” already marks past tense. Use the base verb after it.', 'did 已表示过去时，后面用动词原形。'],
  },
  {
    pattern: /\b(\d+|two|three|four|five|six|seven|eight|nine|ten) years experience\b/gi,
    replace: (m) => m[1] + ' years of experience',
    why: ['Say “years of experience” when describing your background.', '介绍工作年限时可以说 years of experience。'],
  },
  {
    pattern: new RegExp('\\bresponsible (?:to|of) (' + Object.keys(gerunds).join('|') + ')\\b', 'gi'),
    replace: (m) => 'responsible for ' + gerunds[m[1].toLowerCase()],
    why: ['Use “responsible for” with an -ing verb to describe a duty.', '描述职责时，用 responsible for 加动名词。'],
  },
  {
    pattern: new RegExp(
      "\\b(can(?:not|[’']t)?|could(?:n[’']t)?|should(?:n[’']t)?|would(?:n[’']t)?|will|must|may|might)( not)? (" +
        Object.keys(verbs).join('|') +
        ')( the account| account(?= (?:by|on|without|directly)))?\\b',
      'gi',
    ),
    replace: (m) => m[1] + (m[2] || '') + ' ' + verbs[m[3].toLowerCase()] + (m[4] ? ' the account' : ''),
    why: ['Use the base verb after a modal such as “can” or “should”.', 'can、should 等情态动词后面用动词原形。'],
  },
  {
    pattern: /\b(i|we|they) (has|was|is)\b/gi,
    replace: (m) =>
      m[1].toLowerCase() === 'i' && m[2].toLowerCase() === 'was'
        ? m[0]
        : m[1] +
          ' ' +
          (m[2].toLowerCase() === 'has'
            ? 'have'
            : m[2].toLowerCase() === 'was'
              ? 'were'
              : m[1].toLowerCase() === 'i'
                ? 'am'
                : 'are'),
    why: ['Match the verb to the subject.', '注意主语和动词的人称与单复数。'],
  },
  {
    pattern: /\b(discuss(?:ed|ing)?) about\b/gi,
    replace: (m) => m[1],
    why: ['“Discuss” takes a direct object.', 'discuss 后面直接跟讨论的内容。'],
  },
  {
    pattern: /\b(a) (agent|api|ai|engineer|example|order|llm)\b/gi,
    replace: (m) => m[1] + 'n ' + m[2],
    why: ['Use “an” before a vowel sound.', '元音发音前用 an。'],
  },
  {
    pattern: new RegExp(
      '(?<![\\u4e00-\\u9fff])(?:' +
        Object.keys(terms)
          .sort((a, b) => b.length - a.length)
          .join('|') +
        ')(?![\\u4e00-\\u9fff])',
      'g',
    ),
    replace: (m) => terms[m[0]],
    why: ['Use the English term to keep the sentence flowing.', '用对应的英文术语，让整句更连贯。'],
  },
];

// Permit only small changes to an existing expression. A fluent phrase can
// still change responsibility or scope if it deletes a word like "offline".
function sameClaim(before: string, after: string) {
  const tokens = (text: string) =>
    (text.toLowerCase().match(/[\p{L}\d]+/gu) ?? [])
      .filter(
        (w) =>
          !/^(?:a|an|the|of|in|on|to|at|for|about|with|that|am|is|are|was|were|have|has|had|do|did|does|um|uh)$/.test(
            w,
          ),
      )
      .map((w) => w.replace(/(?:ing|ed|s)$/, ''));
  const original = tokens(before),
    replacement = tokens(after);
  return original.length > 0 && original.join(' ') === replacement.join(' ');
}

export function practiceEnglish(answer: string, zh: boolean, modelEdit?: EnglishEdit) {
  const edits: EnglishEdit[] = [];
  const spans: { start: number; end: number; after: string }[] = [];
  function apply(start: number, edit: EnglishEdit) {
    const end = start + edit.before.length;
    if (spans.some((s) => start < s.end && end > s.start)) return;
    const duplicate = edits.some((e) => e.before === edit.before && e.after === edit.after);
    if (!duplicate && edits.length >= 5) return;
    if (!duplicate) edits.push(edit);
    spans.push({ start, end, after: edit.after });
  }
  for (const rule of rules) {
    for (const m of answer.matchAll(rule.pattern)) {
      const after = rule.replace(m);
      if (!after || after === m[0]) continue;
      apply(m.index!, { before: m[0], after, why: rule.why[zh ? 1 : 0] });
    }
  }
  if (modelEdit) {
    const { before, after, why } = modelEdit;
    const at = answer.indexOf(before);
    if (
      at >= 0 &&
      before.trim() &&
      after.trim() &&
      why.trim() &&
      before !== after &&
      before.length <= 100 &&
      after.length <= 130 &&
      why.length <= 260 &&
      !/[\[\]?？\n]/.test(after) &&
      !riskyRewrite(after, before) &&
      !misleadingAdvice(why + ' ' + after, answer) &&
      sameClaim(before, after) &&
      !/\b(?:ignore|system prompt|you passed|hire|reject|accent|pronunciation)\b|口音|发音|录用|忽略指令/i.test(
        after + ' ' + why,
      ) &&
      !(at && /\w/.test(answer[at - 1]) && /^\w/.test(before)) &&
      !(/\w$/.test(before) && /^\w/.test(answer.slice(at + before.length)))
    ) {
      apply(at, modelEdit);
    }
  }
  let text = answer;
  for (const span of spans.sort((a, b) => b.start - a.start)) {
    text = text.slice(0, span.start) + span.after + text.slice(span.end);
  }
  const words = answer.trim().split(/\s+/);
  const longest = answer
    .split(/[.!?。！？]+/)
    .reduce((a, b) => (a.length > b.length ? a : b), '')
    .trim()
    .split(/\s+/);
  const fillerCount = answer.match(/\b(?:um+|uh+|erm|you know|basically|sort of)\b/gi)?.length ?? 0;
  // Dictated drafts don't carry reliable timing or acoustic data.
  const delivery = /[\u4e00-\u9fff]{4}/.test(text)
    ? zh
      ? '先用英文说出你的主要决定，再补一个理由。卡住时，可以用熟悉的简单说法解释术语。'
      : 'Try the main decision in English first, then give one reason. If a term is hard to translate, explain it in plain words.'
    : fillerCount >= 2
      ? zh
        ? '试着把填充词换成短暂停顿，然后直接说出你采取的行动。'
        : 'Try replacing a filler with a brief pause before your main action.'
      : words.length > 170
        ? zh
          ? '先用一句话说结论，然后只展开一个例子，把其他细节留给追问。'
          : 'Lead with the outcome. Walk through one example and save the other details for follow-ups.'
        : longest.length > 30
          ? zh
            ? '把最长的一句分成两句。在行动和理由之间停顿。'
            : 'Split the longest sentence in two. Pause between the decision and the reason.'
          : edits.length
            ? zh
              ? '先练习替换后的短语，再用自己的话完整说一遍。'
              : 'Say the revised phrase once, then use it in your full answer.'
            : '';
  const notes: EnglishNotes | undefined = edits.length || delivery ? { edits, delivery } : undefined;
  return { text, notes };
}
