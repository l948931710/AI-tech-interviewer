import { proposedOnly } from '../src/practice/coaching';
import type { coachInput } from '../src/practice/session';

type Input = ReturnType<typeof coachInput>;

// A small local model can output a negative enum next to a completely
// affirmative sentence. Require some stated fault before showing the
// label. A phrase like "prevent incorrect orders" describes a goal.
export function describesFault(observation: string) {
  const statement = observation
    .replace(/\b(?:to )?(?:avoid|prevent|block|guard against|reject)(?:s|ing)?\b[^,.!?]*/gi, '')
    .replace(/(?:避免|防止|拒绝)[^，。！？]*/g, '');
  return /\b(?:unsafe|incorrect|wrong|false|invalid|insecure|cannot|can['’]?t|does not|doesn['’]?t|missing|misses|lacks?|ignores?|overlooks?|confuses?|conflates?|omits?|skips?|bypasses?|vulnerab\w*|fail\w*|errors?|flaws?|leaks?|exposes?|violate\w*)\b|不安全|不正确|错误|不能|缺少|忽略|混淆|绕过|跳过|无法|遗漏|泄露|风险|漏洞|违反/i.test(
    statement,
  );
}

// The evidence ID only constrains one field. A second quote in a question
// or a comment must have a source, too. Never treat apostrophes in words as
// quote delimiters, and never use the model's own prose as the source.
export function ungroundedQuote(line: string, input: Input) {
  const quotes = line.matchAll(
    /"([^"\n]+)"|“([^”\n]+)”|「([^」\n]+)」|(?<![\p{L}\p{N}])['‘](.+?)['’](?![\p{L}\p{N}])/gu,
  );
  const attributed =
    /\b(?:mean by|you (?:said|mentioned|called|wrote|described)|your (?:words?|phrase))\b|你(?:说|提到|写|讲|用)/i.test(
      line,
    );
  const sources = [input.answer, input.previousAttempt, ...input.history.map((t) => t.answer)];
  if (!attributed) sources.push(input.question, input.clarification ?? '', ...input.history.map((t) => t.question));
  const clean = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/gu, ' ').trim();
  for (const match of quotes) {
    const phrase = clean(match.slice(1).find(Boolean) ?? '').replace(/[,.!?。，！？]+$/u, '');
    if (phrase && !sources.some((source) => clean(source).includes(phrase))) return true;
  }
  return false;
}

