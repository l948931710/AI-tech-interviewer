import { materialTopic, type Materials } from './materials';
import { introduction, type Opening } from './introduction';
import type { Provider } from './providers';
import { targetTip, type Target } from './progress';
import { materialScenario, scenarios } from './scenarios';
import { caseStages } from './customerCase';
import type { InterviewLanguage, InterviewMode } from '../agent/types';

export const tracks = {
  fde: 'FDE & AI engineering',
  agents: 'AI engineering · Agent systems',
  deep_dive: 'Project deep dive',
  behavioral: 'Behavioral',
  ml_breadth: 'ML fundamentals',
  mlsd: 'ML system design',
  custom: 'My questions',
} as const satisfies Record<InterviewMode | 'fde' | 'agents' | 'custom', string>;
export type Track = keyof typeof tracks;

// The same plan supplies the offline questions and the agenda for the AI.
// Each cue has one concrete rehearsal goal in both feedback languages.
type Cue = [topic: string, english: string, chinese: string, tip: string, chineseTip: string];
const bank: Record<Exclude<Track, 'custom'>, Cue[]> = {
  fde: [
    [
      'Project scope',
      'Which project best shows what you could bring to this {role} role?',
      '哪个项目最能说明你能为 {role} 岗位带来什么？',
      'Name the user, the constraint, and one decision you owned.',
      '说明用户、限制条件和一个你亲自做的决定。',
    ],
    [
      'Discovery',
      'Tell me about a time a user asked for the wrong solution. How did you uncover the real problem?',
      '用户提出的方案不合适时，你是怎么发现真正需求的？',
      'Quote the original request, name what you observed in the workflow, then explain what changed in scope.',
      '说清最初的要求、现场观察和最终的范围变化。',
    ],
    [
      'Tool choice',
      'A support agent must answer questions about policy and live order totals. How would you decide which tools it can use?',
      '一个客服助手要回答政策和实时订单金额的问题，你会怎么选择它能用的工具？',
      'Trace one request through retrieval or a structured lookup. Identify where the source of truth and permission check belong.',
      '用一条请求说明检索或结构化查询路径，指出权威数据源和权限校验的位置。',
    ],
    [
      'Evaluation',
      'How would you tell whether better retrieval actually helped customers finish their task?',
      '你会怎么验证检索效果提升是否真的帮助客户完成了任务？',
      'Separate offline retrieval quality from task success. Define the baseline, denominator and a failure case.',
      '区分离线检索质量与任务成功率，交代基线、分母和失败样例。',
    ],
    [
      'Reliability',
      'An agent times out after requesting an order update. How would you handle a retry?',
      '智能体发起订单更新后超时，你会怎样处理重试？',
      'Explain how you would check the prior outcome, prevent duplicate side effects and escalate ambiguity.',
      '说明如何确认上一次操作结果、防止重复执行并上报不确定状态。',
    ],
    [
      'Rollout',
      'A pilot looks promising, but the customer wants a company-wide launch next week. What would you recommend?',
      '试点效果不错，客户希望下周全公司上线，你会怎么建议？',
      'Propose a rollout gate, a rollback trigger and a way to learn from actual users.',
      '给出放量条件、回滚触发点和收集真实反馈的方法。',
    ],
  ],
  agents: [
    [
      'Agent design',
      'A customer wants an autonomous assistant for account changes. Which step would you keep deterministic?',
      '客户想要一个能自主管理账户变更的助手，你会把哪一步保留为确定性流程？',
      'Name one decision the model can make, one action it cannot authorize and the boundary between them.',
      '说明一个模型可以做的决定、不能授权的操作，以及两者的边界。',
    ],
    [
      'Retrieval',
      'Users often mistype product codes. How would you find the right record without silently choosing the wrong variant?',
      '用户经常输错产品编号，你如何避免静默匹配到错误的变体？',
      'Give an ambiguous example. Explain candidate generation, disambiguation and when to ask the user.',
      '举出歧义例子，解释候选召回、消歧和追问条件。',
    ],
    [
      'Debugging',
      'A support assistant retrieved the correct document but gave the wrong answer. Where would you look first?',
      '客服助手找到了正确文档却答错了，你从哪里开始排查？',
      'Trace one request from retrieved passages to final context and output. Isolate one failure with a replay.',
      '跟踪一次请求的召回、最终上下文和输出，用回放隔离一个故障。',
    ],
    [
      'Latency',
      'Your agent misses its response-time target on complex tasks. How would you find the bottleneck?',
      '复杂任务的响应时间不达标，你如何定位瓶颈？',
      'Break down one slow trace by stage. Distinguish the first visible response from task completion.',
      '按阶段拆解慢请求，区分首次响应和任务完成。',
    ],
    [
      'Evaluation',
      'A new prompt increases task completion but calls the wrong tool more often. How would you decide whether to ship?',
      '新提示提升了完成率，却更常选错工具，你如何决定是否上线？',
      'Segment errors by severity and reversibility. Name an explicit release criterion.',
      '按严重程度和可逆性划分错误，说明上线条件。',
    ],
    [
      'Operations',
      'A customer reports an intermittent wrong answer that your tests never reproduce. What would you ask for?',
      '客户报告偶发答错，测试无法复现，你会先向客户了解什么？',
      'Specify the minimum replay context, how you would protect sensitive data and how you would close the loop.',
      '说明最小复现信息、敏感数据保护和反馈闭环。',
    ],
  ],
  deep_dive: [
    [
      'Project scope',
      'Which project best shows what you could bring to this {role} role?',
      '哪个项目最能说明你能为 {role} 岗位带来什么？',
      'Name the user, the constraint, and one decision you owned.',
      '说明用户、约束和一个由你负责的决定。',
    ],
    [
      'Architecture',
      'Can you trace a single request through that system?',
      '请沿着一条请求介绍这个系统的处理流程。',
      'Follow the data across boundaries and name the source of truth.',
      '沿数据流解释模块边界和权威数据源。',
    ],
    [
      'Trade-offs',
      'What alternative did you seriously consider before settling on that design?',
      '确定这个设计之前，你认真考虑过哪个备选方案？',
      'Compare two choices under the same constraint and state what you sacrificed.',
      '在相同约束下比较两个选择，说清代价。',
    ],
    [
      'Measurement',
      'What evidence do you have that the change worked?',
      '你有什么证据说明改动有效？',
      'Define the metric and comparison group. Separate observed changes from causal claims.',
      '交代指标和对照方式，区分观察结果与因果关系。',
    ],
    [
      'Debugging',
      'How did you track down a failure that was hard to reproduce?',
      '请讲一个难以复现的故障。',
      'Trace a symptom to a hypothesis, a discriminating test and a regression check.',
      '从现象讲到假设、验证和回归测试。',
    ],
    [
      'Reflection',
      'What would you redesign today given the same constraints?',
      '在同样的约束下，今天你会重新设计哪个部分？',
      'Identify the bottleneck and how you would test the new approach.',
      '说明瓶颈，以及如何验证新方案。',
    ],
  ],
  behavioral: [
    [
      'Ownership',
      'Can you walk me through a problem you took on before anyone assigned it to you?',
      '讲一次你主动承担职责之外问题的经历。',
      'Keep the setup short. Describe what you personally did and what changed.',
      '简述背景，重点说你的具体行动和变化。',
    ],
    [
      'Conflict',
      'When did a technical disagreement change your approach?',
      '讲一次技术分歧改变了你做法的经历。',
      'Represent the other view fairly and identify the evidence that changed the decision.',
      '客观描述对方观点，以及改变决定的证据。',
    ],
    [
      'Ambiguity',
      'How did you move forward on a project with unclear requirements?',
      '需求不清晰时，你是怎么推进项目的？',
      'Describe an assumption you tested with a stakeholder.',
      '讲一个你向利益相关方验证的假设。',
    ],
    [
      'Failure',
      'How did you explain a mistake to a stakeholder?',
      '讲一次你必须向相关人员解释错误的经历。',
      'Own the mistake, explain the impact and give one prevention step.',
      '承担责任，解释影响并说明预防措施。',
    ],
    [
      'Priorities',
      'When did you push back on a deadline?',
      '你什么时候对截止时间提出过不同意见？',
      'Explain the risk, negotiation and actual outcome.',
      '说明风险、协商过程和实际结果。',
    ],
    [
      'Growth',
      'What piece of feedback changed the way you work?',
      '哪条反馈改变了你的工作方式？',
      'Contrast specific behaviors before and after the feedback.',
      '用具体行为说明收到反馈前后的差异。',
    ],
  ],
  ml_breadth: [
    [
      'Generalization',
      'Validation performance is falling while training performance improves. What would you check first?',
      '训练效果变好但验证效果下降，你先检查什么？',
      'Give a plausible mechanism and a test that distinguishes it from a data issue.',
      '说明机制和能区分数据问题的验证方法。',
    ],
    [
      'Attention',
      'Why do we scale the dot product before applying softmax in attention?',
      '注意力中点积为什么要在 softmax 之前缩放？',
      'Connect dimension to logit variance and saturation.',
      '把维度、分数方差和饱和现象联系起来。',
    ],
    [
      'Metrics',
      'How would you choose a threshold for a rare-event classifier?',
      '如何为稀有事件分类器选择阈值？',
      'Use class prevalence, error costs and a held-out set.',
      '说明类别比例、错误代价与留出集的作用。',
    ],
    [
      'Leakage',
      'Why might a random split overstate the quality of a recommendation model?',
      '随机切分为什么可能高估推荐模型的效果？',
      'Give a concrete leakage path and a split that reflects deployment.',
      '举出具体泄漏路径和贴近上线情况的切分方式。',
    ],
    [
      'Retrieval',
      'When might a lexical retriever outperform a dense retriever?',
      '词法检索在什么情况下可能优于向量检索？',
      'Use a real query pattern and explain how you would compare both retrievers.',
      '以一种查询模式为例并说明对比方式。',
    ],
    [
      'Experimentation',
      'A ranking model wins offline but loses online. How would you investigate?',
      '排序模型离线指标更好但线上更差，你怎么排查？',
      'Name a mismatch and a test that could falsify your explanation.',
      '指出一种不一致，并给出能证伪解释的测试。',
    ],
  ],
  mlsd: [
    [
      'Requirements',
      'Design a support ticket routing system. What would you clarify before modeling?',
      '请设计客服工单分流系统。建模前你会先澄清什么？',
      'Set a user, an explicit prediction target and a scale assumption.',
      '明确用户、预测目标和规模假设。',
    ],
    [
      'Metrics',
      'How would you measure the success of the routing system?',
      '如何衡量分流系统的成功？',
      'Connect an offline metric to a user outcome and a safety guardrail.',
      '把离线指标与用户结果和保护指标联系起来。',
    ],
    [
      'Data',
      'How would you construct training examples from historical tickets?',
      '如何利用历史工单构造训练样本？',
      'Define a label and point-in-time features. Check for leakage.',
      '定义标签和当时可用的特征，检查泄漏。',
    ],
    [
      'Model',
      'Which baseline would you ship first?',
      '你会先上线哪个基线模型？',
      'Defend a simple baseline and define when to upgrade it.',
      '论证简单基线的选择及升级条件。',
    ],
    [
      'Serving',
      'What happens to a new ticket when the model is slow or uncertain?',
      '模型响应慢或置信度低时，如何处理新工单？',
      'Give a latency budget, fallback and handoff path.',
      '给出延迟预算、降级和人工接管路径。',
    ],
    [
      'Monitoring',
      'How would you detect and respond to changes in ticket mix?',
      '工单分布改变时，你怎么发现并应对？',
      'Define drift signals, feedback delay and a rollback condition.',
      '定义漂移信号、反馈延迟和回滚条件。',
    ],
  ],
};

