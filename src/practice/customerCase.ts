import type { CueCard, Settings } from './questions';
import type { Coaching } from './session';
import { materialTopic } from './materials';

// One fictional customer across the round. Only the predefined scenarios
// below can be spoken. A candidate's transcript never becomes TTS input.
type Pair = [string, string];
type Stage = { topic: string; ask: Pair; clarify: Pair; tip: Pair };

const discovery: Stage = {
  topic: 'Customer discovery',
  ask: [
    'The support lead wants a chatbot. What would you investigate first?',
    '主管想做个聊天机器人。你会先调查什么？',
  ],
  clarify: [
    'You can sit in on one call today. What would you want to learn before agreeing to a build?',
    '今天你可以旁听一次客服电话。答应开发之前，你最想弄清什么？',
  ],
  tip: [
    'Name one step to observe and what would change your mind about building a chatbot.',
    '说出要观察的一个步骤，以及什么发现会改变你对聊天机器人方案的看法。',
  ],
};
const boundary: Stage = {
  topic: 'Action boundary',
  ask: [
    'If an agent helps place orders, which decision must stay outside the model?',
    '如果由智能体协助下单，哪个决定必须留在模型之外？',
  ],
  clarify: [
    'The rep is signed in. What still needs checking before an order can be placed?',
    '客服已经登录。真正下单前还要检查什么？',
  ],
  tip: [
    'Walk through the boundary between suggesting a part and authorizing an order.',
    '说明推荐配件和授权下单之间的边界。',
  ],
};
const ambiguous: Stage = {
  topic: 'Similar parts',
  ask: [
    'The rep enters a partial code. Two parts match, one for each side of the machine. What should happen next?',
    '客服输入了不完整的编号，匹配到机器左右两侧的两种配件。下一步怎么处理？',
  ],
  clarify: [
    'The customer does not have the full code. How would you resolve the ambiguity?',
    '客户没有完整编号。你会怎么消除歧义？',
  ],
  tip: [
    'Say exactly what you would ask the customer and when you would stop the order.',
    '用一句实际会问客户的话消除歧义，说明什么情况下要停止下单。',
  ],
};
const changed: Stage = {
  topic: 'Similar parts',
  ask: [
    'The rep confirms a part, then edits the code to a similar variant. What should happen to the earlier confirmation?',
    '客服确认了一个型号，随后又把编号改成了相近的另一个型号。原先的确认该怎么处理？',
  ],
  clarify: [
    'The first confirmation was for a left-hand part. The new code is for the right. What can the system safely reuse?',
    '之前确认的是左侧配件，新编号对应右侧配件。哪些信息还可以安全复用？',
  ],
  tip: [
    'Identify what the user confirmed, what changed, and which check must run again before the order.',
    '说明用户原先确认的对象、发生的变化和下单前必须重做的检查。',
  ],
};
const pilot: Stage = {
  topic: 'Pilot decision',
  ask: [
    'In the pilot, offline matches improved but wrong shipments stayed flat. What would you investigate before expanding?',
    '试点的离线匹配率提高了，发错货的比例却没变。推广前你会调查什么？',
  ],
  clarify: [
    'Pick one wrong shipment. How would you find the step where the wrong part was chosen?',
    '选一笔发错货的订单。怎么定位在哪一步选错了配件？',
  ],
  tip: [
    'Trace a case from search to shipment. Separate an offline match from the outcome the customer sees.',
    '从搜索追踪到发货，区分离线匹配和客户实际收到的结果。',
  ],
};
const escalations: Stage = {
  topic: 'Pilot decision',
  ask: [
    'In the pilot, fewer wrong parts ship, but more calls go to a specialist. How would you decide whether to expand?',
    '试点中发错货的情况少了，但转交给专家的电话多了。你会怎么决定是否推广？',
  ],
  clarify: [
    'A specialist can prevent a costly mistake but adds waiting time. What evidence would help you weigh that trade-off?',
    '专家能避免代价高的错误，但会增加等待时间。什么证据能帮助你做取舍？',
  ],
  tip: [
    'Compare the cost of wrong shipments with specialist time for the same mix of cases. Give a decision rule.',
    '在相近的订单构成下比较错发和专家耗时的代价，给出决策依据。',
  ],
};
const scale: Stage[] = [
  {
    topic: 'Conflicting records',
    ask: [
      'The catalog says a replacement fits, but a newer service bulletin says it does not. What should the rep see?',
      '目录说替换件可以安装，新维修公告却说不行。你会让客服看到什么？',
    ],
    clarify: [
      'The customer is waiting on the phone. What can you safely tell them while the records disagree?',
      '客户还在电话上。信息不一致时，哪些内容可以放心告诉客户？',
    ],
    tip: [
      'Name the source owner, how to show uncertainty and what would let the rep resume the order.',
      '说明由谁确认权威来源、如何展示不确定性，以及什么条件下可以继续下单。',
    ],
  },
  {
    topic: 'Order recovery',
    ask: [
      'The order request times out and the customer is still on the line. What would you do before trying again?',
      '提交订单超时了，客户还在电话上。重试前你会做什么？',
    ],
    clarify: [
      'You do not know whether the first order went through. How would you avoid a duplicate shipment?',
      '第一笔订单是否成功还不清楚。怎么防止重复发货？',
    ],
    tip: [
      'Trace the original request, explain how duplicate work is prevented and give the rep a safe next step.',
      '追踪原始请求，说明如何避免重复操作，并告诉客服接下来可以做什么。',
    ],
  },
  {
    topic: 'Launch decision',
    ask: [
      'The director wants every branch using the assistant next week. What would you recommend on the launch call?',
      '负责人希望下周每个分部都使用这个助手。上线会议上你会给出什么建议？',
    ],
    clarify: [
      'You can recommend a smaller rollout or a delay. What would make you change that decision?',
      '你也可以建议小范围上线或推迟。什么条件会让你改变决定？',
    ],
    tip: [
      'Make a recommendation, name the evidence you still need and say who can pause the rollout.',
      '明确建议、缺少的证据以及谁可以叫停上线。',
    ],
  },
];

