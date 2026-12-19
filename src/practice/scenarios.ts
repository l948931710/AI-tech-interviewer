// A second round for people who already know the core questions. Both
// languages keep the same scenario and assessment criteria.
type Pair = [string, string];
type Scenario = { topic: string; ask: Pair; clarify: Pair; tip: Pair };

export function materialScenario(
  track: 'fde' | 'agents',
  alternate: boolean,
  search: boolean,
): Pick<Scenario, 'topic' | 'ask'> {
  if (track === 'fde' && alternate)
    return {
      topic: 'Adoption',
      ask: search
        ? [
            'Agents find the right document but go back to their spreadsheet. What would you investigate first?',
            '客服找对了文档，却又回到电子表格。你会先调查什么？',
          ]
        : [
            'Your dashboard matches the source data, but agents still use a spreadsheet. What would you look at first?',
            '看板数据和源数据一致，客服却仍用电子表格。你会先检查什么？',
          ],
    };
  if (track === 'fde')
    return {
      topic: 'Tool choice',
      ask: search
        ? [
            'A customer wants one search index for refund policies and live order totals. Where would you draw the line?',
            '客户想用同一个搜索索引查询退款政策和实时订单金额。你会如何划分边界？',
          ]
        : [
            'Support wants one SQL tool for policy questions and live order totals. How would you decide what it can answer?',
            '客服想用同一个 SQL 工具查询政策和实时订单金额。你会怎样判断它能回答哪些问题？',
          ],
    };
  if (alternate)
    return {
      topic: 'Contradictory sources',
      ask: search
        ? [
            'Two top search results disagree on the refund window. What should the agent do before answering?',
            '搜索前两条结果给出的退款期限不同。智能体在回答前应该怎么做？',
          ]
        : [
            'A policy table and a support article disagree on the refund window. What should the agent tell the customer?',
            '政策表和帮助文章给出的退款期限不同。智能体应该怎样回复客户？',
          ],
    };
  return {
    topic: 'Retrieval',
    ask: search
      ? [
          'Two nearly identical product codes rank first and second. How would you avoid returning the wrong variant?',
          '搜索结果前两名的产品编号几乎相同。你如何避免返回错误的变体？',
        ]
      : [
          'A mistyped product code matches no row in the catalog. How would you find a match without guessing?',
          '输错的编号在商品表里找不到对应行。你会如何查找匹配项，避免猜错？',
        ],
  };
}

