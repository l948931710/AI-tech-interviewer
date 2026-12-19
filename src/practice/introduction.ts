import { materialTopic } from './materials';
import type { CueCard, Settings } from './questions';

// Speak only curated phrases. A requirement in a JD is a prompt for a
// story, never a claim that the applicant has performed that work.
const duties = [
  {
    id: 'discovery',
    pattern:
      /customer discovery|(?:work|partner|collaborate|meet)\w* (?:directly |closely )?with (?:enterprise )?(?:customers|clients)|(?:understand|map|uncover|identify|translate)\w* (?:the )?(?:customer|client|user|business) (?:needs|problems|workflows|requirements)|客户需求|客户沟通|梳理业务流程/i,
    label: 'Customer discovery',
    en: 'turn customer needs into working software',
    zh: '把客户需求转化成实际可用的软件',
  },
  {
    id: 'voice',
    pattern:
      /voice (?:ai|agents?|assistants?)|conversational ai|speech recognition|语音智能体|语音识别|对话式人工智能/i,
    label: 'Voice AI',
    en: 'build voice assistants that handle real conversations',
    zh: '开发能应对真实对话的语音助手',
  },
  {
    id: 'evaluation',
    pattern:
      /(?:evaluat\w*|test\w*|benchmark\w*) (?:the )?(?:quality of )?(?:llms?|ai systems?|ai agents?|agents?|models?|rag)\b|(?:llm|agent|model|rag) eval(?:s|uation)?\b|(?:大模型|模型|智能体|检索)评测|评估(?:模型|智能体)/i,
    label: 'AI evaluation',
    en: 'evaluate how well AI systems work for users',
    zh: '评估 AI 系统能否帮用户完成任务',
  },
  {
    id: 'integration',
    pattern:
      /integrat\w* (?:[\w-]+ ){0,4}(?:apis?\b|existing systems|enterprise systems|customer systems|third.party tools)|(?:api|enterprise|systems?) integrations?\b|系统集成|对接.{0,6}接口/i,
    label: 'Systems integration',
    en: 'connect AI tools to existing business systems',
    zh: '把 AI 工具接入现有业务系统',
  },
  {
    id: 'delivery',
    // "Forward Deployed AI Engineer" is a job title, not a deployment task.
    pattern:
      /\b(?:deploy(?:s|ing)?|ship(?:s|ping)?|launch(?:es|ing)?|scal(?:e|es|ing)|productioniz(?:e|es|ing)) (?:[\w-]+ ){0,4}(?:models?|agents?|ai|llms?|solutions?)\b|(?:prototype|pilot) to production|(?:生产环境|落地部署|模型部署|上线交付)/i,
    label: 'Production delivery',
    en: 'take an AI prototype into production',
    zh: '把 AI 原型交付到生产环境',
  },
] as const;

export type Opening = 'role' | 'skill' | 'direct' | (typeof duties)[number]['id'];

export function isOpening(value: unknown): value is Opening {
  return value === 'role' || value === 'skill' || value === 'direct' || duties.some((d) => d.id === value);
}

export function introductionOptions(settings: Settings) {
  const choices: { id: Opening; label: string; en: string; zh: string }[] = [];
  const jd = settings.jobDescription.trim().replace(/\s+/g, ' ');
  const skill = materialTopic(settings, false);
  if (jd) {
    const hits = duties.map((d) => ({ d, at: jd.search(d.pattern) })).filter((hit) => hit.at >= 0);
    for (const { d } of hits.sort((a, b) => a.at - b.at)) choices.push(d);
  }
  if (skill && (skill.inRole || !jd)) {
    const chinese = materialTopic(settings, true)!.name;
    choices.push({
      id: 'skill',
      label: skill.name,
      en:
        skill.name === 'AI agents'
          ? 'build reliable AI agents'
          : skill.name === 'retrieval-augmented generation'
            ? 'use retrieval-augmented generation to improve search'
            : 'work with ' + skill.name,
      zh: '承担与' + chinese + '相关的工作',
    });
  }
  choices.push({ id: 'role', label: 'Motivation for this role', en: '', zh: '' });
  return choices;
}

export function introOutline(focus: ReturnType<typeof introductionOptions>[number], english: boolean) {
  const general = focus.id === 'role';
  if (english) {
    const ending = general
      ? 'What draws me to this role is [responsibility], because [connection].'
      : 'I’d like to build on that experience to ' + focus.en + '.';
    return (
      '“I’m a [role] focused on [problem]. On [project], I [specific action]. We [what you tested or observed]. ' +
      ending +
      '”'
    );
  }
  const ending = general
    ? '我对［岗位职责］很感兴趣，因为［与经历的联系］。'
    : '我希望把这段经验用在新岗位上，' + focus.zh + '。';
  return (
    '“我主要做［方向］，关注［问题］。在［项目］里，我负责［个人行动］。我们［实际验证或观察到的结果］。' + ending + '”'
  );
}

export function introduction(settings: Settings): CueCard {
  const choices = introductionOptions(settings);
  const focus = choices.find((c) => c.id === settings.opening) ?? choices[0];
  const role = settings.role.trim() || 'engineering';
  const english = settings.language === 'en-US';
  const roleOnly = focus.id === 'role';
  const topic = materialTopic(settings, false);
  const jdOnly = focus.id === 'skill' && topic?.inRole && !topic.inResume;
  const shared = !roleOnly && focus.id !== 'skill' && topic?.inRole && topic.inResume;
  const question = roleOnly
    ? [
        'Tell me a little about yourself. What drew you to this ' + role + ' role?',
        '先简单介绍一下自己吧。你为什么对 ' + role + ' 这个岗位感兴趣？',
      ]
    : jdOnly
      ? [
          'The job description mentions ' +
            topic.name +
            '. Could you tell me a little about yourself and the experience you’d bring to that part of the role?',
          '岗位描述提到了' + materialTopic(settings, true)!.name + '。能先介绍一下自己，讲讲哪段相关经历能帮你上手吗？',
        ]
      : [
          'Tell me a little about yourself. What experience has prepared you to ' + focus.en + '?',
          '请先简单介绍一下自己。你过去的哪段经历能帮你' + focus.zh + '？',
        ];
  const link = roleOnly ? 'what interests you about this role' : 'how that experience would help you ' + focus.en;
  const linkZh = roleOnly ? '为什么对这个岗位感兴趣' : '这段经历能如何帮你' + focus.zh;
  const clarify = [
    'Give me the short version of what you do, one example of your own work, and ' +
      link +
      '. A related example is fine.',
    '简单说说你做什么，举一个你亲自做过的例子，再说明' + linkZh + '。相近的经历也可以。',
  ];
  return {
    topic: 'Introduction',
    question: question[english ? 0 : 1],
    tip:
      settings.coaching === 'en-US'
        ? 'Aim for 60–90 seconds. Start with what you do. Pick one problem, your contribution and an outcome you can support. Close with ' +
          link +
          '.' +
          (shared ? ' Both documents mention ' + topic.name + '. Use it only if it fits your story.' : '')
        : '建议用 60–90 秒。先说你的专业方向，再选一个问题，讲清你亲自做的事和有依据的结果。最后说明' +
          linkZh +
          '。' +
          (shared ? '简历和岗位描述都提到了' + materialTopic(settings, true)!.name + '，可以考虑一个相关的例子。' : ''),
    clarification: clarify[english ? 0 : 1],
    otherClarification: clarify[english ? 1 : 0],
    followUp: false,
  };
}
