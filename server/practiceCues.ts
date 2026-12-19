import type { coachInput, Coaching } from '../src/practice/session';
import { replayedEvidence } from './practiceGrounding';

type Input = ReturnType<typeof coachInput>;
type Pair = [string, string];

// Keep a failed access check distinct from an unsuccessful search. A
// speaker who has withheld a record should not be coached to disclose it.
export function preservesPrivacy(input: Input) {
  // A caller question may never mention access control. Respect an
  // explicit boundary the candidate introduces in the reply, too.
  const withheld =
    /\b(?:without|not|avoid|never)\s+(?:confirm\w*|reveal\w*|disclos\w*|say\w*)\b[^.!?]{0,55}\b(?:exists?|existence)\b|不(?:透露|确认|告知)[^。！？]{0,18}存在/i;
  return (
    withheld.test(input.answer) ||
    (/permissions?|authori[sz]|access (?:check|denied)|sign(?:ed)?[ -]?in|log(?:ged)?[ -]?in|权限|授权|登[录陆]/i.test(
      input.question,
    ) &&
      /\b(?:generic (?:access )?error|without (?:confirming|revealing)|not (?:reveal|disclose|confirm)|avoid (?:revealing|confirming))\b|不(?:透露|暴露|确认)|通用错误/i.test(
        input.answer,
      ))
  );
}

