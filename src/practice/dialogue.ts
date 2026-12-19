import { isNonAnswer } from '../../api/agent/decision-engine';
import type { CueCard, Settings } from './questions';

export type RequestKind =
  | 'repeat'
  | 'slower'
  | 'clarify'
  | 'language'
  | 'example'
  | 'think'
  | 'private'
  | 'ask'
  | 'restart'
  | 'greeting'
  | 'ready'
  | 'audio'
  | 'hint'
  | 'stop';
export interface Exchange {
  kind: RequestKind;
  text: string;
  response: string;
  responseLanguage?: Settings['language'];
}

const clean = (s: string) =>
  s
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.?!，。！？…~]+$/u, '')
    .trim();
const politeness =
  /^(?:(?:um+|uh+|erm|well|hey|sorry|excuse me|please|actually|hold on)[,.!?…\s]+|(?:抱歉|请问|不好意思|嗯+|那个|麻烦你)[，。！,\s]*)+/i;
const direct = (text: string) =>
  clean(text)
    .replace(politeness, '')
    .replace(/[,，]? (?:please|thanks|thank you)$/, '');

// A request followed by an actual answer should reach the coach. Avoid
// swallowing "Do you mean X? If so, I'd do Y" or "I can't share names, but …".
const continuesAnswer =
  /(?:[.?!。！？]\s*(?:if (?:so|yes)[, ]+|for (?:example|instance)[, ]+)?|[,，]\s*(?:but |so |但(?:是)?|不过)?)(?:(?:i|we)(?:'d| would| think| used| chose| can | built| prefer| start| ran| handled| designed| kept| did| led| implemented| tested| decided)|my (?:role|first|approach)|我(?:们)?(?:会|做|负责|选|先|用|实现|建议))/i;
const hasAction =
  /\b(?:i|we) (?:would|built|made|can explain how|used|chose|wrote|tested|can share that|did|worked|designed|implemented|decided|led|handled|verified|checked|measured|ran|helped|owned|anonymi[sz]ed|redacted|removed|filtered|protected|saniti[sz]ed)\b|(?:我|我们)(?:用|做了|负责|实现|选择|决定|验证|设计)/;
const privacy =
  /\b(?:nda|non.?disclosure|confidential(?:ity)?|anonymi[sz]\w*|can'?t (?:share|disclose|give)|cannot (?:share|disclose|give)|without (?:sharing|naming|disclosing)|off the record|(?:generic|hypothetical|saniti[sz]ed) example|keep (?:this|it) (?:high.level|general|anonymous))\b|保密|脱敏|匿名|不能透露|不方便透露/;

function playbackRequest(s: string) {
  const request = s
    .replace(/^(?:the connection|my (?:internet|connection|audio)) (?:dropped|cut out|broke up)[.!, ]+/, '')
    .replace(
      /^(?:i (?:still )?(?:didn'?t (?:hear|catch|get)|missed|lost|couldn'?t hear) [^.!?]{1,66}?|the audio cut out)(?:[.,!]\s*| (?=(?:could|can|would) you ))/,
      '',
    )
    .replace(/^(?:would you mind|can you|could you|would you|can we|could we|please) (?:please )?/, '');
  return (
    /^(?:what was (?:that|the) question(?: again)?|repeat (?:just |only )?(?:the |your )?(?:last |first )?(?:sentence|line|part|bit|word))$/.test(
      request,
    ) ||
    /^(?:(?:网络|信号|声音)(?:断了|不好|卡了)[，, ]*)?(?:刚才)?我?没(?:有)?听清(?:楚)?(?:(?:你|您)(?:的)?(?:最后)?(?:一句话?|一部分))?$|^(?:能|能不能|可以)(?:麻烦|请)(?:你|您)?(?:再说|重复|再问|再读)(?:一遍|一下|一次)(?:吗)?$/.test(
      s,
    ) ||
    /^(?:take|go through|read|say) (?:that|it|the question) (?:a little |a bit )?(?:more slowly|slower)$/.test(
      request,
    ) ||
    /^(?:repeat(?:ing)?|say|ask|read|play|go over|speak|slow down)(?: (?:that|it|this|the|your|original|last|first|second|part|bit|question|again|one|more|time|a|little|slower|slowly|once|please|back|for me|out loud|of|down)){0,15}$/.test(
      request,
    ) ||
    /^(?:i (?:still )?(?:didn'?t (?:hear|catch|get)|missed|lost|couldn'?t hear) (?:that|you|the (?:question|last (?:part|bit)))|the audio cut out|come again|pardon(?: me)?|one more time|say that again|a little slower|slower)$/.test(
      request,
    ) ||
    /^(?:我?没听清(?:楚)?[，, ]*)?(?:请|能不能|能|可以|麻烦)?(?:再说|重说|重复|再问|重读|慢一点|说慢点|说慢一点|说得慢一点|再读|重播|再讲|放慢)(?:一遍|一下|一次|点|一遍问题|这个问题|题目|问题|原题|语速|最后一句|说|可以吗|吗|嘛)*$|^我?没听清(?:楚)?$/.test(
      s,
    )
  );
}

function timeRequest(s: string) {
  if (
    /^(?:(?:no|wait|please wait|hold on)[.,! ]+){0,3}(?:let me finish(?: my (?:thought|answer|point))?|i (?:still )?have (?:something else|more|one more (?:thing|point)) to add|i(?:'m| am) (?:not (?:finished|done) (?:speaking|yet)|still (?:speaking|working on (?:it|my answer)))|i (?:haven't|have not) finished[.!, ]+(?:can|may) i continue|(?:please )?don'?t interrupt(?: me)?|i need a (?:moment|minute)[.!, ]+(?:please )?don'?t interrupt(?: me)?|would you mind giving me (?:a|another) (?:moment|minute|second))$/.test(
      s,
    ) ||
    /^(?:等等[，, ]*)?(?:(?:这个问题|这题)?我(?:还要补充|还想补充|还有一点|还没讲完|需要再想一下|再想想|还在想)|让我说完|先别打断我)(?:一下|一点|内容)?$/.test(
      s,
    ) ||
    /^(?:wait(?: (?:a second|a moment|for me))?|i(?:'m| am) (?:not (?:finished|done)(?: answering| talking)?(?: yet)?|still (?:talking|thinking|answering))|i (?:have not|haven't) finished(?: yet)?|(?:我)?还没(?:说|答|讲|回答)完|先等等|稍等)(?:[.!, ]+please wait)?$/.test(
      s,
    )
  )
    return true;
  const request = s
    .replace(/^(?:can|could|may|would) (?:i|you|we) /, '')
    .replace(/^(?:let me |give me |i need (?:to )?|i'?d like |i'?ll )/, '')
    .replace(/^(?:have|take|give me|pause for|think for|pause|think about (?:it|that) for) /, '');
  return (
    /^(?:a |one |another |a few |some |just |a little |ten |thirty |\d+ ){0,3}(?:moment|minutes?|seconds?|sec|time|minute|pause|breather)(?: (?:please|to think(?: about (?:it|that|this))?|to (?:collect|gather) my thoughts|before i (?:answer|respond)|to consider (?:that|it)|to think (?:it|that) over|on that|of thinking time|or two|first)){0,3}$/.test(
      request,
    ) ||
    /^(?:hold on|just a sec|one moment|let me (?:think(?: about (?:it|that))?|gather my thoughts)|i need to think|can i pause|pause|can i think (?:about it )?for a (?:bit|moment)|bear with me|(?:请|能不能|可以)?(?:稍等|等一下|等一等|让我想想|我想想|让我想一下|让我思考一下|我需要一点时间|给我(?:一点|几|十|\d+)(?:秒钟?|分钟|时间)(?:思考|想想)?|暂停)(?:一下|可以吗|吗)?)$/.test(
      s,
    )
  );
}

const askPermission =
  /^(?:before (?:we|i) [^,.?]{1,32}[, ]+)?(?:(?:can|could|may|might) i ask (?:you )?|i (?:have|wanted to ask) (?:a |one )?question)/;
const aboutRole =
  /^(?:(?:can|could|would) you tell me about (?:your|the) (?:team|company|role)|(?:what|how|when|where|which|who|why) (?:do|is|are|does|would|will|has|did) (?:your (?:team|company|org)|this role|the team|the company|the next step|success look like|a typical day|you (?:measure|evaluate|work|define|onboard|handle|support|expect)))|^(?:我能|我可以|能否|能不能|我想)(?:反问|问你|问个|问一下)|^(?:你们|贵公司|这个岗位|团队).*(?:吗|怎么|如何|什么|呢)/;
const clarification = [
  /^(?:can|could|would) you (?:please )?(?:clarify|explain|rephrase|simplify|restate|elaborate|put that (?:another way|in simpler terms)|give (?:me )?(?:an example|more (?:detail|context)))\b/,
  /^(?:what|which) (?:exactly )?(?:do you mean|does .+ mean|kind of .+ do you|assumptions (?:can|should) i|part (?:should|do) (?:you|i)|constraints (?:are|should)|scope (?:are|do))\b/,
  /^(?:(?:can|could|may|should) i (?:clarify|confirm|assume|check (?:my understanding|what you mean))|are you (?:asking|referring|looking for)|do you mean|did you mean|are we (?:assuming|talking)|is (?:this|that) about)\b/,
  /^(?:i (?:didn'?t|don'?t) (?:quite )?understand (?:the|that|your|this) question|i'?m not sure (?:what you mean|i understand)|could i get (?:some |a little )?(?:more )?context)\b/,
  /^(?:请|可以|能否|能不能)?(?:解释|澄清|举个例子|换个说法|说明一下|你是指|你的意思是|您是指|这(?:个问题|题)是指|什么意思|我没听懂|我不太理解|是指|我能假设)/,
];

// Only short, direct conversation requests stay on the current question.
export function requestKind(raw: string): RequestKind | undefined {
  if (!raw.trim() || raw.length > 360) return;
  const s = direct(raw);
  if (
    /^(?:(?:can|could|would) you (?:please )?)?(?:stop (?:recording(?: me| what i am saying)?|listening)|(?:mute|turn off|switch off) (?:the |my |your )?(?:mic|microphone))(?:(?: right)? now)?$|^(?:请|帮我|请帮我)?(?:关掉|关|关闭|停下|停止|暂停)(?:我的)?(?:麦克风|录音|听写)(?:吧|了|好吗)?$/.test(
      s,
    )
  )
    return 'stop';
  if (/^(?:um+|uh+|erm|hmm+|嗯+|那个|呃+)(?:[,，.\s]+(?:um+|uh+|erm|hmm+|嗯+|那个|呃+))*$/.test(clean(raw)))
    return 'think';
  if (
    /^(?:(?:can|could|may) (?:we|i) |let'?s |i (?:want|need) to )?(?:end|stop|finish|wrap up|quit)(?: (?:the |this |my )?(?:mock |practice )?(?:interview|session|recording|mic|microphone))?(?: here| now| for today)?$|^(?:请|我想|我需要|可以)?(?:结束|停止|退出|关闭)(?:这次|这场)?(?:模拟)?(?:面试|练习|录音|麦克风)(?:吧|了|吗)?$/.test(
      s,
    )
  )
    return 'stop';
  if (
    /^(?:(?:can|could|may) (?:you|i|we) )?(?:(?:give|offer|show) (?:me )?|get |have |need )?(?:a |one |another |small |little ){0,3}(?:hint|clue|tip|help)(?: (?:on|with|for) (?:this|the question|this one))?$|^(?:how (?:should|could|can) i (?:answer|approach|structure) (?:this|that|my answer|this question)|i'?m stuck|(?:请|能不能|可以)?(?:给我|给)?(?:一个|一点|个|点)?(?:提示|思路|建议)(?:吗)?|我卡住了)$/.test(
      s,
    )
  )
    return 'hint';
  if (/^(?:hello|hi(?: there)?|good (?:morning|afternoon|evening)|nice to meet you|你好|您好|很高兴认识你)$/.test(s))
    return 'greeting';
  if (/^(?:i'?m ready(?: now)?|ready|let'?s (?:go|continue)|resume|继续|好了|我准备好了)$/.test(s)) return 'ready';
  if (
    /^(?:can you (?:still )?hear me(?: now| ok| okay)?|is my (?:mic|microphone) (?:working|on)|are you (?:still )?there|(?:你|您)?(?:能|可以)?听(?:得|到|得到|见)我(?:说话|的声音)?吗|还在吗)$/.test(
      s,
    )
  )
    return 'audio';
  if (
    /^(?:(?:can|may|could) i |let me |i(?:'d like| want) to )?(?:start over|try again|restart(?: my answer)?|rephrase (?:that|my answer)|correct (?:that|myself)|take that again)$|^(?:我想|能不能|让我)?(?:重新回答|重来|再说一次我的答案)(?:这题|这个问题|一下|一遍)?(?:可以吗|吗)?$/.test(
      s,
    )
  )
    return 'restart';
  if (playbackRequest(s)) return /slow|慢/.test(s) ? 'slower' : 'repeat';
  if (timeRequest(s)) return 'think';
  if (
    /^(?:(?:can|could|may) i (?:use|give|share|try|choose) (?:another|a different) (?:example|project|story)(?: instead)?|(?:我)?(?:可以|能不能|能)换(?:一)?个(?:例子|项目|故事)(?:吗)?)$/.test(
      s,
    )
  )
    return 'example';
  if (
    /^(?:(?:can|could|may) i (?:answer|respond|explain (?:it|this)) in (?:chinese|mandarin|english)(?: instead)?|(?:can|could|would) you (?:please )?(?:explain|rephrase|ask|repeat) (?:this|that|it|the question|this question) in (?:chinese|mandarin|english)|(?:我)?(?:可以|能不能|能|请)(?:你)?用(?:中文|英语|英文)(?:解释|再说|回答|说|再问)(?:一下|一遍)?(?:这道题|这个问题|这题)?(?:吗)?)$/.test(
      s,
    )
  )
    return 'language';
  if (
    continuesAnswer.test(s) ||
    /(?:[?!.,]\s*(?:(?:if so|but|so)[, ]+)?(?:the |our |a |an |this )[\w-]+(?: [\w-]+){0,3} (?:needs? to|should|must|would|can(?![’\x27]t)|reduced|cut|improved|increased|decreased|checks?|returns?|verif(?:y|ies))\b|[，。？！](?:但(?:是)?|不过)?(?:服务端|服务器|后端|系统|新索引|这个方案)(?:要|必须|会|应|需要|将|把))/i.test(
      s,
    )
  )
    return;
  if (
    privacy.test(s) &&
    !hasAction.test(s) &&
    /^(?:i |i'm |we |that|it|the (?:project|details|client)|(?:may|can|could|would) |is it |this |保密|我|这|可以|能否|由于|涉及|不方便)/.test(
      s,
    )
  )
    return 'private';
  if (clarification.some((pattern) => pattern.test(s))) return 'clarify';
  if (
    aboutRole.test(s) ||
    askPermission.test(s) ||
    /^(?:what|how|when|do|can|is|does|are)\b.*\b(?:salary|benefits|your team|the role|this position|this company|the hiring process|visa sponsorship)\b/.test(
      s,
    )
  )
    return 'ask';
}

// Separate the signal to stop automatic submission from the decision to
// trim dictation. If the boundary is uncertain, keep the whole transcript
// for manual review. A quoted command must still be sendable by hand.
const holdEnglish =
  /\b(?:(?:please|wait|no)[,.! ]+){0,3}(?:(?:do(?:n['’]?t| not)|never|stop|hold off on|(?:can|could|would) you (?:please )?not|i (?:do not|don['’]?t) want (?:you )?to)(?: (?:automatically|ever|actually|please|hit|press|go ahead and)){0,3} (?:auto[- ]?)?(?:submit(?:ting)?|send(?:ing)?|ask(?:ing)?|grade|score|share|(?:take|count|use) (?:it|this|that) as)\b|(?:cancel|stop|pause|disable) (?:the |my |this )?(?:submission|countdown|auto[- ]?(?:send|submit)|answer)\b|(?:this|that)(?: is not| isn['’]?t|['’]s not) my (?:final )?(?:answer|question)\b|i(?:['’]m| am) not ready to (?:submit|send)\b)/gi;
const holdChinese =
  /(?:请|麻烦)?(?:(?:先别|别|不要|先不要|暂时不要|不想|不能|不准|取消)(?:帮我|现在|提前|自动|直接|再|立刻|急着){0,3}(?:把(?:我的|这个|这段|这条|我刚才的|刚才的)?(?:答案|回答|问题|内容))?(?:提交|发送|发出去?|发给(?:模型|面试官)|提问|打分|评分)|(?:取消|暂停|停止|关闭)(?:自动提交|倒计时)|这不是我的(?:最终)?(?:答案|回答|问题))/g;
const holdEnding =
  /^(?:\s+(?:this|that|it|the|my|an?|answer|response|question|one|yet|now|please|for now|to (?:the )?(?:server|model|coach|interviewer))){0,7}(?:[,.!? ]+(?:please|yet|thanks|wait|i(?:['’]m| am) (?:still (?:thinking|talking)|not (?:done|finished)(?: yet)?))){0,2}[,.!?…\s]*$|^(?:我的|这个|这段|这次|这条|这道|答案|回答|问题|内容|给模型|给面试官|到服务器|了|吧|啊){0,6}(?:[，。 ]*我?还没(?:说|答|讲|回答)完)?[，。！？!?\s]*$/i;

// A negated imperative can contain arbitrary words before “submit”, e.g.
// “please do not under any circumstances submit my answer”. Detect this
// more loosely than the patterns that actually delete the spoken command.
// A possible veto keeps every word for manual review.
function possibleVeto(value: string) {
  return (
    /\b(?:do not|don['’]?t|never|not ready|not yet|hold off|wait|without|avoid|refrain from|no need to|not to|not supposed to)\b[^.!?。！？]{0,120}\b(?:submit|send|ask|upload|share|grade|score)(?:ting|ing)?(?: (?:my|this|that|the|your))? (?:answer|question|response|draft)\b/i.test(
      value,
    ) ||
    /(?:不要|不想|不准|不能|取消|等一下|先等|暂缓|暂停|(?<![区特分类识])别)[^.!?。！？]{0,40}(?:提交|发送|发出去|发给模型|提问|评分|打分)/.test(
      value,
    )
  );
}

export function submissionHold(raw: string) {
  const value = raw.trim();
  // A technical statement earlier in the turn can also contain “do not
  // send”. Inspect the last instruction across both languages first.
  const match = [...value.matchAll(holdEnglish), ...value.matchAll(holdChinese)].sort((a, b) => b.index! - a.index!)[0];
  if (!match) return possibleVeto(value) ? { draft: value, explicit: false } : undefined;
  const before = value.slice(0, match.index).trimEnd();
  const tail = value.slice(match.index! + match[0].length);
  const reported =
    /\b(?:asked|told|tell|said|says?|quote|command)\b[^.!?。！？]{0,40}$|(?:说|问|指令)[，,：: ]*(?:千万|一定)?$|\b(?:would|should|could|can|will|must|may|might|i|we|they|users?|you|to|if|that)$|(?:我们?|用户|系统|服务器|应该|可以|要求)$|["“‘]$/i.test(
      before,
    );
  if (reported || !holdEnding.test(tail)) {
    // A negative statement about a technical process ("don't send PII")
    // does not veto an unrelated, explicit end command.
    const object =
      /^(?:\s*(?:(?:my|the) (?:answer|question|response|draft)|this|that|it|yet|now|until)\b|(?:我的|这个|这条|这段)?(?:答案|回答|问题|内容)|给模型|给面试官|[,.!?，。！？”"…]|$)/i;
    if (
      !possibleVeto(value) &&
      reported &&
      !object.test(tail) &&
      !/把.{0,6}(?:答案|回答)|my (?:final )?(?:answer|question)|countdown|submission|not ready/i.test(match[0])
    )
      return;
    return { draft: value, explicit: false };
  }
  return { draft: before.replace(/[,，]+$/, ''), explicit: true };
}

// Keep an answer-in-progress when the speaker pauses to ask for more time.
// Do not split quoted customer dialogue or a technical explanation in two.
export function conversationRequest(raw: string) {
  const hold = submissionHold(raw);
  if (hold?.explicit) return { kind: 'stop' as const, draft: hold.draft, text: raw };
  const kind = requestKind(raw);
  const whole = kind ? { kind, draft: '', text: raw } : undefined;
  if (kind && !['ask', 'clarify', 'private'].includes(kind)) return whole;
  // Browser dictation often skips punctuation between a draft and an
  // explicit mic command. Keep the work but don't send either part.
  const mute = raw
    .trim()
    .match(
      /(?:\s+(?:please )?(?:stop (?:recording(?: me)?|listening)|(?:turn off|mute|switch off) (?:my |the )?(?:mic|microphone))(?:(?: right)? now)?|(?:请|帮我)?(?:关掉|关闭|停止)(?:我的)?(?:麦克风|录音|听写))[.!?。！？]*$/i,
    );
  const preceding = mute && raw.trim().slice(0, mute.index);
  if (
    mute &&
    preceding &&
    !/(?:asked|told|said|说|问)[^.!?。！？]{0,20}$|\b(?:to|we|i|can|must|should|would|will|doesn['’]t|don['’]t|never|not)$|(?:我们|我|需要|应该|会|可以|不能|不应|要求)$/i.test(
      preceding,
    )
  ) {
    return { kind: 'stop' as const, draft: raw.trim().slice(0, mute.index).trim(), text: mute[0].trim() };
  }
  // ASR often puts the answer and the control in one unpunctuated final.
  // Only separate a direct request. "I would repeat the question" is content.
  const match =
    raw.trim().match(/^([\s\S]+[.!?。？！])\s*([^.!?。？！]{2,130}[?!.。？！]?)$/u) ??
    raw
      .trim()
      .match(
        /^(.+?)\s+((?:(?:could|can|would) you (?:please )?|please )(?:repeat|say|read|ask|slow down|wait|give me)\b.{0,88}|(?:can|could|may) i (?:have|take) (?:a |one )?(?:moment|minute|second).{0,30}|(?:(?:let me (?:think|finish)|give me (?:a|one) (?:second|minute|moment))|i(?:['’]m| am) not (?:finished|done)(?: yet| speaking)?)[.!?]*)$/i,
      ) ??
    raw
      .trim()
      .match(
        /^(.+?)((?:请|麻烦)(?:再说|重复|重说|再读|说慢|稍等|等一下|给我).{0,28}|(?:等等[，, ]*)?(?:我)?(?:还没(?:说|答|讲|回答)完|还要补充|还想补充|还有一点|需要再想一下)[。！？]*)$/u,
      );
  if (!match || /(?:asked|said|told|说|问)[^.!?。？！]{0,20}[.!?。？！]?$/i.test(match[1])) return whole;
  const tail = requestKind(match[2]);
  if (tail === 'think' || tail === 'stop' || tail === 'repeat' || tail === 'slower' || tail === 'restart') {
    return {
      kind: tail,
      draft: tail === 'restart' ? '' : match[1].replace(/[,，]$/, ''),
      text: tail === 'restart' ? match[1] : match[2],
    };
  }
  return whole;
}

export function isPass(raw: string) {
  const s = direct(raw);
  return (
    isNonAnswer(raw) ||
    isNonAnswer(s) ||
    /^(?:(?:can (?:we|i)|could (?:we|i)|let'?s|please|i'?ll) )?(?:pass|skip|move on|next question|go to the next question)(?: (?:on )?(?:this|that|the)(?: one| question)?)?(?: please)?$/.test(
      s,
    ) ||
    /^(?:i (?:really |honestly )?(?:don'?t know|do not know|have no idea)|i'?m not sure)(?:[, ]+(?:sorry|on this one|about that|let'?s (?:skip|move on)|can we move on))?$/.test(
      s,
    ) ||
    /^(?:请|我想|我们)?(?:跳过|下一题|换一题|过)(?:这一题|这题|这个问题|吧)?$/.test(s)
  );
}

// "Sorry, 202 cases" can replace one measurement, not the entire story.
// If several values could be meant, keep the explicit correction verbatim.
function correctMeasurement(sentence: string, replacement: string) {
  const value = replacement.replace(/[.!?。！？]+$/, '');
  const correction = value.match(/^(\d+(?:[.,]\d+)*)(?:\s*([%\p{L}]+))?$/u);
  if (!correction) return;
  const unit = correction[2]?.toLowerCase();
  const time = /^(?:ms|s|milliseconds?|seconds?|minutes?|hours?|毫秒|秒|分钟|小时)$/;
  const percentage = /^(?:%|percent)$/;
  const options = [...sentence.matchAll(/\d+(?:[.,]\d+)*/g)].flatMap((match) => {
    const start = match.index!;
    if (start && /[a-zA-Z0-9_-]/.test(sentence[start - 1])) return [];
    let end = start + match[0].length;
    if (unit) {
      const suffix = sentence.slice(end).toLowerCase();
      const old = suffix.match(/^\s*([%a-z]+|毫秒|秒|分钟|小时)/)?.[1];
      if (
        old &&
        ((time.test(unit) && time.test(old)) ||
          (percentage.test(unit) && percentage.test(old)) ||
          old.replace(/s$/, '') === unit.replace(/s$/, ''))
      )
        end += suffix.indexOf(old) + old.length;
      else if (/^[\u4e00-\u9fff]+$/.test(unit) && suffix.trimStart().startsWith(unit))
        end += suffix.indexOf(unit) + unit.length;
      else return [];
    }
    return [sentence.slice(0, start) + value + sentence.slice(end)];
  });
  if (options.length !== 1) return null;
  return options[0] + (replacement.match(/[.!?。！？]$/)?.[0] ?? '');
}

// Only discard a retracted clause when an explicit correction has replacement
// content. Preserve preceding context and retain the unedited transcript for review.
export function correctedAnswer(raw: string) {
  const markers =
    /(?:\b(?:sorry[, ]+)?(?:let me correct (?:that|myself)|i take that back|scratch that|i misspoke|what i meant (?:was|is))\b|(?:^|(?<=[.!?]\s))correction(?=[:,.])|(?:对不起|抱歉)?[，, ]*(?:我说错了|我更正一下|纠正一下|准确地说|应该说)|[.,!?，。！？]\s*(?:(?:sorry|no)[, ]+(?:i (?:mean|meant) )?|i (?:mean|meant) |actually[, ]+(?:it was )?|(?:不好意思|抱歉|不对)[，, ]*(?:其实是|是|应该是))(?=\d+(?:[.,]\d+)*\s*[%\p{L}]*[.!?。！？]*\s*$))[\s.,:!，。！：—-]*/giu;
  const matches = [...raw.matchAll(markers)];
  if (!matches.length) return raw.trim();
  let result = raw.slice(0, matches[0].index);
  for (let i = 0; i < matches.length; i++) {
    const match = matches[i];
    const after = raw.slice(match.index! + match[0].length, matches[i + 1]?.index).trim();
    if (!after) return raw.trim();
    const previous = result.trim().replace(/[.!?。！？,，;；\s]+$/g, '');
    const before = previous.split(/(?<=[.!?。！？])\s+|(?<=[。！？])/u);
    const sentence = before.pop() ?? '';
    const revised = correctMeasurement(sentence, after);
    if (revised === null || (!revised && /^\d/.test(after))) return raw.trim();
    result = [...before, revised ?? after].join(' ');
  }
  return result.trim() || raw.trim();
}

type Pair = [string, string];
const clarify: Record<string, Pair> = {
  Introduction: [
    'Choose one project you worked on. What did you do that you would use again in this role?',
    '请选一个亲手参与的项目。哪部分工作能用在这个岗位上？',
  ],
  Discovery: [
    'Think of a request that changed after you saw how someone worked. What made you change direction?',
    '想一次你了解用户实际工作后调整需求的经历。是什么让你改变方向？',
  ],
  'Tool choice': [
    'Suppose someone asks about the refund policy and the amount on a specific order. Where would you get each answer?',
    '假设有人问退款政策和某个订单的金额。两种信息分别从哪里取？',
  ],
  Evaluation: [
    'Suppose the offline score went up. How would you check if users actually got their work done?',
    '假设离线分数变高了。怎样验证用户是否真的完成了任务？',
  ],
  Reliability: [
    'The request was sent, but you got no response. What would you do before trying the update again?',
    '请求已发出，没有收到结果。再次更新之前你会做什么？',
  ],
  Rollout: [
    'Your pilot worked for a small group. How would you decide who gets access next?',
    '试点小范围有效。你会怎么决定下一批开放给谁？',
  ],
  'Agent design': [
    'Let’s use a mailing address change. Which decision should always follow a fixed rule, regardless of what the model suggests?',
    '以修改邮寄地址为例。哪一步必须始终按固定规则执行，无论模型建议什么？',
  ],
  Retrieval: [
    'Two real product codes differ by one letter. What should happen when the user might have mistyped it?',
    '两个真实的产品码只差一个字母。用户有可能输错时，系统应该怎么做？',
  ],
  Debugging: [
    'The right document was found. How would you locate where the answer went wrong?',
    '已经找到了正确文档。你怎么定位答错的环节？',
  ],
  Latency: [
    'Suppose a request takes ten seconds. Where would you look to see which step used the most time?',
    '一个请求用了十秒。你会怎么判断时间主要花在哪一步？',
  ],
  Operations: [
    'Imagine you can’t reproduce the issue. What could the customer share to help you investigate?',
    '如果无法复现问题，你希望客户提供什么来帮助你调查？',
  ],
  'Project scope': [
    'Pick one project. Who needed it and what part was yours?',
    '选一个项目。谁需要它？你负责哪一部分？',
  ],
  Architecture: [
    'Take one user request. What happens from the moment it arrives until the response goes back?',
    '从一条用户请求进入系统说起，到返回结果，中间发生了什么？',
  ],
  'Trade-offs': [
    'What other option was on the table, and why did you pass on it?',
    '当时还考虑过什么方案，为什么最终没选？',
  ],
  Measurement: ['What did you check to see whether your change helped?', '你做过哪些验证来判断改动有没有用？'],
  Reflection: ['If you started again, what would you change first?', '如果重来一次，你最先会改哪里？'],
  Ownership: [
    'Think of a problem you noticed yourself. What did you do about it?',
    '回想一次你自己发现的问题。你采取了什么行动？',
  ],
  Conflict: [
    'Tell me about a decision that changed after you heard a different technical opinion.',
    '听到不同的技术意见后，你曾经怎么改变决定？',
  ],
  Ambiguity: [
    'When the team wasn’t sure what to build, what did you do first?',
    '团队还没想清楚要做什么时，你先做了什么？',
  ],
  Failure: [
    'Think of a time something went wrong. How did you tell the person affected?',
    '出问题时，你是怎么告诉受影响的人的？',
  ],
  Priorities: ['When did you ask for more time, and why?', '什么时候你争取了更多时间？为什么？'],
  Growth: ['What do you do differently now because of feedback?', '收到反馈后，你现在做事有什么变化？'],
  Generalization: [
    'The model improves on training data but gets worse on held-out data. Where would you start looking?',
    '训练集上表现变好，留出集上表现变差，你先查哪里？',
  ],
  Attention: [
    'What could happen if you left out the scaling step in attention?',
    '注意力计算里如果去掉缩放会发生什么？',
  ],
  Metrics: ['How would you decide when the classifier should flag a case?', '你如何决定分类器应该把哪些样本标为阳性？'],
  Leakage: [
    'What could go wrong if older and newer examples are mixed randomly?',
    '随机混合新旧样本可能造成什么问题？',
  ],
  Experimentation: [
    'The change worked in a test set but hurt real users. What would you investigate?',
    '离线测试变好，真实用户效果变差，你打算调查什么？',
  ],
  Requirements: [
    'Before picking a model, what do you need to know about how tickets are assigned?',
    '选模型前需要了解哪些工单分配的情况？',
  ],
  Data: [
    'How would you turn past tickets into examples for the model to learn from?',
    '你会怎么把过去的工单变成训练样本？',
  ],
  Model: ['What simple approach would you try first for routing?', '工单分流你会先试什么简单方案？'],
  Serving: [
    'Imagine the system can’t decide where to send a ticket in time. What happens next?',
    '如果系统来不及决定把工单发给谁，下一步怎么办？',
  ],
  Monitoring: [
    'How would you notice that new tickets are different from older ones?',
    '怎么发现新工单和以前的工单有差别？',
  ],
};

// A follow-up has its own goal. A design decision does not require a
// production metric, and a story about past work must allow an honest gap.
export function followUpGuidance(question: string, settings: Settings) {
  const match = (pattern: RegExp) => pattern.test(question);
  const choose = (clarify: Pair, tip: Pair) => ({
    clarification: clarify[settings.language === 'zh-CN' ? 1 : 0],
    tip: tip[settings.coaching === 'zh-CN' ? 1 : 0],
  });
  if (match(/\b(?:personally|your role|your contribution|your responsibility|own yourself)\b|个人|你负责|亲自/i))
    return choose(
      ['Which part was yours? You can give one example.', '哪部分是你负责的？举一个例子就好。'],
      [
        'Name one action you took. Credit teammates for the parts they owned.',
        '讲一个你做的动作，队友负责的部分也如实交代。',
      ],
    );
  // Keep a yes/no question about an earlier conversation separate
  // from a request for the experiment the candidate would run today.
  if (
    match(
      /^(?:did (?:you|your team)|have you|were you able to|was there|were there)\b|^(?:你|你们)?(?:当时|之前)?(?:有没有|是否|曾经)/i,
    )
  )
    return choose(
      ['Did that happen in your project? It’s fine if it didn’t.', '项目里实际发生过这件事吗？没有也可以直说。'],
      [
        'Start with what actually happened or what you don’t know. Add one detail before discussing the next step.',
        '先说明实际情况或你不确定的地方。给一个细节，再讲下一步。',
      ],
    );
  if (
    match(
      /\b(?:observed|observation|watched|noticed|saw|did you (?:see|notice|observe|hear)|how (?:did|could) you (?:know|tell))\b|观察|看到|发现了什么|当时怎么知道/i,
    )
  )
    return choose(
      ['What did you see or hear that led you to that conclusion?', '你当时看到了什么或听到了什么，让你得到这个结论？'],
      [
        'Describe a moment you remember, then explain your interpretation. Say if the evidence is indirect.',
        '描述一个你记得的场景，再解释你的判断。间接证据要说明来源。',
      ],
    );
  if (
    match(
      /(?:which|what) (?:specific )?(?:detail|field|attribute|identifier)|(?:which|what) .{0,20}(?:tell .{0,20}apart|distinguish)|哪(?:个|一项|项|条)(?:信息|字段|属性|细节|特征)/i,
    )
  )
    return choose(
      ['Which one detail would make the difference in this case?', '在这个例子中，哪一条具体信息能帮你作出判断？'],
      [
        'Name the detail and show how two different values would change your decision.',
        '明确指出一条信息，举例说明两个不同的值会怎样影响你的判断。',
      ],
    );
  if (
    match(
      /\b(?:measur\w*|evaluat\w*|metrics?|impact|outcomes?|success|verify|test|validat\w*|know (?:if|whether)|check whether)\b|衡量|验证|测量|指标|效果|评估|实际结果/i,
    )
  )
    return choose(
      ['What evidence would help you tell whether it worked?', '哪些证据能帮助你判断这件事有没有用？'],
      [
        'Name one outcome and how to check it. Distinguish a proposed test from a result you observed.',
        '说出一个结果指标和检查方法，区分计划中的验证与已观察到的结果。',
      ],
    );
  if (
    match(
      /\b(?:choose|decid\w*|route|trade.off|instead|alternativ\w*|prefer|between|both|why)\b|判断|选择|权衡|为什么|同时/i,
    )
  )
    return choose(
      [
        'Take one example where the choice is tricky. What would guide your decision?',
        '选一个难判断的例子。你会根据什么做决定？',
      ],
      [
        'Explain the decision with one example. Identify the condition that changes the choice.',
        '用一个例子解释判断过程，指出什么条件会改变选择。',
      ],
    );
  if (
    match(
      /^(?:what (?:if|happens if|would (?:you (?:do )?|happen )if)|how .{0,55}\b(?:if|when|in case)\b|if .{0,120},|(?:如果|假如|要是))/i,
    )
  )
    return choose(
      ['Suppose that happens. What is the first thing you would do?', '假设出现了这种情况，你会先做什么？'],
      [
        'Start with your first action. Say what you would check before deciding to continue or stop.',
        '先说第一个动作，再讲继续或停止之前要检查什么。',
      ],
    );
  if (match(/\bhow (?:do|does|can|could|would|should|the|your|you)\b|怎么做|如何处理|怎样实现|怎么判断/i))
    return choose(
      [
        'Walk me through one concrete example. Where does the important decision happen?',
        '用一个具体例子走一遍，关键判断发生在哪一步？',
      ],
      [
        'Trace a single example from the input to the decision, including who or what makes it.',
        '从输入讲到作出决定的那一步，明确由谁或哪个组件判断。',
      ],
    );
  return choose(
    [
      'Focus on the part I just asked about. One example is enough.',
      '只要回答我刚才追问的那一点就好，一个例子就够了。',
    ],
    [
      'Lead with your answer in one sentence. Use a new example or a reason to support it.',
      '先用一句话说出结论，再补充一个新例子或一条理由。',
    ],
  );
}

export function clarifyQuestion(card: CueCard, settings: Settings, request = '') {
  const zh = settings.language === 'zh-CN';
  // Provide concrete assumptions for the active scenario only. Don't turn
  // the candidate's wording into a new instruction for the coach.
  if (!card.followUp && card.topic === 'Agent design') {
    if (/read[- ]?only|write access|make changes|只读|写权限|修改权限/i.test(request))
      return zh
        ? '假设用户要实际修改收件地址。智能体可以发起请求，你会让哪个环节按固定规则处理？'
        : 'The user needs a real mailing address change. The assistant can request a write. Which step needs a fixed rule?';
    if (/authenticated|signed in|logged in|已登录|身份验证|已认证/i.test(request))
      return zh
        ? '假设用户已经登录。保存收件地址之前，系统还需要做什么检查？'
        : 'Assume the user is signed in. What still needs checking before the mailing address is saved?';
  }
  if (
    !card.followUp &&
    card.topic === 'Latency' &&
    /first (?:token|word)|end.to.end|completion|首字|首个|端到端|完成时间/i.test(request)
  )
    return zh
      ? '关注从发出请求到任务完成的总时间。你会怎么定位最慢的环节？'
      : 'Use the time from the request to the completed task. How would you isolate the slowest step?';
  if (
    !card.followUp &&
    card.topic === 'Evaluation' &&
    settings.track === 'fde' &&
    /offline|online|real users|离线|线上|真实用户/i.test(request)
  )
    return zh
      ? '假设离线检索已经有改善。你会怎样验证用户能否完成任务？可以讲你的验证计划。'
      : 'Assume offline retrieval improved. How would you test whether customers finish their task? A plan is fine.';
  if (card.clarification) return card.clarification;
  if (card.followUp) return followUpGuidance(card.question, settings).clarification;
  if (settings.track === 'custom')
    return zh
      ? '只需要回答这一点就好。可以先说你做了什么，或你打算怎么做，再举一个具体例子。'
      : 'Just focus on that one point. You can use a concrete example and talk me through your reasoning.';
  if (settings.track === 'agents' && card.topic === 'Evaluation')
    return zh
      ? '如果完成率提高但工具调用错误增多，你会怎么决定是否上线？'
      : 'More tasks finish, but more tool calls are wrong. How would you decide whether to release it?';
  if (settings.track === 'deep_dive' && card.topic === 'Debugging')
    return zh
      ? '想一个难复现的问题。你是如何定位的？'
      : 'Think of a bug you couldn’t reproduce easily. How did you find the cause?';
  if (settings.track === 'mlsd' && card.topic === 'Metrics')
    return zh
      ? '怎么判断工单分流有没有帮助到用户？'
      : 'How would you know if routing improved the customer experience?';
  if (settings.track === 'ml_breadth' && card.topic === 'Retrieval')
    return zh ? '什么样的搜索词用关键词匹配会更合适？' : 'What kind of search would work better with keyword matching?';
  return clarify[card.topic]?.[zh ? 1 : 0] ?? card.question;
}

// Role play is deliberately fictional. Don't claim facts about an employer,
// team, offer, or policy the candidate has not supplied.
export function answerCandidate(text: string, settings: Settings, previous = ''): string {
  const i = settings.language === 'zh-CN' ? 1 : 0;
  const choose = (en: string, zh: string) => (i ? zh : en);
  // A sign-off about one subject may be followed by a real new question.
  text = text.replace(
    /^no (?:more |further )?questions (?:about|on) [^,.?!]{1,60}[,. ]+but (?=what|where|how|who|why|when|which|could|can|is|does)/i,
    '',
  );
  if (
    /\b(?:salar(?:y|ies)|pay range|benefits?|compensation|visa|remote work|hiring decision|job offer|bonuses|equity|sponsorship)\b|薪资|薪酬|签证|待遇|录用|工资|年假/i.test(
      text,
    )
  )
    return choose(
      'I don’t have the employer’s terms. That’s worth asking the recruiter directly. What detail would help you decide?',
      '我没有该雇主的具体政策。这一点适合直接问招聘人员。你最希望确认什么？',
    );
  if (/hand.?off|hand(?:ed)? (?:it )?over|who (?:would )?owns?|交接|谁负责/i.test(text))
    return choose(
      'In our mock scenario, the engineer stays involved until support can reproduce a failure, roll back the change and name an escalation owner.',
      '在这次模拟里，工程师会跟到客服团队能复现故障、回滚变更，并且知道把问题升级给谁。',
    );
  if (
    /pilot|试点/i.test(previous) &&
    /example|for instance|pilot|what would that|what does that|举例|例子|试点|具体/i.test(text)
  )
    return choose(
      'For example, let one support team try a parts lookup alongside the old process. Review wrong matches together before expanding it.',
      '比如先让一个客服团队用新旧两种方法查零件，一起复盘匹配错误，再决定是否推广。',
    );
  if (/\b(?:evaluat|qualit|test|reliab|trust)|安全|评估|质量|测试/i.test(text))
    return choose(
      'In this scenario, we replay cases from support, then check a small pilot. I’d look at whether users finish the task and review risky tool calls separately.',
      '在这次模拟中，我们先回放客服案例，再小范围试点。我们会看用户是否完成任务，另外检查高风险的工具调用。',
    );
  if (/success|month|week|first|onboard|expect|90|优先|入职|衡量|成功/i.test(text))
    return settings.track === 'fde'
      ? choose(
          'I’d want you to sit with a customer, agree on one outcome, and own a small pilot through its first review. I’d look for a clear decision about what to change next.',
          '我希望你跟客户一起确定一个目标，负责一个小试点并完成首次复盘。重点是说清下一步应该改变什么。',
        )
      : choose(
          'I’d look for a first change you can own end to end, with a baseline, a test that would catch a regression, and a clear handoff to a teammate.',
          '我会看你能否独立完成一个改动，交代基线、回归测试和交接方式。',
        );
  if (/challeng|hardest|difficult|biggest|problem|难点|最大|挑战/i.test(text))
    return choose(
      'One challenge in our example is deciding when an agent should stop and ask for help. I’d want engineering and support to agree on the cases we can safely automate.',
      '在这个例子里，难点是判断智能体什么时候该停下来求助。我希望工程和客服团队一起决定哪些情况可以安全地自动化。',
    );
  if (/collaborat|work with|day.to.day|typical|team|partners|客户|日常|团队|协作/i.test(text))
    return choose(
      'Imagine a small team where you work directly with support and product. A typical cycle starts with reviewing a user problem and ends with checking a change together.',
      '可以想象一个小团队，你直接跟客服和产品合作。通常从了解一个用户问题开始，最后一起验证改动。',
    );
  if (/next step|process|next round|下一轮|流程/i.test(text))
    return choose(
      'For practice, I’d follow this conversation with a project deep dive. Bring one design decision and an example of how you tested it.',
      '练习时，我建议下一轮做项目深挖。准备一个设计决策和实际做过的验证。',
    );
  if (/ask (?:you )?(?:a |one )?question|反问|问个问题|i have a question/i.test(text))
    return choose('Of course. What would you like to know about the role?', '当然，你想了解这个岗位的哪方面？');
  if (/employer|雇主/i.test(previous))
    return choose(
      'I can’t verify that for this employer. I’d save the question for the hiring manager and ask for a recent example.',
      '我无法确认这家公司的实际情况。可以留给招聘经理，顺便请对方分享一个最近的例子。',
    );
  return choose(
    'I don’t have that detail about the employer. Would you like to explore what success looks like, the team’s biggest challenge, or how we evaluate our work?',
    '我没有这个雇主的具体信息。你想了解如何衡量成功、团队最大的挑战，还是我们怎样评估工作？',
  );
}

export function exchange(kind: RequestKind, raw: string, card: CueCard, settings: Settings): Exchange {
  const zh = settings.language === 'zh-CN';
  if (kind === 'hint' && settings.coaching !== settings.language)
    return { kind, text: raw, response: clarifyQuestion(card, settings) };
  if (kind === 'language') {
    const language = (!raw ? !zh : /chinese|mandarin|中文/i.test(raw)) ? 'zh-CN' : 'en-US';
    const answer = /(?:can|could|may) i\b|回答|^我/.test(direct(raw));
    if (answer) {
      const response =
        language === settings.language
          ? zh
            ? '可以，说出你的想法就好。'
            : 'Of course. Go ahead when you’re ready.'
          : zh
            ? '可以用英文打字回答。麦克风仍按中文识别。'
            : 'Yes, you can type in Chinese. The mic is still set to English. Try a short English summary when you’re ready.';
      return { kind, text: raw, response };
    }
    // Explain the current stage in the requested language once. Leave
    // recognition, future questions, and any agreed assumptions unchanged.
    const clarification = language === settings.language ? card.clarification : card.otherClarification;
    const response = clarifyQuestion({ ...card, clarification }, { ...settings, language });
    return { kind, text: raw, response, responseLanguage: language };
  }
  const lines: Record<typeof kind, string> = {
    example: zh
      ? '可以。选一个最能讲清你本人做了什么的例子。'
      : 'Of course. Choose an example where you can walk me through your own decision.',
    stop: zh
      ? '已暂停。你可以结束并复盘，或者继续练习这道题。'
      : 'We can pause here. End the session when you’re ready, or pick up this question again.',
    hint: card.tip,
    audio: zh ? '我收到了这条消息。可以继续说，也可以打字。' : 'Your message came through. Go ahead when you’re ready.',
    repeat: card.question,
    slower: card.question,
    clarify: clarifyQuestion(card, settings, raw),
    think: zh ? '当然，慢慢想。准备好了再继续。' : 'Of course. Take your time.',
    private: zh
      ? '当然可以。请省略姓名、客户名和保密数据，讲讲你的思路就好。'
      : 'Absolutely. Leave out names, sensitive figures and identifying details. Just talk me through your approach.',
    ask: answerCandidate(raw, settings),
    restart: zh ? '没问题，我们从这题重新开始。' : 'Sure. Let’s take that one from the top.',
    ready: zh ? '好的，请继续。' : 'Go ahead. I’m listening.',
    greeting: zh
      ? '很高兴见到你。我们从屏幕上的问题开始吧。'
      : 'Nice to meet you, too. Let’s start with the question on screen.',
  };
  return { kind, text: raw, response: lines[kind] };
}

export function transition(settings: Settings, card: CueCard, index: number) {
  if (settings.track === 'custom' || card.followUp) return '';
  const zh = settings.language === 'zh-CN';
  if (index === 0) return zh ? '你好，很高兴见到你。' : 'Hi, thanks for joining me.';
  if (
    settings.caseStudy &&
    (card.topic === 'Launch decision' || (card.topic === 'Pilot decision' && settings.length === 3))
  )
    return zh ? '最后，听听你的建议。' : 'One last decision before we wrap up.';
  if (card.topic === 'Discovery') return zh ? '我们来谈谈客户需求。' : 'Let’s talk about working with customers.';
  if (card.topic === 'Agent design') return zh ? '接下来聊聊智能体设计。' : 'Let’s look at an agent design problem.';
  if (card.topic === 'Tool choice') return zh ? '接下来换个场景。' : 'Let’s try a support scenario.';
  if (card.topic === 'Retrieval' && settings.track === 'agents')
    return zh ? '换个场景，来看一个检索问题。' : 'Let’s switch to search for a moment.';
  if (card.topic === 'Debugging') return zh ? '再来看看排查问题的思路。' : 'I’d like to hear how you troubleshoot.';
  if (card.topic === 'Architecture') return zh ? '我们深入看一下实现。' : 'Let’s go a little deeper into the design.';
  if (
    [
      'Handoff',
      'Human handoff',
      'Rollout',
      'Reflection',
      'Monitoring',
      'Growth',
      'Operations',
      'Experimentation',
    ].includes(card.topic)
  )
    return zh ? '最后一个话题。' : 'One last topic before we wrap up.';
  return '';
}