export function caseStages(settings: Settings, previous = ''): CueCard[] {
  const en = settings.language === 'en-US';
  const first = settings.track === 'agents' ? boundary : discovery;
  const confirmed = /\b(?:confirm\w*|approv\w*|sign.off)\b|确认|审批/i.test(previous);
  const escalated =
    /\b(?:escalat\w*|specialist|hand.?off|hand (?:it )?(?:over|to)|human review)\b|转人工|专家|交给人工/i.test(
      previous,
    );
  const stages = [first, confirmed ? changed : ambiguous, escalated ? escalations : pilot, ...scale];
  const cards = stages.slice(0, settings.length).map((s) => ({
    topic: s.topic,
    followUp: false,
    question: s.ask[en ? 0 : 1],
    clarification: s.clarify[en ? 0 : 1],
    otherClarification: s.clarify[en ? 1 : 0],
    tip: s.tip[settings.coaching === 'zh-CN' ? 1 : 0],
  }));
  const topic = materialTopic(settings, !en);
  let intro = en ? 'A parts desk keeps shipping the wrong variant. ' : '配件客服经常发错型号。';
  if (topic?.search || topic?.structured) {
    const detail = topic.search
      ? en
        ? 'Reps search a catalog by description.'
        : '客服会在配件描述中搜索。'
      : en
        ? 'Reps look up codes in a product table.'
        : '客服会在商品表里查编号。';
    intro += detail + (en ? ' ' : '');
  }
  cards[0].question = intro + cards[0].question;
  return cards;
}

