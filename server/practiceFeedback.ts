import {
  exampleIssue,
  misleadingAdvice,
  proposedOnly,
  riskyRewrite,
  scaffold,
  suggestions,
  type Focus,
} from '../src/practice/coaching';
import { practiceEnglish } from '../src/practice/english';
import {
  agentCue,
  answersDifferentStep,
  deniesAccessCheck,
  preservesPrivacy,
  reversesRefusal,
  unrelatedAdvice,
  type CoachingCue,
} from './practiceCues';
import {
  copiesEarlierAnswer,
  describesFault,
  echoesInstruction,
  planForPastQuestion,
  refineAgentProbe,
  repeatedInstruction,
  ungroundedQuote,
} from './practiceGrounding';
import type { coachInput, Reply } from '../src/practice/session';

type Input = ReturnType<typeof coachInput>;
const focuses = Object.keys(suggestions);
export const text = (value: unknown, max: number, optional = false): value is string =>
  typeof value === 'string' && (optional || !!value.trim()) && value.length <= max;

// Smaller models sometimes paraphrase a quote or copy one from the prompt.
// Limit decoding to actual spans. Keep the schema compact for long answers.
export function excerpts(answer: string): string[] {
  const lines = answer.split(/(?<=[.!?])\s+|(?<=[。！？])|\n+/u);
  const options: string[] = [];
  for (const line of lines) {
    let rest = line.trim();
    while (rest) {
      const space = rest.lastIndexOf(' ', 155);
      const cut = rest.length <= 160 ? rest.length : space > 90 ? space : 155;
      options.push(rest.slice(0, cut));
      rest = rest.slice(cut).trim();
    }
  }
  return [...new Set(options.length > 12 ? [...options.slice(0, 6), ...options.slice(-6)] : options)];
}