export const scenarios: Record<'fde' | 'agents', Scenario[]> = {
  fde: [
    {
      topic: 'Customer kickoff',
      ask: [
        'Think of a project{skill}. How would you explain its value to a customer who has five minutes?',
        '选一个{skill}项目。客户只给你五分钟，你会怎样解释它的价值？',
      ],
      clarify: [
        'Pick one problem the customer would recognize. What would change for them?',
        '选一个客户熟悉的问题。你的方案会怎样改变他们的工作？',
      ],
      tip: [
        'Start with a user problem and describe one change you can support with evidence. Separate hopes from results.',
        '先说用户问题，再讲有依据的一项变化。把预期和实际结果分开。',
      ],
    },
    {
      topic: 'Scope negotiation',
      ask: [
        'Sales promised a demo on Friday, but the customer data is still missing. What would you commit to?',
        '销售承诺周五演示，客户数据还没到。你会承诺交付什么？',
      ],
      clarify: [
        'What can the customer usefully learn from the demo before you have real data?',
        '没有真实数据时，客户能从演示中验证什么？',
      ],
      tip: [
        'Choose a deliverable. Say what it proves, what it leaves open and who will check the missing assumption.',
        '确定能交付的内容，说明它能验证什么、还有什么未知，以及由谁确认。',
      ],
    },
    {
      topic: 'Adoption',
      ask: [
        'Your pilot gets good answers, but agents keep returning to their spreadsheet. What would you do first?',
        '试点系统答得不错，客服却继续用电子表格。你会先做什么？',
      ],
      clarify: [
        'How would you find out what makes the spreadsheet more useful during a real call?',
        '你会怎样弄清楚真实通话中电子表格有哪些优势？',
      ],
      tip: [
        'Choose one workflow to observe. Use a comparison that could disprove your first explanation.',
        '选一个流程现场观察，设计一个能推翻初步判断的对照。',
      ],
    },
    {
      topic: 'Unclear requirements',
      ask: [
        'Two customer teams disagree about what counts as a resolved case. How would you get them aligned?',
        '客户的两个团队对什么算解决工单有分歧。你会怎么协调？',
      ],
      clarify: [
        'Think of a ticket that reopens the next day. How would you agree on how to count it?',
        '比如有张工单第二天又打开了。你会怎么和双方确定统计口径？',
      ],
      tip: [
        'Use a borderline case. Agree on the decision owner, a testable definition and when to revisit it.',
        '用一个边界例子明确决策人、可检验的定义和复查时间。',
      ],
    },
    {
      topic: 'Customer incident',
      ask: [
        'A customer says the assistant quoted an outdated price. What would you say on that first call?',
        '客户反映助手报了过期价格。第一次通话时你会怎么回应？',
      ],
      clarify: [
        'You still don’t know the cause. What can you tell the customer right now?',
        '现在原因还不清楚。你能先告诉客户什么？',
      ],
      tip: [
        'Acknowledge the impact. Explain the immediate safeguard and give a concrete next update without guessing the cause.',
        '回应客户受到的影响，说明临时保护措施和下次同步安排。不要猜测原因。',
      ],
    },
    {
      topic: 'Handoff',
      ask: [
        'You’re moving to another account next week. How would you know this customer can run the system without you?',
        '下周你要转到另一个项目。怎样判断客户可以独立运维这个系统？',
      ],
      clarify: [
        'What task would you want the customer to complete on their own before you leave?',
        '离开前，你希望客户能独立完成哪项任务？',
      ],
      tip: [
        'Pick a realistic failure drill. Identify who responds, what they can change and when they need help.',
        '选一次接近真实情况的故障演练，说明谁处理、权限范围和升级条件。',
      ],
    },
  ],
  agents: [
    {
      topic: 'Release regression',
      ask: [
        'After a release, your agent starts giving shorter answers. How would you tell if that’s a problem?',
        '智能体上线新版本后回答变短了。你会怎样判断这是不是问题？',
      ],
      clarify: [
        'How would you tell a concise answer from one that drops a necessary step?',
        '你会怎样区分简洁的回答和漏掉必要步骤的回答？',
      ],
      tip: [
        'Define completeness for one task. Compare the same requests across versions and inspect a disagreement.',
        '为一类任务定义完整性，让两个版本回答相同请求，再检查一条存在分歧的结果。',
      ],
    },
    {
      topic: 'Contradictory sources',
      ask: [
        'Two retrieved policies give different refund windows. What should the agent tell the customer?',
        '检索到的两份政策写着不同的退款期限。智能体应该怎样答复客户？',
      ],
      clarify: [
        'Suppose both documents look official. How would you decide which one applies?',
        '假设两份文档看起来都很正式。你会如何判断哪份适用？',
      ],
      tip: [
        'Identify the source of authority, the effective date and what to say if the conflict remains unresolved.',
        '说明依据来源、生效时间，以及仍无法消除冲突时如何答复。',
      ],
    },
    {
      topic: 'Partial completion',
      ask: [
        'The booking succeeds, but the confirmation email fails. What should the assistant do next?',
        '预订成功，但确认邮件发送失败。助手接下来应该怎么做？',
      ],
      clarify: [
        'The user asks you to try again. Which part of the task should be retried?',
        '用户要求重试。你会重试任务中的哪一步？',
      ],
      tip: [
        'Track each operation separately. Preserve the booking, explain the partial result and bound retries.',
        '分别记录每步结果，保留已有预订，解释部分成功并限制重试。',
      ],
    },
    {
      topic: 'Conversation memory',
      ask: [
        'A user corrects their shipping city halfway through a long chat. How would you keep that correction from getting lost?',
        '长对话中用户更正了收货城市。你如何确保更正不会丢失？',
      ],
      clarify: [
        'If the old city is in a summary, which value should the next action use?',
        '如果摘要里仍是旧城市，下一次操作应该使用哪个值？',
      ],
      tip: [
        'Explain where the current value lives, how a correction replaces it and what you confirm before an action.',
        '说明当前值存在哪、更正如何生效，以及执行前需要确认什么。',
      ],
    },
    {
      topic: 'Cost control',
      ask: [
        'Model spend doubled last week while traffic stayed flat. Where would you start?',
        '上周模型费用翻倍，流量却没变。你从哪里查起？',
      ],
      clarify: [
        'What would you compare between one expensive request and a typical one?',
        '你会怎样比较一次高成本请求和普通请求？',
      ],
      tip: [
        'Break down cost by model, calls per task and tokens per call. Name one check for unintended retries.',
        '按模型、每个任务的调用次数和每次的词元量拆解费用，说明如何排查意外重试。',
      ],
    },
    {
      topic: 'Human handoff',
      ask: [
        'A frustrated user asks for a person after the assistant repeats itself. What should the handoff include?',
        '助手反复说同样的话，用户要求转人工。交接时应该包含什么？',
      ],
      clarify: [
        'What does the next support agent need so the user doesn’t have to start over?',
        '接手的客服需要哪些信息，才能让用户不用从头说一遍？',
      ],
      tip: [
        'Summarize the user’s goal, confirmed facts, attempted steps and the decision still needed. Leave out unnecessary personal data.',
        '概括用户目标、已确认事实、已试步骤和待解决问题，省略无关个人信息。',
      ],
    },
  ],
};