// Keep the exercise on what the speaker actually said. A changed code
// does not prove a rep made a mistake, and the customer's initial request
// does not commit the candidate to building the proposed solution.
export function caseCoaching(settings: Settings, item: CueCard, answer: string, feedback: Coaching, probe?: string) {
  const cn = settings.coaching === 'zh-CN';
  const tip = (en: string, zh: string) => (cn ? zh : en);
  const ask = (en: string, zh: string) => (settings.language === 'zh-CN' ? zh : en);
  const content = feedback.observation + ' ' + feedback.change;
  let observation = '';
  let change = '';
  let alternative = '';
  let wrongAssumption = false;
  let redundant = false;
  // A customer request is still an option. Keep the choice open until
  // the candidate actually describes adopting it, including in a probe.
  const assumesChatbot =
    /(?:ensure|make sure|confirm|so that|before building|decision to build).{0,28}(?:chatbot|bot)\b|(?:确保|保证|决定做).{0,12}机器人/i;
  const committed =
    /\b(?:i|we) (?:chose|decided|would build|built|recommend)\b[^.?!]{0,30}\b(?:chatbot|bot)\b|我(?:们)?(?:决定|建议|会做).{0,10}机器人/i.test(
      answer,
    );
  if (
    item.topic === 'Customer discovery' &&
    /\b(?:shadow|watch|observ\w*|sit in|sit with|walk through)\b|观察|旁听|跟访/i.test(answer)
  ) {
    observation = tip(
      'Watching a call can separate a lookup problem from an error later in fulfillment.',
      '旁听一次电话能帮助你区分查找问题和后续履约问题。',
    );
    change = tip(
      'Name one finding that would make you recommend a different fix to the support lead.',
      '说出一个会让你向主管建议换方案的发现。',
    );
    alternative = ask(
      'What would you look for on that call to rule out a chatbot?',
      '旁听时看到什么情况，你就会排除聊天机器人方案？',
    );
    wrongAssumption =
      !committed &&
      (assumesChatbot.test(content) ||
        /(?:your (?:plan|decision) to build|you (?:chose|decided) to build|你决定做)/i.test(content));
    redundant =
      /chatbot|proposal|pain points|聊天机器人|提议/i.test(probe ?? '') &&
      !/rule out|against|instead|whether|排除|是否/i.test(probe ?? '');
  } else if (
    item.topic === 'Customer discovery' &&
    /listen|hear|read(?:ing)? back|听|复述/i.test(answer) &&
    /compar\w*|check|match|比较|核对|对照/i.test(answer) &&
    /saved|record|order|保存|记录|订单/i.test(answer)
  ) {
    observation = tip(
      'Comparing the call with the order can show where the two diverge.',
      '对照通话和订单，有助于定位两者在哪一步出现了偏差。',
    );
    change = tip(
      'Explain what you would investigate if the order matched the call but the wrong part still shipped.',
      '如果订单和通话一致，实际却发错了货，说说接下来会查哪里。',
    );
    wrongAssumption = !committed && assumesChatbot.test(content);
    redundant = !committed && assumesChatbot.test(probe ?? '');
    alternative = ask(
      'What would you check next if the order matched the call?',
      '如果订单和通话一致，你会接着检查哪里？',
    );
  } else if (item.topic === 'Customer discovery' && /fulfillment|dispatch|仓库|发货|履约/i.test(answer)) {
    observation = tip(
      'You consider whether the error happened after the order was placed.',
      '你考虑到了订单提交后才出错的可能性。',
    );
    change = tip(
      'Identify the two records that would tell you where the part code changed.',
      '说明要对照哪两条记录，才能定位编号在哪里变了。',
    );
    wrongAssumption = !committed && assumesChatbot.test(content);
  } else if (item.topic === 'Similar parts' && /stale|version|concurren|版本|并发/i.test(answer)) {
    observation = tip(
      'You consider what happens when the order changes between review and saving.',
      '你考虑了复核后到保存前订单被修改的情形。',
    );
    change = tip(
      'Walk the rep through the message they see and the action they can take after a conflict.',
      '发生冲突后，说明客服看到的提示和可以执行的下一步。',
    );
  } else if (
    item.topic === 'Similar parts' &&
    /invalidat\w*|reconfirm|confirm again|重新确认|作废|失效/i.test(answer)
  ) {
    observation = tip(
      'Checking again ties the approval to the item the customer actually wants.',
      '重新确认能让授权对应到客户真正需要的型号。',
    );
    change = tip(
      'Explain how you would prevent another edit between confirmation and ordering.',
      '说明怎样防止确认和下单之间再次改号。',
    );
    alternative = ask(
      'What if two reps edit the same order at the same time?',
      '如果两位客服同时修改同一笔订单，怎么办？',
    );
    const blame = /rep['’]s (?:mistake|error)|rep made a mistake|客服(?:的)?(?:错误|失误)/i;
    wrongAssumption = blame.test(content) && !blame.test(answer);
    redundant =
      blame.test(probe ?? '') ||
      (/unsure|uncertain|不确定/i.test(probe ?? '') && /specialist|hand.?off|转人工|专家/i.test(answer));
  } else if (item.topic === 'Similar parts' && /specialist|hand.?off|人工|专家/i.test(answer)) {
    observation = tip(
      'You keep the unresolved order with a person who can investigate it.',
      '你考虑了由人工接手尚未解决的订单。',
    );
    change = tip(
      'Explain what would allow the specialist to release the order.',
      '说明专家确认什么信息后才能放行订单。',
    );
  } else if (item.topic === 'Pilot decision' && /queue|specialist|escalat\w*|排队|专家|转人工/i.test(answer)) {
    observation = tip(
      'You bring the workload on specialists into the launch decision.',
      '你把专家的工作量纳入了上线决策。',
    );
    change = item.followUp
      ? tip(
          'Close with a short recommendation to the support lead and a date to revisit it.',
          '最后给主管一个简短建议，说明何时复查。',
        )
      : tip(
          'Define what a manageable queue would mean to a waiting customer.',
          '从等待中的客户角度，定义什么样的排队情况可以接受。',
        );
    alternative = ask(
      'When would the extra wait outweigh the drop in wrong shipments?',
      '什么情况下，等待时间增加的代价会超过错发率下降的收益？',
    );
    // A question about confirming a single part belongs to the previous
    // stage unless it also asks about the cost of the rollout.
    const assumesValue =
      /(?:despite|given that|since|now that|already).{0,65}(?:cost.effective|profitable|saved money)|既然.{0,20}(?:有收益|已经省钱|划算)/i;
    redundant =
      (assumesValue.test(probe ?? '') && !/cost.effective|profitable|saved money|有收益|省钱|划算/i.test(answer)) ||
      (/what (?:specific )?metrics|which metrics|什么指标/i.test(probe ?? '') &&
        /per (?:order|case)|每(?:单|个)/i.test(answer)) ||
      (/unsure|uncertain|confirm\w* (?:a |the )?(?:part|variant|code)|无法确认|不确定|确认型号/i.test(probe ?? '') &&
        !/queue|pilot|expand|cost|wait|time|specialist|shipments|排队|试点|扩大|成本|等待|专家|错发率/i.test(
          probe ?? '',
        ));
  }
  if (observation && (feedback.practiceCue || wrongAssumption)) {
    feedback = { ...feedback, observation, change, practiceCue: true, changeCue: undefined };
  } else if (change && feedback.changeCue) feedback = { ...feedback, change };
  if (probe && alternative && redundant && !item.followUp) probe = alternative;
  return { feedback, probe };
}