export interface Settings extends Materials {
  role: string;
  track: Track;
  length: 3 | 6;
  language: InterviewLanguage;
  coaching: InterviewLanguage;
  custom: string;
  style: 'coach' | 'mock';
  provider: Provider;
  readAloud: boolean;
  target?: Target;
  alternate?: boolean;
  caseStudy?: boolean;
  opening?: Opening;
}

export const defaults: Settings = {
  role: 'Forward Deployed AI Engineer',
  track: 'fde',
  length: 3,
  language: 'en-US',
  coaching: 'en-US',
  context: '',
  resume: '',
  jobDescription: '',
  custom: '',
  style: 'coach',
  provider: 'guide',
  readAloud: false,
};

export interface CueCard {
  topic: string;
  question: string;
  tip: string;
  followUp: boolean;
  clarification?: string;
  otherClarification?: string;
}

export function plan(settings: Settings, previous = ''): CueCard[] {
  const { track, language, coaching, role } = settings;
  if (track === 'custom') {
    return settings.custom
      .split(/\r?\n/)
      .map((q) => q.trim())
      .filter(Boolean)
      .map((question, i) => ({
        topic: 'Question ' + (i + 1),
        question,
        followUp: false,
        tip:
          coaching === 'en-US'
            ? 'Answer the exact question first. Support your answer with one specific example and state its limits.'
            : '先直接回答题目，再用一个具体例子支撑并说明边界。',
      }));
  }
  const alternate = !!settings.alternate && (track === 'fde' || track === 'agents');
  const zh = language === 'zh-CN';
  const linked = settings.caseStudy && (track === 'fde' || track === 'agents');
  const withIntro = !linked && !alternate && (track === 'fde' || track === 'agents') && settings.opening !== 'direct';
  const anchor = linked ? undefined : materialTopic(settings, zh);
  let cards: CueCard[];
  if (linked) {
    cards = caseStages(settings, previous);
  } else if (alternate) {
    const skill = track === 'fde' && anchor?.inResume && anchor.name;
    const phrase = skill ? (zh ? '涉及' + skill + '的' : ' involving ' + skill) : '';
    cards = scenarios[track].slice(0, settings.length).map((scenario) => ({
      topic: scenario.topic,
      followUp: false,
      question: scenario.ask[zh ? 1 : 0].replace('{skill}', phrase),
      clarification: scenario.clarify[zh ? 1 : 0],
      otherClarification: scenario.clarify[zh ? 0 : 1],
      tip: scenario.tip[coaching === 'zh-CN' ? 1 : 0],
    }));
  } else {
    cards = bank[track].slice(0, settings.length).map((cue) => ({
      topic: cue[0],
      question: cue[language === 'en-US' ? 1 : 2].replace('{role}', () => role.trim()),
      tip: cue[coaching === 'en-US' ? 3 : 4],
      followUp: false,
    }));
    if (withIntro) {
      // Keep the chosen topic count. Agent design remains the first technical question.
      if (track === 'agents') cards = [introduction(settings), ...cards.slice(0, -1)];
      else cards[0] = introduction(settings);
    }
  }
  if (settings.target && !(zh && settings.target === 'english')) {
    const extra = targetTip(settings.target, coaching === 'zh-CN');
    for (const card of cards) card.tip += ' ' + extra;
  }
  if (linked) return cards;
  const hasResume = !!settings.resume.trim();
  if (
    !withIntro &&
    !alternate &&
    (track === 'fde' || track === 'deep_dive') &&
    (hasResume || settings.jobDescription.trim())
  ) {
    const topic = anchor?.name;
    const source = hasResume ? ' on your résumé' : ' from your experience';
    const target = topic ? 'working with ' + topic + ' in this role' : 'the ' + role.trim() + ' role';
    cards[0].question = zh
      ? `你${hasResume ? '简历中' : '过去'}的哪个项目最能体现你胜任${topic ? '这个岗位中与' + topic + '相关的工作' : role.trim() + ' 这个岗位'}？`
      : `Which project${source} best prepares you for ${target}?`;
  }
  if (anchor && (track === 'agents' || track === 'fde')) {
    const { name, inRole, inResume, search, structured } = anchor;
    const frame = inResume
      ? zh
        ? '你的简历提到了' + name + '。'
        : 'Your résumé mentions ' + name + '. '
      : zh
        ? '岗位描述提到了' + name + '。'
        : 'The job description mentions ' + name + '. ';
    if (track === 'agents') {
      if (alternate) {
        const task = search
          ? zh
            ? '检索助手'
            : 'a search assistant'
          : structured
            ? zh
              ? '数据助手'
              : 'a data assistant'
            : zh
              ? '智能体'
              : 'an agent';
        cards[0].question =
          frame +
          (zh
            ? task + '更新后回答变短了。你会怎样检查它有没有漏掉关键步骤？'
            : 'After an update, ' + task + ' gives shorter answers. How would you check for missing steps?');
      } else if (!withIntro) {
        const situation = search
          ? zh
            ? '助手查到了修改地址的政策。'
            : 'An assistant found the policy for a change of address. '
          : structured
            ? zh
              ? '助手能访问客户地址表。'
              : 'An assistant can access a table of customer addresses. '
            : zh
              ? '假设助手可以修改账户信息。'
              : 'An assistant can update account details. ';
        cards[0].question =
          frame +
          situation +
          (zh
            ? '真正修改之前，哪个决定不能交给模型？'
            : 'Before saving a change, which decision would you keep outside the model?');
      }
    } else if (alternate && !inResume) {
      cards[0].question =
        frame +
        (zh
          ? '怎样向客户解释一个相关项目可能带来的价值？'
          : 'How would you explain the potential value of a related project to a customer?');
    }
    // Use the role to select a concrete case, without attributing an
    // invented system or outcome to the candidate. Keep the rubric intact.
    if (inRole && (search || structured)) {
      const scenario = materialScenario(track, alternate, search);
      const card = cards.find((c) => c.topic === scenario.topic);
      if (card) card.question = scenario.ask[zh ? 1 : 0];
    }
  }
  return cards;
}