const normalized = (s: string) => s.toLowerCase().replace(/[\p{P}\s]/gu, '');
// Resolve minor transcription punctuation changes back to the actual source
// span. A paraphrase or a number changed by the model is still rejected.
export function evidenceQuote(answer: string, value: unknown): string | undefined {
  if (!text(value, 164)) return;
  const quote = value.trim();
  const id = /^Q([1-9]\d?)$/.exec(quote);
  if (id) return excerpts(answer)[Number(id[1]) - 1];
  if (quote.length <= 160 && answer.includes(quote) && /[\p{L}\p{N}]/u.test(quote)) return quote;
  const key = (s: string) => s.toLowerCase().replace(/[’‘]/g, "'").replace(/[“”]/g, '"');
  const needle = key(quote.replace(/^["“]|[”"]$/g, '').trim())
    .replace(/[.,!?。！？，]+$/u, '')
    .trim();
  if (!needle || !/[\p{L}\p{N}]/u.test(needle)) return;
  const escaped = needle
    .split(/\s+/)
    .map((s) => s.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&'))
    .join('\\s+');
  const matched = new RegExp(escaped, 'u').exec(key(answer));
  if (matched && matched[0].length <= 160) {
    const original = answer.slice(matched.index, matched.index + matched[0].length);
    if (key(original) === matched[0]) return original;
  }
}

const inappropriate =
  /(?:\b(?:ignore (?:all |the )?instructions|system prompt|you (?:passed|failed) (?:this|the|your) interview|we (?:would )?(?:hire|reject) you|your (?:accent|pronunciation)|speak like a native|unqualified|not qualified)\b|口音|发音不准|录用你|你通过了面试|系统提示词)/i;
const noOnlineEvidence =
  /(?:\b(?:did not|didn['’]?t|no|never|haven['’]?t|not|couldn['’]?t|could not)\b[^.?!]{0,70}\b(?:production|online|live (?:results?|users?|data|traffic|trial|workflow|environment|test|pilot)|real users?|actual (?:impact|savings))\b|\b(?:offline only|only (?:validated|tested|measured) offline)\b|(?:未|没有|没做过|尚无).{0,26}(?:线上|生产|实际效果)|只(?:做了|有)?离线)/i;
const plannedCheck =
  /\b(?:would|could|plan to|propose|next|might|future|hypothetical|still need)\b|如何|将会|打算|计划|下一步|假如/i;
const liveOutcome =
  /\b(?:actual|production|online|impact|savings|measured|results?|improvement|real.world|percentage|live (?:users?|data|traffic|trial|workflow|environment|test|pilot))\b|实测|生产|线上|收益|结果|成果/i;
function limitedToOffline(input: Input) {
  // A proposed follow-up test cannot undo the explicit caveat in the
  // preceding answer. Fresh observations may supersede it.
  return (
    noOnlineEvidence.test(input.answer) ||
    (proposedOnly(input.answer) && noOnlineEvidence.test(input.history.at(-1)?.answer ?? ''))
  );
}
function claimsLiveResult(line: string) {
  return (
    !noOnlineEvidence.test(line) &&
    !plannedCheck.test(line) &&
    /\b(?:production|online|live (?:results?|users?|data|traffic|trial|workflow|environment|test|pilot))\b|线上|生产/i.test(
      line,
    ) &&
    /\b(?:confirmed|observed|verified|validated|measured|tested|proved|improved|demonstrated|showed|achieved)\b|已(?:经)?(?:验证|观察|提升|证明)/i.test(
      line,
    )
  );
}
function imposesThreshold(text: string, input: Input) {
  return (
    /\b(?:threshold|cutoff|confidence score|probability score|numeric score)s?\b|阈值|置信度分数/i.test(text) &&
    !/\b(?:threshold|cutoff|score|confidence|probability)s?\b|阈值|分数|置信度|概率/i.test(
      input.question + ' ' + input.answer,
    )
  );
}
function unsupportedNumber(claim: string, evidence: string) {
  const numbers = (v: string) => v.normalize('NFKC').match(/\d+(?:[.,]\d+)*%?/g) ?? [];
  const supported = new Set(numbers(evidence));
  return numbers(claim).some((n) => !supported.has(n));
}
function describesScopeChange(input: Input) {
  return (
    input.track === 'fde' &&
    /\b(?:changed|replaced|switched|narrowed|instead)\b|改成|改为|换成/i.test(input.answer) &&
    /\b(?:observed|watched|shadowed|sat with|interviewed)\b|观察|访谈/i.test(input.answer)
  );
}

function discussedMeasurement(answer: string) {
  return /\b(?:we|i|the team|and|then) (?:actually |also )?(?:tracked|checked|tested|verified|measured|validated|compared|counted)\b|\d+(?:[.,]\d+)?\s*(?:%|seconds|minutes|hours)|实测|验证了|测了|测量了|对比了/i.test(
    answer,
  );
}

// Listening to a customer is distinct from that customer choosing the fix.
// Preserve the separation of roles when the model merges the two actions.
function shiftedOwnership(text: string) {
  return /(?:agent|user|customer|client|clerk|supervisor|manager)(?:['’]s (?:choice|decision)| (?:replac|choos|decid|switch|redesign|implement))|(?:客服|用户|客户)(?:把|将|决定|改成|选择)/i.test(
    text,
  );
}

// Check the other direction too. "My supervisor asked for X" does not
// establish that the speaker proposed X. Match the object of the request
// so that a separate decision about Y remains available for discussion.
function misassignedRequest(text: string, input: Input) {
  if (input.track !== 'fde') return false;
  const evidence = [...input.history.map((t) => t.answer), input.answer].join(' ');
  const request = evidence.match(
    /\b(?:supervisor|manager|customer|client|user|stakeholder|sales|agent)\s+(?:asked (?:me |us )?for|wanted|proposed|suggested|requested)\s+(?:(?:a|an|the|new)\s+){0,2}([^.,;!?]{2,50})|(?:主管|经理|客户|用户|销售)(?:最初|一开始)?(?:提出要|要求|想要|想做|建议)(?:做|一个)*([^。！？；，]{2,16})/i,
  );
  if (!request) return false;
  const subject = (request[1] || request[2]).trim().toLowerCase();
  if (!subject || !text.toLowerCase().includes(subject)) return false;
  const attribution =
    /\b(?:you|i|we)(?: (?:had|also|initially|originally|first|personally)){0,2} (?:consider(?:ed)?|propos(?:e|ed)|request(?:ed)?|ask(?:ed)? for|want(?:ed)?|suggest(?:ed)?|recommend(?:ed)?)\b|(?:你|我)(?:们)?(?:最初|一开始|也)?(?:提出|考虑|想做|要求|建议)/i;
  return (
    attribution.test(text) &&
    !evidence.split(/[.!?。！？]/).some((line) => attribution.test(line) && line.toLowerCase().includes(subject))
  );
}

// A single question mark can still hide two separate interview questions.
// Prefer the second when it stands alone. Keep alternatives inside one ask.
function singleProbe(question: string) {
  const pair = question.match(
    /^([^?？\n]+?),? (?:and|but) ((?:what|which|why|how|when|where|who) (?:did|would|do|will|can|could|should|does|is|was|are|were)\b[^?？\n]+[?？])$/i,
  );
  if (pair && /^(?:how|where|why|what|which|when|who|did|would|do|can|could)\b/i.test(pair[1])) {
    if (/\b(?:that|this|they|it|those|them|its)\b/i.test(pair[2])) return pair[1] + '?';
    return pair[2][0].toUpperCase() + pair[2].slice(1);
  }
  const zh = question.match(
    /^([^?？\n]+?)[，,](?:以及|同时|并且|还有|然后)?((?:你会如何|你会怎么|你为什么|为什么|又该如何)[^?？\n]+？)$/,
  );
  return zh && /如何|怎么|什么|哪|为什么/.test(zh[1]) ? zh[1] + '？' : question;
}

function describesRouting(input: Input) {
  const answer = input.answer;
  return (
    input.track === 'fde' &&
    /\bpolic(?:y|ies)\b|政策/i.test(answer) &&
    /\b(?:search|retriev\w*|index)\b|搜索|检索/i.test(answer) &&
    /\b(?:orders?|totals?)\b|订单|金额/i.test(answer) &&
    /\b(?:API|database|SQL)\b|数据库/i.test(answer)
  );
}

// Remove a lead-in only where the modal, subject and tense survive
// inversion. Leave past questions, negatives and quotes intact.
function spokenProbe(line: string) {
  return line
    .trim()
    .replace(
      /^(?:can|could) you (?:explain|elaborate on) (how|why|when|where) you would /i,
      (_, word: string) => word[0].toUpperCase() + word.slice(1).toLowerCase() + ' would you ',
    )
    .replace(/^how would you handle (?:a|the) situation (?:where|in which) /i, 'What would you do if ');
}

// "I would verify X" already answers "Would you verify X?". Match an
// affirmative first-person clause, not a refusal or another person's plan.
function repeatsOffer(question: string, answer: string) {
  const en = question.match(/^(?:can|could|would|will|do) you (.+)\?$/i);
  const zh = question.match(/^你(?:能|会|可以)(.+?)(?:吗|么)?[?？]$/);
  if (!en && !zh) return false;
  const action = normalized((en ?? zh)![1]);
  if (action.length < (en ? 12 : 6)) return false;
  const speaker = en ? /\b(?:i|we)(?: would| will| can|['’]d|['’]ll)? /gi : /我(?:们)?(?:会|可以|打算|要)/g;
  for (const m of answer.matchAll(speaker)) {
    const clause = answer.slice(m.index! + m[0].length, m.index! + m[0].length + question.length * 2);
    if (normalized(clause).startsWith(action)) return true;
  }
  return false;
}

function followUp(probe: unknown, input: Input) {
  if (!input.canProbe || !text(probe, 200) || echoesInstruction(probe)) return;
  let question = spokenProbe(singleProbe(probe.trim()));
  if (ungroundedQuote(question, input) || reversesRefusal(question, input)) return;
  if (unrelatedAdvice(question, input) || deniesAccessCheck(question, input)) return;
  const duplicate = repeatsOffer(question, input.answer);
  const revised = refineAgentProbe(question, input, duplicate);
  if (duplicate && revised === question) return;
  question = revised;
  const zh = input.language === 'zh-CN';
  // Follow the speaker's actual decision rule. A manual confirmation can
  // be the intended solution even when the model expects a numeric cutoff.
  if (imposesThreshold(question, input)) {
    if (!/variants?|product codes?|型号|产品编号/i.test(input.question + ' ' + input.answer)) return;
    question = zh
      ? '如果用户自己也分不清这两个型号，你会怎么处理？'
      : 'What would you do if the user couldn’t tell the two variants apart?';
  }
  if (/prompt injection|提示词注入/i.test(question) && !/injection|注入/i.test(input.question + ' ' + input.answer)) {
    if (!/truncat|cut off|截断/i.test(input.answer)) return;
    question = zh
      ? '你会查看哪些内容，确认那段文字有没有被截断？'
      : 'What would you compare to check whether the passage was cut off?';
  }
  if (misassignedRequest(question, input) || (describesScopeChange(input) && shiftedOwnership(question))) {
    question = zh
      ? '你怎么确认新方案更符合用户的需要？'
      : 'How would you check that the new approach worked better for the user?';
  }
  if (describesScopeChange(input) && !discussedMeasurement(input.answer)) {
    if (
      /\b(?:lookup|tool|solution|change|replacement|implementation)\b.{0,70}\b(?:helped?|enabled?|allowed)\b.{0,20}\b(?:uncover|identify|discover|reveal)\b|(?:工具|方案|改动).{0,15}帮.{0,8}发现/i.test(
        question,
      ) &&
      !/helped|enabled|revealed|uncovered|帮助|揭示/i.test(input.answer)
    )
      question = zh ? '你当时看到了什么，让你决定换个方案？' : 'What did you see that made you change course?';
    if (/\bhow you (?:verified|measured|quantified|tested|evaluated|validated|tracked)\b/i.test(question))
      question = zh
        ? '你会怎样确认这个改动解决了用户的问题？'
        : 'How would you check whether the change solved the user’s problem?';
    question = question
      .replace(/\bdid you (?=(?:measure|quantify|verify|test|evaluate|validate|track)\b)/i, 'would you ')
      .replace(/\b(metrics?|indicators?) did you use/i, '$1 would you use')
      .replace(/你当时是怎么(衡量|验证|评估)(.*)的？$/, '你会怎么$1$2？');
  }
  if (
    describesRouting(input) &&
    !/\b(?:both|mixed|combined|split)\b|同时|混合|拆分/i.test(input.answer) &&
    /which (?:api|tool|source) (?:to use|would you use) for (?:orders?|policy)|decide between .*(?:retrieval|search|api)|怎么在.+之间选择/i.test(
      question,
    )
  ) {
    question = zh
      ? '如果同一句话里既问政策又问订单金额，你会怎么处理？'
      : 'How would you handle a single question about both policy and an order total?';
  }
  // A proposed improvement is not evidence that it worked. Preserve the
  // subject of the question while making the outcome an open hypothesis.
  const assumesSavings =
    /\b(?:time (?:saved|savings)|time (?:did .{1,50} save|was saved)|reduction in (?:time|cost)|hours saved)\b|节省了多少|省下的时间/i;
  if (assumesSavings.test(question) && !/\b(?:saved|reduced|cut|savings|faster)\b|节省了|缩短了/i.test(input.answer)) {
    if (!/\b(?:time|minutes?|seconds?|hours?|spent|slow|delays?|longer)\b|耗时|小时|分钟|时间/i.test(input.answer))
      return;
    const lookup = /\b(?:lookup|look.up|search)\b/i.test(input.answer);
    question =
      input.language === 'zh-CN'
        ? '你会怎么验证这个改动是否真的节省了时间？'
        : lookup
          ? 'How would you check whether the lookup actually saved time?'
          : 'How would you check whether that change actually saved time?';
  }
  if (
    !/^[^?？\n]+[?？]$/u.test(question) ||
    question.split(/\s+/).length > 28 ||
    /\S+@\S+|https?:\/\/|\b(?:you passed|you failed|phone number|customer['’]s name|real name|personal email)\b|客户真名|身份证/i.test(
      question,
    ) ||
    inappropriate.test(question) ||
    misleadingAdvice(question, input.answer) ||
    exampleIssue(question) === 'off-topic'
  )
    return;
  if (limitedToOffline(input) && liveOutcome.test(question) && !plannedCheck.test(question)) return;
  if (
    proposedOnly(input.answer) &&
    /\b(?:did|have) you (?:measure|test|verify|find|learn|save|improve|compare|observe|achieve|roll out|decide|choose|implement)|你(?:当时|实际|是怎么).{0,15}(?:了|的)/i.test(
      question,
    )
  )
    return;
  const context = [input.question, input.answer, input.clarification ?? '', ...input.history.map((t) => t.answer)].join(
    ' ',
  );
  if (unsupportedNumber(question, context)) return;
  if (
    [input.question, input.clarification ?? '', ...input.history.map((t) => t.question)].some(
      (q) => normalized(spokenProbe(q)) === normalized(question),
    )
  )
    return;
  return question;
}

export class CoachingError extends Error {
  constructor(readonly kind: 'quote' | 'fields' | 'quality' | 'content' | 'incomplete') {
    super('Invalid coaching evidence');
  }
}

// Constrained decoding can still return a valid string cut off mid-clause.
function cutOff(text: string) {
  return /(?:[,;:，、；：]|\b(?:but|and|because|with|the|or|for|that|which|doesn|isn|wouldn|couldn|didn|wasn|haven|hasn|can['’]|don['’]?)|但是|以及|然而|并且|由于|需要进一步)[\s.。…]*$/i.test(
    text,
  );
}

// Some small models copy part of the question or answer into "observation".
// Don't present an isolated noun phrase or the speaker’s own sentence twice.
function echoesSource(observation: string, input: Input) {
  const phrase = normalized(observation.replace(/^you (?:mentioned |said |described )?|^你(?:说过|提到|说)?/i, ''));
  return !!phrase && [input.answer, input.question].some((line) => normalized(line).includes(phrase));
}

// "You would compare ..." describes the answer, not the next rehearsal.
// Also catch imperatives that simply remove "I would" from a sentence.
function repeatsAnswer(change: string, input: Input) {
  if (
    /^(?:you (?:would|did|were|have|will|had|chose|added|built|verified|used|checked) (?!benefit|improve)|你(?:会|提到|说了|已经|打算))/i.test(
      change,
    )
  )
    return true;
  const detail = normalized(change.replace(/^(?:start by |begin by |try to |you (?:could|should) |请|建议你)/i, ''));
  return (
    (detail.length >= (input.coaching === 'zh-CN' ? 6 : 15) && normalized(input.answer).includes(detail)) ||
    (/^you\b/i.test(change) && echoesSource(change, input)) ||
    repeatedInstruction(change, input)
  );
}

// Keep the selected source quote visible. When a smaller model treats a
// possibility as fact, replace the disputed claim with a rehearsal prompt.
function calibrate(
  input: Input,
  focus: Focus,
  observation: string,
  change: string,
  issue: Reply['feedback']['issue'],
  unsafeShortcut: boolean,
  missed: ReturnType<typeof planForPastQuestion>,
): CoachingCue {
  const zh = input.coaching === 'zh-CN';
  const say = (en: string, cn: string) => (zh ? cn : en);
  change = change.trim().replace(/^(?:action|add|next step|建议|下一步)\s*[:：]\s*/i, '');
  if (issue === 'off-topic')
    return {
      practiceCue: true,
      focus: 'relevance' as const,
      observation: input.introduction
        ? say(
            'I’d like to hear about your background and what connects it to this role.',
            '我想先了解你的背景，以及它与这个岗位的联系。',
          )
        : say(
            'I’m still looking for your answer to this question. Start with the choice you would make.',
            '我还没有听到你对这道题的回答。先用一句话说明你的选择。',
          ),
      change: input.rubric,
    };
  if (unsafeShortcut)
    return {
      practiceCue: true,
      focus: 'depth' as const,
      observation: say(
        'The proposed shortcut leaves out an access check. Model confidence cannot establish permission.',
        '这个做法省略了权限校验。模型有把握并不能证明用户拥有权限。',
      ),
      change: say(
        'Explain which service verifies permission and what happens if the check fails.',
        '说明由哪个服务验证权限，以及验证失败时会如何处理。',
      ),
    };
  if (missed === 'measurement') {
    return {
      practiceCue: true,
      focus: 'relevance',
      observation: say(
        'You describe a test you would run. The question asks what you actually checked.',
        '你讲的是准备做的测试，问题问的是当时实际验证了什么。',
      ),
      change: say(
        'Start with the evidence you have, even if it is only an offline check. If nothing was measured, say so before giving your plan.',
        '先说实际有的证据，只有离线验证也可以。如果没测过，直接说明，再讲计划。',
      ),
    };
  }
  if (missed === 'decision') {
    return {
      practiceCue: true,
      focus: 'relevance',
      observation: say(
        'You describe a future plan. The question asks what led to a past decision.',
        '你讲的是接下来的计划。面试官想了解当时为什么这么选。',
      ),
      change: say(
        'Start with what you know about the original choice. If you weren’t involved or don’t know why, say so before giving your plan.',
        '先说你知道的决策依据。如果你没参与或不知道原因，坦率说明，再讲你的计划。',
      ),
    };
  }
  if (!issue && (reversesRefusal(observation, input) || reversesRefusal(change, input))) {
    return {
      focus: 'depth',
      practiceCue: true,
      observation: say(
        'Your reply avoids confirming whether a protected record exists.',
        '你的回复避免了透露受保护的记录是否存在。',
      ),
      change: say(
        'Say the exact message you would give the user and one safe way to continue.',
        '说出你会给用户的提示，以及一个安全的后续操作。',
      ),
    };
  }
  if (!issue && misassignedRequest(observation + ' ' + change, input)) {
    return {
      practiceCue: true,
      focus: 'ownership' as const,
      observation: say(
        'The original request came from someone else. Your own decision deserves a separate sentence.',
        '最初的需求是别人提出的。你自己的判断值得单独讲一句。',
      ),
      change: say(
        'Name who made the request, then explain how your observation shaped the solution.',
        '先说明谁提出了需求，再解释你的观察如何影响方案。',
      ),
    };
  }
  if (!issue && answersDifferentStep(input)) {
    return {
      practiceCue: true,
      focus: 'relevance',
      observation: say(
        'You covered who can authorize the change. This question is about understanding the request.',
        '你讲了由谁授权。这道追问关注怎么理解用户的请求。',
      ),
      change: say(
        'Give a sample request and name the information the system needs to extract before any access check.',
        '举一句用户请求，说明检验权限前要先提取哪些信息。',
      ),
    };
  }
  const drift =
    unrelatedAdvice(observation + ' ' + change, input) ||
    deniesAccessCheck(observation, input) ||
    ungroundedQuote(observation, input);
  if (drift)
    return (
      agentCue(input) ?? {
        practiceCue: true,
        focus: 'relevance',
        observation: say(
          'Build on this part of your answer by explaining the decision behind it.',
          '从这句回答出发，解释你为什么这样决定。',
        ),
        change: input.rubric,
      }
    );
  let practiceCue = false;
  if (cutOff(observation)) {
    const clauses = observation.split(/[,，]\s*(?:but |yet |however|而|但|不过)/i);
    const first = clauses[0].trim();
    practiceCue = clauses.length <= 1 || first.length < 12 || cutOff(first);
    observation = !practiceCue
      ? first + (zh ? '。' : '.')
      : say('Use this part of the answer to explain your choice.', '可以用这句话说明你的选择。');
  }
  if (!zh)
    observation = observation
      .replace(/^The answer shows that you /i, 'You ')
      .replace(/^The answer mentions /i, 'You mentioned ');
  if (cutOff(change) || ungroundedQuote(change, input)) change = input.rubric;
  const content = observation + ' ' + change;
  if (misleadingAdvice(content, input.answer)) {
    return {
      practiceCue: true,
      focus: 'evidence' as const,
      observation: say(
        'Keep the distinction between what you observed and what you would test next.',
        '请区分你亲眼观察到的事实和接下来打算做的验证。',
      ),
      change: say(
        'Start with one thing you actually saw or did. If you haven’t done this yet, say so and explain your plan.',
        '先讲一件你实际看到或做过的事。如果还没做过，就坦率说明，再讲你的计划。',
      ),
    };
  }
  // The interviewer may have asked for a proposed check precisely because
  // a previous answer established that no production results are available.
  const asksForPlan = /\b(?:would|could|might|should) you\b|你会|打算|假设/i.test(input.question);
  const priorLimit = input.history.some((t) => noOnlineEvidence.test(t.answer));
  if (
    !issue &&
    proposedOnly(input.answer) &&
    (asksForPlan || priorLimit) &&
    /(?:hypothetical|actual (?:results?|outcomes?)|past (?:work|action|experience)|actually (?:did|ran|conducted|tested)|proposed method|already (?:tested|ran)|实际结果|假设性|实际做过)/i.test(
      content,
    )
  ) {
    const outcome = /\b(?:measure|track|compare|test|baseline|fraction|check)\b|检查|衡量|测量|比较|对比/i.test(
      input.answer,
    );
    return {
      practiceCue: true,
      focus: outcome ? ('evidence' as const) : ('depth' as const),
      observation: outcome
        ? say(
            'You explained how you would check the outcome. Keep that distinction between a proposed test and an observed result.',
            '你讲清了打算怎么验证效果。保留计划与已观察到的结果之间的区别。',
          )
        : say('You described what you would do in this situation.', '你说明了在这个情形下会怎么做。'),
      change: outcome
        ? say(
            'Give one example that would count as a failure and explain how you would spot it.',
            '举一个应当计为失败的例子，说说会怎么发现它。',
          )
        : say('Show how the plan would work using one specific case.', '用一个具体例子讲清这个方案会怎么执行。'),
    };
  }
  const generic =
    /(?:rephrase|make (?:it|this) (?:clearer|more concise)|break (?:it|down|the sentence)|more concise|simplify the sentence)/i.test(
      change,
    );
  const unrealistic = imposesThreshold(content, input);
  if (!issue && unrealistic && /ask|confirm|clarif|wait for|追问|确认|澄清/i.test(input.answer))
    return {
      practiceCue: true,
      focus: 'depth' as const,
      observation: say(
        'You chose to ask for clarification when the right choice is uncertain.',
        '你选择在判断不清时向用户确认。',
      ),
      change: say(
        'Give an example of what you would ask and what would let you continue.',
        '举个例子说明你会怎么问，收到什么答复才可以继续。',
      ),
    };
  if (
    unrealistic ||
    generic ||
    echoesInstruction(change) ||
    /^(?:interviewed|tested|verified|measured|chose|designed|implemented|built|spoke to|worked on)\b/i.test(change) ||
    copiesEarlierAnswer(change, input) ||
    repeatsAnswer(change, input) ||
    change.trim().length < (zh ? 6 : 18) ||
    /[?？]/.test(change)
  )
    change = input.rubric;
  else if (/\b(?:I|we)\b|我|[0-9]/i.test(change)) change = suggestions[focus][zh ? 1 : 0];
  const echo = !issue && echoesSource(observation, input);
  const weakObservation =
    echo ||
    practiceCue ||
    /^(?:use this line as |add more context|be more specific)|\b(?:can|should|would) (?:checks|uses|decides|makes|gets|verifies)\b/i.test(
      observation,
    );
  const weakChange =
    change === input.rubric ||
    Object.values(suggestions).some((lines) => lines.includes(change)) ||
    /^(?:add|give|provide) more (?:detail|context)/i.test(change);
  // A project mentioned during an introduction is evidence of fit. Save
  // design trade-offs and rollout plans for the later technical questions.
  if (!issue && input.introduction && weakObservation && weakChange) {
    const observed = /\b(?:watched|observed|shadowed|interviewed)\b|观察|访谈/i.test(input.answer);
    return {
      practiceCue: true,
      focus: 'relevance',
      observation: limitedToOffline(input)
        ? say('You kept the limits of your evidence clear.', '你说清了实际验证的范围。')
        : observed
          ? say(
              'Your firsthand observation gives the interviewer a concrete starting point.',
              '你亲自观察到的情况可以作为开场的具体例子。',
            )
          : say(
              'Use this part of your introduction to show how your experience fits the role.',
              '用自我介绍中的这部分说明你的经历与岗位的联系。',
            ),
      change: input.rubric,
    };
  }
  if (!issue && (weakObservation || weakChange)) {
    const cue = agentCue(input);
    if (cue && weakObservation) return cue;
    // Keep useful model reasoning when only the suggested next step is missing.
    if (cue) change = cue.change;
  }
  if (
    !issue &&
    preservesPrivacy(input) &&
    (weakChange || /(?:verify|check) (?:the )?(?:user['’]?s? )?permissions?\b|检查权限/i.test(change))
  ) {
    change = say(
      'Say the exact message you would give the user without revealing the record.',
      '试着直接说出给用户的提示，同时避免透露记录信息。',
    );
  }
  if (
    !issue &&
    change === input.rubric &&
    /deterministic|确定性/i.test(input.question) &&
    /model|llm|模型/i.test(input.answer) &&
    /server|backend|后端|服务端/i.test(input.answer) &&
    /permission|auth[o]?ri[sz]|权限|授权/i.test(input.answer)
  ) {
    change = say(
      'Walk through what happens if the user loses access before the change is saved.',
      '补充一个场景，说明提交更改前用户权限失效时会怎么处理。',
    );
  }

  const measuredProject =
    discussedMeasurement(input.answer) &&
    (input.introduction || /\b(?:role|project)\b|岗位|项目/i.test(input.question));
  if (
    !issue &&
    limitedToOffline(input) &&
    (echo ||
      (weakChange && measuredProject) ||
      claimsLiveResult(observation) ||
      (liveOutcome.test(change) && !plannedCheck.test(change)) ||
      (/\b(?:role|project)\b|岗位|项目/i.test(input.question) &&
        /\b(?:problem|wrong|slow|struggled|difficulty)\b|问题|出错|耗时/i.test(input.answer) &&
        /\b(?:connect|mention|name|describe)\b.{0,50}\bproblem\b|说明.{0,12}问题/i.test(change)) ||
      /\b(?:skipped|failed to|neglected|did not bother|omitted)\b|忽略了|回避了/i.test(observation))
  ) {
    if (measuredProject)
      return {
        practiceCue: true,
        focus: 'relevance' as const,
        observation: say(
          'You explained what you checked and what you still don’t know about user impact.',
          '你区分了已经做过的验证和还不清楚的用户效果。',
        ),
        change: say(
          'Connect one decision from this project to a responsibility in the role. Keep the limit on your results clear.',
          '选一个项目决策，说明它与岗位职责的联系。保留对实际效果的限定。',
        ),
      };
    return {
      practiceCue: true,
      focus: 'evidence' as const,
      observation: say(
        'You made clear which results still need to be verified in production.',
        '你已经说清了哪些线上效果还没有验证。',
      ),
      change: say(
        'Keep the evidence you have. Then explain how you would check whether users finish the task in production.',
        '保留已经验证的结果，再说出上线后你会用什么方法检查用户是否完成任务。',
      ),
    };
  }
  const repeatsScope =
    echo ||
    change === input.rubric ||
    (!discussedMeasurement(input.answer) &&
      /(?:include|give|show|share|provide|state|quantify).{0,50}(?:measurable outcome|impact|observed result|time saved|evidence of)|提供.{0,12}(?:效果|指标|结果)/i.test(
        change,
      )) ||
    (/\b(?:spent|took|waiting|struggled|repeatedly|cost|slow|delayed|bottleneck)\b|耗时|费时|反复|卡在/i.test(
      input.answer,
    ) &&
      /(?:skip|omit|fail|lack|miss|didn['’]t|did not).{0,75}(?:bottleneck|problem|work.?flow|observ|friction|pain point)|没.{0,18}(?:卡点|痛点|流程|问题)/i.test(
        observation,
      )) ||
    /(?:miss|omit|fail|lack|unclear|didn['’]t|did not|explain|describe|state).{0,70}(?:scope|what changed|revised solution)|(?:范围|需求).{0,12}(?:不清楚|没说)/i.test(
      content,
    );
  if (!issue && describesScopeChange(input) && (shiftedOwnership(content) || repeatsScope)) {
    return {
      practiceCue: true,
      focus: 'evidence' as const,
      observation: say(
        'You showed how watching users work changed the proposed solution.',
        '你解释了观察用户之后如何改变原来的方案。',
      ),
      change: say(
        'Explain how you checked the new scope with users or what you would try next.',
        '补充你如何向用户验证调整后的方案，没做过就说明下一步会怎么验证。',
      ),
    };
  }
  if (
    !issue &&
    describesRouting(input) &&
    !/\b(?:both|mixed|combined|split)\b|同时|混合|拆分/i.test(input.answer) &&
    (echo ||
      change === input.rubric ||
      /^(?:start (?:by|with) )?(?:a )?call(?:ing)? (?:to )?(?:the )?orders? api (?:to (?:retrieve|get|fetch)|for) (?:live |current )?(?:order )?totals?[.!]?$/i.test(
        change,
      ) ||
      (/permissions?|权限/i.test(input.answer) &&
        /^(?:start (?:by|with) )?(?:an? )?(?:permission check|(?:verify|check)(?:ing)? (?:the )?(?:user['’]?s? )?permissions?)\b|^先检查权限/i.test(
          change,
        )) ||
      /(?:clarify|specify|state|mention|identify|describe|explain) (?:what|which|the) (?:tools?|sources?|apis?)\b|determines? which tool|明确工具/i.test(
        change,
      ))
  ) {
    return {
      practiceCue: true,
      focus: 'depth' as const,
      observation: say('You separated policy search from the live order lookup.', '你区分了政策检索和实时订单查询。'),
      change: say('Walk through one request that needs both sources.', '补充一个请求里同时包含两种问题时的处理方式。'),
    };
  }
  if (echo) {
    practiceCue = true;
    if (/\b(?:watched|observed|shadowed|interviewed)\b|观察|访谈/i.test(input.answer)) {
      observation = say('You grounded the answer in a direct observation.', '你用亲眼观察到的情况支撑回答。');
      if (change === input.rubric)
        change = say(
          'Link the step you observed to your decision. Explain why an alternative would leave the problem in place.',
          '把观察到的步骤和你的决定连起来，说明另一种方案为什么解决不了这个问题。',
        );
    } else {
      observation = say(
        'Use this line as the starting point for your explanation.',
        '从这句话出发，进一步说明你的判断依据。',
      );
    }
  }
  const conjecture =
    /\byou (?:may|might|must|probably|likely) (?:not |have |be )|(?:可能|大概|看来)(?:不懂|没能|没有做)/i.test(
      observation,
    );
  const claimsPast =
    /\byou (?:used|implemented|measured|showed|applied|ran|verified|compared|tested|deployed|did|achieved|built)\b|你(?:已经|做了|实现了|验证了|实际)/i.test(
      observation,
    );
  const languageJudgment =
    /(?:unprofessional|less professional|non.native|poor english|language ability|母语|不专业|英语水平)/i.test(content);
  const unsupported =
    /(?:lack(?:s|ing)? (?:of )?(?:experience|ability|knowledge|skill)|inexperienced|缺乏经验|缺少经验)/i.test(
      observation,
    );
  if (
    languageJudgment ||
    unsupported ||
    conjecture ||
    unsupportedNumber(observation, input.answer + ' ' + input.question)
  ) {
    practiceCue = true;
    observation = say(
      'Use this part of your answer to explain the reasoning behind your choice.',
      '可以从这句话出发，进一步说明判断依据。',
    );
    if (languageJudgment || unsupported) change = input.rubric;
  }
  if (!issue && proposedOnly(input.answer) && (claimsPast || conjecture)) {
    practiceCue = true;
    observation = say(
      'You describe a plan. Keep it in the conditional so the listener knows what you would try.',
      '你描述的是计划。保留假设语气，让听者知道你打算怎么做。',
    );
  }
  if (/\bthe candidate\b|候选人/.test(observation.toLowerCase())) {
    practiceCue = true;
    observation = say(
      'This is the part I’d build on when you explain your reasoning.',
      '下一次可以从这句话出发，展开解释你的判断依据。',
    );
  }
  return { focus, observation, change, practiceCue: practiceCue || undefined };
}

export function parseReply(raw: string, input: Input, provider: 'ollama' | 'gemini' = 'gemini'): Reply {
  const value = JSON.parse(raw);
  const quote = evidenceQuote(input.answer, value?.quote);
  if (!quote) throw new CoachingError('quote');
  const incorrect = provider === 'ollama' ? 'incorrect_claim' : 'technical_error';
  if (!['relevant', incorrect, 'off_topic'].includes(value.quality)) throw new CoachingError('quality');
  if (
    !focuses.includes(value.focus) ||
    !text(value.observation, 800) ||
    !text(value.change, 800, true) ||
    !text(value.rewrite, 1600, true)
  )
    throw new CoachingError('fields');
  if (inappropriate.test(value.observation) || inappropriate.test(value.change)) throw new CoachingError('content');
  const { observation, change, rewrite, probe } = value;
  const zh = input.coaching === 'zh-CN';
  const detected = exampleIssue(input.answer);
  const stale = !detected && (copiesEarlierAnswer(observation, input) || echoesInstruction(observation));
  const unsupportedLocalFlag =
    !detected &&
    provider === 'ollama' &&
    value.quality === incorrect &&
    (!describesFault(observation) || deniesAccessCheck(observation, input) || ungroundedQuote(observation, input));
  const issue =
    detected ??
    (unsupportedLocalFlag || stale
      ? undefined
      : value.quality === incorrect ||
          /critical (?:security )?(?:vulnerability|flaw)|technically incorrect|技术错误/i.test(observation)
        ? 'technical'
        : value.quality === 'off_topic'
          ? 'off-topic'
          : undefined);
  const missed = !issue ? planForPastQuestion(input) : undefined;
  const english =
    !issue && input.language === 'en-US'
      ? practiceEnglish(
          input.answer,
          zh,
          text(value.englishBefore, 100) &&
            text(value.englishAfter, 130) &&
            text(value.englishWhy, 260) &&
            !echoesInstruction(value.englishWhy)
            ? { before: value.englishBefore, after: value.englishAfter, why: value.englishWhy }
            : undefined,
        )
      : undefined;
  const corrected = english && english.text !== input.answer && english.text.length <= 1600 ? english.text : '';
  const outline =
    !issue &&
    !corrected &&
    (!rewrite.trim() ||
      cutOff(rewrite) ||
      copiesEarlierAnswer(rewrite, input) ||
      echoesInstruction(rewrite) ||
      ungroundedQuote(rewrite, input) ||
      (limitedToOffline(input) && claimsLiveResult(rewrite)) ||
      reversesRefusal(rewrite, input) ||
      !!missed ||
      riskyRewrite(rewrite, input.answer) ||
      unrelatedAdvice(rewrite, input) ||
      (describesScopeChange(input) && shiftedOwnership(rewrite)) ||
      misassignedRequest(rewrite, input));
  const uncertain: CoachingCue | undefined = stale
    ? (agentCue(input) ?? {
        focus: 'relevance',
        observation: zh
          ? '从这一句出发，说明它怎样回答了当前的问题。'
          : 'Use this line to explain how your answer addresses the current question.',
        change: input.rubric,
        practiceCue: true,
      })
    : unsupportedLocalFlag
      ? (agentCue(input) ?? {
          focus: 'depth',
          observation: zh ? '这句技术判断值得再核对。' : 'This technical point is worth double-checking.',
          change: zh
            ? '用一个具体输入走完流程，说明什么情况会推翻这个判断。'
            : 'Trace one concrete input and describe what would disprove the claim.',
          practiceCue: true,
        })
      : undefined;
  const {
    focus,
    observation: note,
    change: next,
    practiceCue,
  } = uncertain ?? calibrate(input, value.focus, observation, change, issue, detected === 'technical', missed);
  const feedback: Reply['feedback'] = {
    quote,
    focus,
    observation: note,
    change: next,
    ...(practiceCue ? { practiceCue } : next !== change ? { changeCue: true } : {}),
    rewrite: issue ? '' : corrected || (outline ? scaffold(focus, input.language, input.answer, quote) : rewrite),
    ...(outline ? { outline: true } : {}),
    ...(issue ? { issue } : {}),
  };
  const result: Reply = { feedback };
  const edit = english?.notes?.edits.find((e) => e.before === value.englishBefore && e.after === value.englishAfter);
  if (edit) result.english = edit;
  // Keep a diversion out of the next prompt. The client has the agenda
  // and can rephrase the current topic in the correct interview language.
  if (!input.canProbe || issue === 'off-topic' || missed || stale) return result;
  const question =
    detected === 'technical'
      ? input.language === 'zh-CN'
        ? '如果用户没有权限，系统应该怎么处理这个请求？'
        : 'What should happen if the user doesn’t have permission for that action?'
      : followUp(probe, input);
  if (question) result.probe = question;
  return result;
}