export function reversesRefusal(line: string, input: Input) {
  return (
    preservesPrivacy(input) &&
    /(?:check|tell|confirm|show|look up|verify|reveal|disclose)\b[^.?!]{0,48}(?:exists?|existence|order details?)|(?:检查|确认|告知|透露).{0,12}(?:存在|订单详情)/i.test(
      line,
    ) &&
    !/\b(?:not|never|avoid|without|don['’]?t)\b|不要|不应|避免|不会/i.test(line)
  );
}

// In local rehearsals the model changed a mailing address into a device
// location and a truncated input into a training-data problem. Only reject
// the detour when the speaker and the question gave no such premise.
export function unrelatedAdvice(text: string, input: Input) {
  if (input.track !== 'agents') return false;
  const context = [
    input.question,
    input.clarification,
    input.answer,
    ...input.history.flatMap((h) => [h.question, h.answer]),
  ].join(' ');
  const introduces = (topic: RegExp) => topic.test(text) && !topic.test(context);
  if (
    /(?:mailing |shipping |requested )?address|收件地址/i.test(context) &&
    introduces(/\b(?:current location|geolocation|gps|location tracking)\b|当前位置|地理位置|定位服务/i)
  )
    return true;
  if (
    /(?:passage|paragraph|context|truncat|cut off|上下文|段落|截断)/i.test(context) &&
    introduces(/\b(?:training data|training corpus|training examples)\b|训练数据|训练语料/i)
  )
    return true;
  return false;
}

export function deniesAccessCheck(text: string, input: Input) {
  return (
    input.track === 'agents' &&
    /\b(?:server|backend|back.end|api)\b[^.!?]{0,50}\b(?:verify|check|enforce)\b[^.!?]{0,40}\b(?:permissions?|ownership|authori[sz]ation)\b|(?:服务器|服务端|后端)[^。！？]{0,15}(?:检查|核对|验证|校验)(?:权限|归属)/i.test(
      input.answer,
    ) &&
    /\b(?:doesn['’]?t|does not|didn['’]?t|did not|fails? to|forgot to|missing|omits?|no)\b[^.!?]{0,65}\b(?:verify ownership|ownership|permission checks?|server(?:.side)? verification|authori[sz]ation)\b|(?:没有|未|缺少|遗漏)(?:提及|检查|核对|验证|校验)?(?:权限|归属)/i.test(
      text,
    )
  );
}

// Answering who can write a record does not explain how to interpret a
// request. Flag only a clear switch from intent recognition to ownership.
export function answersDifferentStep(input: Input) {
  return (
    input.track === 'agents' &&
    /\b(?:model|assistant|agent|llm) (?:would |can |should )?(?:interpret|identif|extract|detect|parse|recogni[sz])|模型.{0,8}(?:识别|提取|理解)/i.test(
      input.question,
    ) &&
    /\b(?:backend|server|api)\b[^.?!]{0,95}\b(?:ownership|owner|permissions?|authori[sz]ation)\b|(?:服务端|后端).{0,18}(?:权限|归属)/i.test(
      input.answer,
    ) &&
    !/\b(?:interpret\w*|identif\w*|extract\w*|detect\w*|pars\w*|recogni[sz]\w*|intent|field|utterance|message|input|text|instead|don't|wouldn't)\b|识别|提取|理解|意图|字段|消息|输入|不用|不让/i.test(
      input.answer,
    )
  );
}

// If a model just copies the question or quote, use a labeled rehearsal
// cue. Require evidence for each observation and avoid inferring outcomes.
export function agentCue(input: Input): CoachingCue | undefined {
  if (input.track !== 'agents' || input.introduction) return;
  const a = input.answer;
  const q = input.question;
  const lang = input.coaching === 'zh-CN' ? 1 : 0;
  const cue = (focus: Coaching['focus'], note: Pair, change: Pair): CoachingCue => ({
    focus,
    observation: note[lang],
    change: change[lang],
    practiceCue: true,
  });
  const server = /\b(?:server|backend|back.end|api)\b|服务端|后端|服务器/i.test(a);
  const access = /\b(?:ownership|owner|permission\w*|authori[sz]\w*|access rights?)\b|权限|授权|归属/i.test(a);
  if (server && access) {
    if (
      /invalid input|input is invalid|invalid (?:address|format)|输入无效|格式错误/i.test(q) &&
      !/invalid|format|malformed|格式|无效/i.test(a)
    )
      return cue(
        'relevance',
        [
          'You addressed who may make a change. The question asks about invalid input.',
          '你讲了谁能修改数据。这道追问关注输入无效时的处理。',
        ],
        [
          'Start with what the user sees when the value is invalid, then explain when the write stops.',
          '先说输入无效时用户会看到什么，再说明写入在哪一步停止。',
        ],
      );
    if (
      /model|llm|模型/i.test(a) &&
      /(?:must|would|should|will|needs? to) (?:verify|check|enforce)|(?:必须|需要|应当)(?:校验|检查|验证)/i.test(a)
    )
      return cue(
        'depth',
        [
          'You separate what the model interprets from the access check on the server.',
          '你区分了模型对请求的理解和服务端的权限检查。',
        ],
        [
          'Walk through what happens if the user loses access before the change is saved.',
          '说明提交更改前用户权限失效时会怎么处理。',
        ],
      );
    if (
      /\b(?:compare|match|check|verify)\b|核对|比较|验证/i.test(a) &&
      /\b(?:account|identity|record|signed.in)\b|账号|身份|记录/i.test(a)
    )
      return cue(
        'depth',
        [
          'You connect the access check to the account or record being changed.',
          '你把权限检查和要修改的账号或记录联系了起来。',
        ],
        [
          'Explain how you would keep the check valid if the record changes before the write.',
          '说明校验和写入之间记录发生变化时，你会如何处理。',
        ],
      );
  }
  const variants = /\b(?:variants?|product codes?|skus?|catalog|disambiguat\w*)\b|型号|商品编码|产品编号|消歧/i.test(
    a + ' ' + q,
  );
  if (variants && /\b(?:ask|confirm|clarify)\b|追问|确认|澄清/i.test(a)) {
    if (
      /which (?:specific )?(?:attribute|detail|field)|what (?:specific )?(?:attribute|detail|field)|哪个属性|哪项信息/i.test(
        q,
      ) &&
      !/colou?r|size|dimensions?|suffix|packaging|region|voltage|left|right|unit|capacity|尺寸|颜色|规格|后缀|地区|容量/i.test(
        a,
      )
    )
      return cue(
        'relevance',
        [
          'You explained what to do if the match stays unclear. The interviewer asked for the detail that separates the items.',
          '你提到了无法确认时的处理办法。面试官想听到一个能区分候选项的具体属性。',
        ],
        [
          'Pick two similar items and name the one field you would ask the customer to check.',
          '选两个相似型号，明确说出要请客户核对的一个字段。',
        ],
      );
    if (/hand (?:it |off )?to|hand.?off|escalat\w*|转人工|升级/i.test(a))
      return cue(
        'tradeoffs',
        [
          'You give the user a way forward when a match cannot be confirmed.',
          '你给出了无法确认匹配项时继续处理的办法。',
        ],
        [
          'Name the detail you would pass to support so the user does not have to start over.',
          '说明交接给客服时保留哪条信息，避免用户重头再来。',
        ],
      );
    if (/exact match|normaliz\w*|two|both|多个|两个|精确|归一/i.test(a))
      return cue(
        'depth',
        [
          'You distinguish a possible match from one the user has confirmed.',
          '你区分了可能匹配的候选项和用户确认过的结果。',
        ],
        [
          'Say the exact question you would ask to distinguish two similar items.',
          '用一句实际会问用户的话，区分两个相似的候选项。',
        ],
      );
  }
  if (/\b(?:prompt|context|passage|paragraph|retriev\w*)\b|提示词|上下文|段落|检索/i.test(a)) {
    if (replayedEvidence(a))
      return cue(
        'evidence',
        [
          'You describe how to test whether missing evidence explains the answer.',
          '你说明了怎样检验回答错误是否由证据缺失引起。',
        ],
        [
          'Name the result that would rule out missing text and where you would look next.',
          '说出什么结果可以排除文本缺失的可能，以及下一步会查哪里。',
        ],
      );
    if (
      /\b(?:constant|fixed|unchanged|same)\b|固定|不变/i.test(a) &&
      /\b(?:vary|change|switch|replace)\b|改变|替换|只改/i.test(a)
    )
      return cue(
        'evidence',
        [
          'You describe what stays fixed and what changes in the comparison.',
          '你说明了对比中哪些因素固定、哪个因素变化。',
        ],
        [
          'Name the result that would rule out your first explanation and where you would look next.',
          '说出什么结果可以排除最初的推测，以及下一步查哪里。',
        ],
      );
    if (
      /\b(?:compare|inspect|trace|replay)\b|比较|检查|追踪|回放/i.test(a) &&
      /truncat|missing|cut off|sent to|截断|丢失|传给/i.test(a)
    )
      return cue(
        'depth',
        [
          'You check whether the model received the evidence that retrieval found.',
          '你检查了检索得到的证据能否完整传给模型。',
        ],
        [
          'Point to the two versions of the text you would compare and the difference that would matter.',
          '指出要对比的两份文本，以及哪种差异会影响结论。',
        ],
      );
  }
}

export type CoachingCue = Pick<Coaching, 'focus' | 'observation' | 'change' | 'practiceCue'>;