// Asking why a past choice was made and asking how someone would choose
// today are distinct turns. Only intervene on an unambiguous plan. Leave
// mixed questions and explicit disclaimers to the coach.
export function planForPastQuestion(input: Input) {
  const { question, answer } = input;
  if (
    /\b(?:would|could|might|today|next time)\b|现在|下次|假如|如果/i.test(question) ||
    !/^(?:(?:i|we) (?:would|could|might|will|plan to|propose)\b|(?:i|we)['’]ll\b|我(?:们)?(?:会|打算|计划|准备))/i.test(
      answer.trim(),
    ) ||
    !proposedOnly(answer) ||
    /\b(?:because|originally|chose|decided|selected|picked|couldn['’]?t|didn['’]?t|did not|don['’]?t|had|was|were)\b|因为|当时|以前|没有|选了/i.test(
      answer,
    )
  )
    return;
  if (
    /\b(?:why did (?:you|your team|the team)|how did you (?:decide|choose|pick|select)|what (?:made|led) you (?:decide|choose|pick|to))\b|(?:你|你们)(?:当时)?为什么(?:会)?(?:选|用|决定)|当时(?:为什么|怎么决定)/i.test(
      question,
    )
  )
    return 'decision';
  if (
    /\b(?:how did (?:you|your team) (?:measure|evaluate|test|verify|check|compare|validate)|what (?:results? did you|did you (?:observe|measure|find)|(?:was|were) the (?:results?|outcomes?|impact))|did (?:you|your team) (?:measure|test|check|verify))\b|当时(?:是)?(?:怎么|如何)(?:衡量|验证|对比|测试)|实际(?:测了什么|结果)|(?:当时|最终)的?结果是什么/i.test(
      question,
    )
  )
    return 'measurement';
}

// Count content words in a direct instruction. “Verify the user's ownership”
// adds nothing to “the server must verify ownership”. A request for reasoning,
// an exception or a new constraint should still reach the candidate.
function actions(line: string) {
  const words = line.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  return new Set(
    words
      .filter(
        (w) => !/^(?:a|an|the|s|of|with|by|in|for|and|from|to|their|your|user|on|at|would|could|must|should)$/.test(w),
      )
      .map((w) =>
        w
          .replace(/^(compar|verif|check|replay|validat|confirm|normaliz|investigat)(?:e|y|ing|ying|ed|s)?$/, '$1')
          .replace(/^ownership$/, 'owner'),
      ),
  );
}

export function repeatedInstruction(line: string, input: Input) {
  const detail = line.replace(/^(?:start by |begin by |try to |you (?:could|should) )/i, '');
  if (!/^(?:compar|verif|check|replay|validat|confirm|normaliz|investigat)/i.test(detail)) return false;
  const request = actions(detail);
  const answer = actions(input.answer);
  // A "verify ... by comparing ..." instruction spells out its own check.
  if (/^verify .{1,55} by comparing /i.test(detail)) request.delete('verif');
  // Comparing an account to the record owner is itself an ownership
  // check. Keep any request that adds a new time, condition or actor.
  if (answer.has('compar') && answer.has('owner') && answer.has('account') && request.has('owner')) {
    answer.add('verif');
    answer.add('check');
  }
  return request.size >= 2 && [...request].every((word) => answer.has(word));
}

export function replayedEvidence(answer: string) {
  return (
    /\b(?:context|passage|paragraph|prompt|retriev\w*)\b|上下文|段落|提示词|检索/i.test(answer) &&
    /missing|cut off|truncat|丢失|缺失|截断/i.test(answer) &&
    !/wouldn['’]?t|would not|never|不会|不打算/i.test(answer) &&
    /\b(?:replay|restore|restored|rerun|re-run|retry)\b|重试|回放|还原|重跑/i.test(answer)
  );
}

export function refineAgentProbe(question: string, input: Input, duplicate: boolean) {
  if (input.track !== 'agents' || input.introduction) return question;
  const a = input.answer;
  const zh = input.language === 'zh-CN';
  if (
    /\b(?:server|backend|api)\b[^.!?]{0,55}\b(?:ownership|permissions?|authorization)\b|(?:服务端|后端).{0,16}(?:权限|归属)/i.test(
      a,
    ) &&
    /(?:\bhow (?:(?:would|does|should) the (?:model|llm)|the (?:model|llm) (?:would|should|handles?))|模型如何|模型怎么).*(?:ownership|permissions?|authori[sz]ation|权限|归属)/i.test(
      question,
    )
  )
    return zh
      ? '如果当前账号和记录的所有者不同，服务端应该怎么处理？'
      : 'How should the server handle a mismatch between the account and the record?';
  if (
    /variants?|product codes?|型号|产品编号/i.test(a) &&
    /confirm|ask|clarif|确认|澄清/i.test(a) &&
    /out of stock|unavailable|not available|无货|缺货/i.test(question) &&
    !/stock|inventory|availab|库存|缺货/i.test(a + ' ' + input.question)
  )
    return zh
      ? '你会请客户核对哪条信息来区分两个型号？'
      : 'Which detail would you ask the customer to check to tell the variants apart?';
  if (
    replayedEvidence(a) &&
    ((duplicate && /\b(?:replay|rerun|restore|retry)\b|回放|重试|重跑|还原/i.test(question)) ||
      /(?:how would you (?:handle|respond|deal)|what would you do if).{0,95}(?:missing|truncated|cut off)|(?:截断|缺失).{0,8}怎么办|why (?:you )?(?:wouldn['’]?t|would not|didn['’]?t|did not) (?:you )?(?:replay|rerun|restore|retry)|为什么不(?:回放|重试|还原|重跑)/i.test(
        question,
      )) &&
    !/\b(?:still|again|other|also|after|despite)\b|仍|还是|又/i.test(question)
  )
    return zh
      ? '补全原文后回答仍然错误，你下一步会查什么？'
      : 'If the answer were still wrong with the full text, what would you check next?';
  return question;
}

// A correct quote ID doesn't guarantee that the coach read this turn.
// Look for a distinctive word sequence found only in a previous answer.
// Explicit comparisons and terms repeated by the current speaker are valid.
export function copiesEarlierAnswer(line: string, input: Input) {
  if (!line || (!input.previousAttempt && !input.history.length)) return false;
  if (
    /\b(?:earlier|previous(?:ly)?|last time|before you|in contrast|unlike|build(?:s|ing)? on)\b|上一(?:次|题|轮)|刚才|之前|上次|先前|相比/i.test(
      line,
    )
  )
    return false;
  const words = (s: string) =>
    (
      s
        .normalize('NFKC')
        .toLowerCase()
        .match(/[\p{Script=Han}]|[a-z0-9]+/gu) ?? []
    ).filter(
      (word) => !/^(?:a|an|the|i|we|you|your|would|should|could|can|to|of|for|then|and|with|in|is|it|that)$/.test(word),
    );
  const phrase = (s: string) => ' ' + words(s).join(' ') + ' ';
  const text = words(line);
  if (text.length < 4) return false;
  const current = [input.answer, input.question, input.clarification ?? ''].map(phrase).join('\n');
  const earlier = [input.previousAttempt, ...input.history.map((h) => h.answer)].map(phrase).join('\n');
  for (let i = 0; i <= text.length - 4; i++) {
    const size = /\p{Script=Han}/u.test(text[i]) ? 8 : 4;
    if (i + size > text.length) continue;
    const fragment = ' ' + text.slice(i, i + size).join(' ') + ' ';
    if (earlier.includes(fragment) && !current.includes(fragment)) return true;
  }
  return false;
}

// A schema-compliant string can still be a copy of the prompt. Avoid
// filtering genuine writing suggestions such as "Start with a verb".
export function echoesInstruction(line: string) {
  return /^\s*(?:whyItMatters|tryNext|englishWhy|followUp|evidence ID|action verb)\s*[:：]|\b(?:quoteChoices|action verb to add|detail to add when rehearsing|select an evidence ID|begin with ["“]?you["”]? and limit)\b|(?:动作|行动)动词开头/i.test(
    line,
  );
}
