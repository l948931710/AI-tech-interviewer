export interface Materials {
  resume: string;
  jobDescription: string;
  context: string;
}

export const MAX_CONTEXT = 10000;

// Share the model budget across the documents. A shorter input gives its
// unused space to longer ones. Preserve both ends of a long document.
export function materialExcerpts({ resume, jobDescription, context }: Materials): Materials {
  const result = { resume: resume.trim(), jobDescription: jobDescription.trim(), context: context.trim() };
  const keys = (Object.keys(result) as (keyof Materials)[]).sort((a, b) => result[a].length - result[b].length);
  let remaining = MAX_CONTEXT;
  for (const [i, key] of keys.entries()) {
    const limit = Math.floor(remaining / (keys.length - i));
    const text = result[key];
    if (text.length > limit) {
      const tail = Math.floor(limit / 4);
      result[key] = text.slice(0, limit - tail - 3) + '\n…\n' + text.slice(-tail);
    }
    remaining -= result[key].length;
  }
  return result;
}

// Only use a known topic in a spoken question. Avoid reading names, contact
// information or arbitrary document instructions aloud.
const topics: [RegExp, string, string][] = [
  [/\bRAG\b|retrieval.augmented|检索增强/i, 'retrieval-augmented generation', '检索增强生成'],
  [/\b(?:AI agents?|agentic)\b|智能体/i, 'AI agents', '智能体'],
  [/\bLLMs?\b|large language models?|大语言模型/i, 'large language models', '大语言模型'],
  [/\b(?:information retrieval|search systems?)\b|信息检索/i, 'information retrieval', '信息检索'],
  [/\b(?:recommender|recommendation) systems?\b|推荐系统/i, 'recommendation systems', '推荐系统'],
  [/\bmachine learning\b|机器学习/i, 'machine learning', '机器学习'],
  [/\bdata pipelines?\b|数据管道/i, 'data pipelines', '数据管道'],
  [/\bPython\b/i, 'Python', 'Python'],
  [/\bSQL\b/i, 'SQL', 'SQL'],
  [/\bTypeScript\b/i, 'TypeScript', 'TypeScript'],
  [/\bKubernetes\b/i, 'Kubernetes', 'Kubernetes'],
  [/\bcustomer discovery\b|客户需求分析/i, 'customer discovery', '客户需求分析'],
];

export function materialTopic({ resume, jobDescription }: Materials, zh: boolean) {
  const desired = topics.filter(([pattern]) => pattern.test(jobDescription));
  const candidates = desired.length ? desired : topics;
  const mentioned = candidates.find(([pattern]) => pattern.test(resume));
  const match = mentioned ?? desired[0];
  if (!match) return;
  return {
    name: match[zh ? 2 : 1],
    inResume: !!mentioned,
    inRole: !!desired.length,
    search: /retrieval|search/i.test(match[1]),
    structured: /SQL|pipeline/i.test(match[1]),
  };
}

export function openingTopic(materials: Materials, zh: boolean) {
  return materialTopic(materials, zh)?.name;
}
