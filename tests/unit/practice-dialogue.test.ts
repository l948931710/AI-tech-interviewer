import { describe, expect, it, vi, afterEach } from 'vitest';
import { defaults, plan, tracks, type Track } from '../../src/practice/questions';
import {
  requestKind,
  isPass,
  correctedAnswer,
  clarifyQuestion,
  conversationRequest,
  answerCandidate,
  transition,
  exchange,
} from '../../src/practice/dialogue';
import { closingControl, countdownStatus, endDelay, withoutEndPhrase, doneAsking } from '../../src/practice/voice';
import { soundsLikePrompt, transcriptFilter } from '../../src/practice/usePracticeMic';
import { wavBlob } from '../../src/practice/useInterviewerAudio';
import {
  begin,
  advance,
  deferLocalFeedback,
  settleLocalFeedback,
  contextAnswer,
  coachInput,
  record,
  retry,
  finish,
  restore,
  summary,
  elapsed,
  pauseClock,
  exportNotes,
  HISTORY_CHARS,
  type Reply,
} from '../../src/practice/session';
import { clearProgress, saveProgress, loadProgress, roundTargets, rankTargets } from '../../src/practice/progress';

const settings = { ...defaults, provider: 'gemini-4-live' as const };
const reply: Reply = {
  feedback: {
    quote: 'I built it.',
    focus: 'evidence',
    observation: 'You describe your work.',
    change: 'Explain the test you ran.',
    rewrite: 'I built it.',
  },
  probe: 'What did the pilot tell you about missed requests?',
};

describe('candidate conversation', () => {
  const direct = {
    clarify: [
      'Do you mean changing a mailing address or granting admin access? Those have different risks.',
      'Could you put that in simpler terms?',
      'Can I assume the user is authenticated?',
      'What do you mean by deterministic?',
      '请问你是指授权还是身份验证？',
      '你是指改地址吗？',
      '我没听懂这道题。',
    ],
    repeat: [
      'Could you repeat just the last sentence?',
      'What was the question again?',
      'My internet cut out. Could you repeat that?',
      '能麻烦你再说一次吗？',
      '我没有听清你最后一句话。',
      '网络断了，刚才没听清。',
      'Sorry, I lost the last part. Could you repeat the question?',
      'I missed the question could you repeat it',
      'Could you say that again, please?',
      'I didn’t catch that.',
      '我没听清，可以再说一遍吗？',
      '请重复一下问题。',
    ],
    slower: [
      'Sorry, I still missed that. Could you repeat the original question more slowly?',
      'Please slow down.',
      '能说慢一点吗？',
    ],
    think: [
      'Would you mind giving me a minute?',
      'I need a moment. Please don’t interrupt.',
      'Let me finish my thought.',
      '这个问题我需要再想一下',
      'Um, could I take a moment to think about that?',
      'Can I have 30 seconds?',
      'Let me think.',
      'Um…',
      '给我几秒钟想想。',
      '稍等一下。',
      '嗯...',
    ],
    private: [
      'I am under an NDA, so I can’t give you the customer’s name or exact figures. Can I describe the approach instead?',
      'Can I use a generic example?',
      'I’m under a non-disclosure agreement.',
      '这个涉及保密，我可以匿名回答吗？',
    ],
    ask: [
      'Before we continue, can I ask you a question about how your team evaluates agents?',
      'What would success look like in this role?',
      'Can I ask you a question?',
      '你们团队怎么评估模型？',
      '我想反问一个问题。',
    ],
    restart: ['May I start over?', 'Can I rephrase my answer?', '我想重新回答这题。'],
    stop: [
      'Please stop recording.',
      'Can we end this interview?',
      '我想结束面试。',
      '停止录音',
      'Mute my mic.',
      'Can you turn off the microphone?',
      '请帮我关闭麦克风。',
    ],
    hint: ['Could you give me a hint?', 'I’m stuck.', 'How should I approach this question?', '可以给我一点提示吗？'],
    audio: ['Can you hear me?', 'Is my microphone working?', '你听得到我吗？'],
    ready: ['Ready.', 'I’m ready now.', '继续。'],
    greeting: ['Hi there!', 'Good afternoon.', '您好！'],
    language: [
      'Can I answer in Chinese?',
      'Could you explain the question in Mandarin?',
      '可以用中文解释一下这道题吗？',
    ],
    example: ['Could I use a different example?', 'May I share another project instead?', '可以换一个例子吗？'],
  };
  for (const [kind, examples] of Object.entries(direct)) {
    it.each(examples)('handles ' + kind + ' without an attempt • %s', (text) => {
      expect(requestKind(text)).toBe(kind);
      expect(isPass(text)).toBe(false);
    });
  }
  it.each([
    'I don’t know the cause yet, but I would replay the exact context that the model received.',
    'I wasn’t sure. I asked, “What do you mean by wrong?” and watched the agent work.',
    'Do you mean changing a mailing address? If so, I would check permissions first.',
    'Do you mean end-to-end latency? The server needs to verify access before streaming.',
    'I cannot share our customer name, but the new index cut median lookup time in a pilot.',
    'I can’t share the client’s name, but I led our rollout to a small group.',
    'We anonymized logs before running the test.',
    'I used an NDA to protect our customer’s project details.',
    'The coordinator asked: can you repeat the question?',
    'I measured time to the first word.',
    'My first action was to pause the rollout.',
    'I would stop processing a request if authorization failed.',
    '我不知道具体原因，但我会逐步排查。',
    '请问你是指改地址吗？我会先检查权限。',
    '我们做了匿名化并验证了数据。',
  ])('keeps a substantive answer • %s', (text) => {
    expect(conversationRequest(text)).toBeUndefined();
    expect(isPass(text)).toBe(false);
  });
  it.each([
    'Next question.',
    'I’m not sure...',
    'Sorry, I don’t know.',
    'I do not know.',
    'Can we skip this question?',
    'Pass.',
    '不知道。',
    '请跳过这题。',
  ])('recognizes a pass • %s', (text) => {
    expect(isPass(text)).toBe(true);
    expect(requestKind(text)).toBeUndefined();
  });
  it('retains the paragraph before a thinking pause or a request to repeat', () => {
    expect(conversationRequest('We ran a pilot. Let me think.')).toEqual({
      kind: 'think',
      text: 'Let me think.',
      draft: 'We ran a pilot.',
    });
    expect(conversationRequest('我做了个原型。请重复一下问题。')?.draft).toBe('我做了个原型。');
    expect(conversationRequest('We ran a pilot. Can I start over?')?.draft).toBe('');
    expect(conversationRequest('We ran a pilot please stop recording')?.draft).toBe('We ran a pilot');
    expect(conversationRequest('We ran a pilot stop recording now')?.draft).toBe('We ran a pilot');
    expect(conversationRequest('We ran a pilot stop listening')?.draft).toBe('We ran a pilot');
    expect(conversationRequest('I wrote a function to stop recording')).toBeUndefined();
    expect(conversationRequest('We would mute the mic')).toBeUndefined();
    expect(conversationRequest('我设计了一个原型关闭麦克风')?.draft).toBe('我设计了一个原型');
    expect(conversationRequest('我们需要停止录音')).toBeUndefined();
    expect(conversationRequest('我做了个原型请关闭麦克风')?.draft).toBe('我做了个原型');
    expect(conversationRequest('The customer said please stop recording')).toBeUndefined();
  });
  it('retracts only the corrected statement and retains the verbatim transcript for review', () => {
    const before =
      'We tried the flow offline. I let the model approve the change. Sorry, let me correct that. The model only parsed the request.';
    const after = 'We tried the flow offline. The model only parsed the request.';
    expect(correctedAnswer(before)).toBe(after);
    expect(correctedAnswer('我做了测试。上线了。我说错了，只做了离线测试。').replace(/ /g, '')).toBe(
      '我做了测试。只做了离线测试。',
    );
    expect(correctedAnswer('I implemented error correction for product codes.')).toBe(
      'I implemented error correction for product codes.',
    );
    expect(correctedAnswer('First we talked to the customer. Sorry, let me correct that.')).toBe(
      'First we talked to the customer. Sorry, let me correct that.',
    );
    const s = { ...begin(settings), draft: before };
    expect(coachInput(s).answer).toBe(after);
    const saved = record(s, 3, reply);
    expect(exportNotes(saved)).toContain(before);
    expect(coachInput(retry(saved, 0)).previousAttempt).toBe(after);
  });
  it('keeps the work and only replaces an unambiguous measurement', () => {
    expect(correctedAnswer('We had 100 failures, sorry, I mean 10 failures.')).toBe('We had 10 failures.');
    expect(correctedAnswer('I ran it on 200 cases. Sorry, 202.')).toBe('I ran it on 202 cases.');
    expect(correctedAnswer('We logged 35%. No, I mean 12 percent.')).toBe('We logged 12 percent.');
    expect(correctedAnswer('It took 4 seconds. Actually it was 2 seconds.')).toBe('It took 2 seconds.');
    expect(correctedAnswer('我们做了200次测试，不好意思，其实是202次。')).toBe('我们做了202次测试。');
    for (const original of [
      'We had 100 cases. Actually, 120 users.',
      'I worked on two tasks. Sorry, 3.',
      'We reviewed three tickets. I misspoke. 20 cases from last year.',
      'We processed 300 requests, I mean that was the plan.',
    ])
      expect(correctedAnswer(original)).toBe(original);
    expect(
      correctedAnswer('I built the search tool and tested it on 200 cases. Sorry, let me correct that. 202 cases.'),
    ).toBe('I built the search tool and tested it on 202 cases.');
    expect(correctedAnswer('I ran 3 checks in 300 seconds. I misspoke. 310 milliseconds.')).toBe(
      'I ran 3 checks in 310 milliseconds.',
    );
    expect(correctedAnswer('我在离线环境测了200条数据。抱歉，我说错了，202条。')).toBe('我在离线环境测了202条数据。');
    const unclear = 'We compared 100 queries and 150 cases. I misspoke. 120.';
    expect(correctedAnswer(unclear)).toBe(unclear);
  });
  it('uses a real clarification for every planned question in both languages', () => {
    for (const track of Object.keys(tracks) as Track[]) {
      if (track === 'custom') continue;
      for (const language of ['zh-CN', 'en-US'] as const) {
        const config = { ...settings, track, language, length: 6 as const };
        for (const card of plan(config)) {
          const alternative = clarifyQuestion(card, config);
          expect(alternative, track + ' ' + card.topic).not.toEqual(card.question);
          expect(alternative.length).toBeLessThanOrEqual(500);
        }
      }
    }
  });
  it('explains the current stage once in the requested language without changing the interview or its assumptions', () => {
    for (const track of ['fde', 'agents'] as const)
      for (const extra of [{}, { alternate: true }, { caseStudy: true }]) {
        const config = { ...settings, track, ...extra, language: 'en-US' as const, length: 6 as const };
        const cards = plan(config, 'I would confirm the part and call a specialist.');
        const translated = plan({ ...config, language: 'zh-CN' }, 'I would confirm the part and call a specialist.');
        cards.forEach((item, n) => {
          const reply = exchange('language', '可以用中文解释一下这道题吗？', item, config);
          expect(reply.responseLanguage).toBe('zh-CN');
          expect(reply.response).toBe(clarifyQuestion(translated[n], { ...config, language: 'zh-CN' }));
          expect(reply.response).toMatch(/[一-龥]/);
        });
        const session = begin(config);
        const original = session.items[0];
        const ask = exchange('language', 'Can I answer in Chinese?', original, config);
        expect(ask.response).toContain('type in Chinese');
        expect(ask.response).toContain('mic is still set to English');
        const help = exchange('language', 'Can you explain this in Chinese?', original, config);
        const resumed = restore(
          JSON.stringify({ ...session, exchange: help, clarified: true, agreedScope: 'Assume the user signed in.' }),
        )!;
        expect(resumed.settings.language).toBe('en-US');
        expect(resumed.exchange).toEqual(help);
        expect(coachInput(resumed).clarification).toBe('Assume the user signed in.');
      }
  });
  it('keeps custom questions verbatim and stays within role-play boundaries', () => {
    const custom = { ...settings, track: 'custom' as const, custom: 'Explain your approach.' };
    expect(transition(custom, plan(custom)[0], 0)).toBe('');
    expect(answerCandidate('What salary does your team offer?', settings)).toContain('recruiter');
    expect(answerCandidate('What is success in month one?', settings)).toContain('pilot');
    expect(answerCandidate('How do you evaluate agents?', settings)).toContain('task');
  });
  it('persists what was actually clarified, including a specific scope, for just this turn', () => {
    const start = begin({ ...settings, track: 'agents', style: 'mock', opening: 'direct' });
    const ask = (text: string) => exchange('clarify', text, start.items[0], start.settings).response;
    const readOnly = ask('Can I assume the agent is read-only?');
    const signedIn = ask('Can I assume the user is authenticated?');
    expect(readOnly).toContain('request a write');
    expect(signedIn).toContain('signed in');
    const state = { ...start, clarified: true, agreedScope: readOnly, draft: 'I built it.' };
    const restored = restore(JSON.stringify(state))!;
    expect(coachInput(restored).clarification).toBe(readOnly);
    const next = record(restored, 9, reply);
    expect(next.items[0].attempts[0].clarification).toBe(readOnly);
    expect(coachInput(next).clarification).toBeUndefined();
    expect(coachInput(next).history[0].question).toContain(readOnly);
    expect(coachInput(retry(finish(next), 0)).clarification).toBe(readOnly);
    expect(coachInput(advance(next)).history).toEqual([]);
    expect(restore(JSON.stringify({ ...state, agreedScope: 'x'.repeat(501) }))).toBeNull();
    const latency = plan({ ...start.settings, length: 6 })[3];
    expect(clarifyQuestion(latency, start.settings, 'Do you mean first token or completion?')).toContain(
      'completed task',
    );
  });
  it('continues a pilot role-play and keeps employer terms outside the simulation', () => {
    const first = answerCandidate('What would success look like in this role?', settings);
    const example = answerCandidate('Can you give an example of that pilot?', settings, first);
    const ownership = answerCandidate('Who would own the handoff?', settings, example);
    expect(first).toContain('pilot');
    expect(example).toContain('parts lookup');
    expect(ownership).toContain('engineer');
    expect(answerCandidate('What salary would I get after that pilot?', settings, first)).toContain('recruiter');
  });
});

describe('turn-taking', () => {
  it.each([
    ['I tested it offline. Please do not submit my answer.', 'I tested it offline.'],
    ["I tried the pilot don't send this yet", 'I tried the pilot'],
    ['Please don’t submit my answer.', ''],
    ['I ran the checks. Please cancel the countdown.', 'I ran the checks.'],
    ['我只做了离线测试，请不要提前提交回答。', '我只做了离线测试'],
    ['还不确定，先别发送我的回答。', '还不确定'],
    ['Please don’t ask my question.', ''],
    ['I ran the checks. Do not submit my answer, I am still thinking.', 'I ran the checks.'],
    ['Not yet, could you please not send my answer to the server?', 'Not yet'],
    ['I ran the test. Please do not send my response yet.', 'I ran the test.'],
    ['Please do not auto submit my answer.', ''],
    ['I added a check. Please don’t hit submit.', 'I added a check.'],
    ['I worked on retrieval please don’t take that as my answer', 'I worked on retrieval'],
    ['The review is underway. Please pause the countdown.', 'The review is underway.'],
    ['I do not send emails automatically. Please do not submit my answer.', 'I do not send emails automatically.'],
    ['I was wrong. Cancel my answer.', 'I was wrong.'],
    ['我做了实验，别急着发出去。', '我做了实验'],
    ['请不要把我刚才的回答发给模型。', ''],
    ['我们先测了一次，请暂停倒计时。', '我们先测了一次'],
    ["Wait. This isn't my final answer.", ''],
    ['请先不要把我的答案提交给模型。', ''],
    ['我想继续，说得还不够清楚，先不要发送给面试官。', '我想继续，说得还不够清楚'],
  ])('halts a negative request without arming either timer • %s', (value, retained) => {
    for (const closing of [true, false]) {
      expect(endDelay(value, 'command', closing)).toBe(0);
      expect(endDelay(value, 'pause', closing)).toBe(0);
      expect(withoutEndPhrase(value, closing)).toBe(value);
    }
    expect(conversationRequest(value)).toMatchObject({ kind: 'stop', draft: retained });
  });
  it('distinguishes instructions, unfinished speech and real answers with negative claims', () => {
    for (const s of [
      'Please submit my answer.',
      'They told me to submit my answer.',
      'Our deployment doesn’t submit my answer.',
      'The customer said that’s my answer.',
    ]) {
      expect(endDelay(s, 'command'), s).toBe(0);
      expect(endDelay(s, 'pause'), s).toBe(0);
    }
    for (const s of [
      "I didn't test this online that's my answer",
      'I never measured adoption. That’s my answer.',
      '我没有做线上验证回答完毕',
      'We tell the assistant: do not send emails automatically. That’s my answer.',
    ]) {
      expect(endDelay(s, 'command'), s).toBe(500);
    }
    expect(conversationRequest('I am not finished yet. Please wait.')?.kind).toBe('think');
    expect(conversationRequest('I have only checked a small sample could you repeat the question')).toMatchObject({
      kind: 'repeat',
      draft: 'I have only checked a small sample',
    });
    expect(conversationRequest('The customer asked could you repeat the question')).toBeUndefined();
    expect(conversationRequest('我只做了离线测试请重复一下问题')).toMatchObject({
      kind: 'repeat',
      draft: '我只做了离线测试',
    });
  });
  it('resumes a partial answer after natural requests for a little more time', () => {
    for (const [text, draft] of [
      ['I only tried offline. I’m not finished speaking.', 'I only tried offline.'],
      ['The search was slow. No, wait, let me finish.', 'The search was slow.'],
      ['I added logs. Please wait, I have more to add.', 'I added logs.'],
      ['我当时只做了离线实验，等等，我还要补充。', '我当时只做了离线实验'],
    ]) {
      expect(conversationRequest(text)).toMatchObject({ kind: 'think', draft });
      expect(endDelay(text, 'pause')).toBe(1300);
    }
    for (const text of ['My team designed the backend, for example...', '我们验证了几种假设，比如说…'])
      expect(endDelay(text, 'pause')).toBe(0);
  });
  it.each([
    'My client said: Do not submit my answer.',
    'I checked the scope. Please do not immediately submit my answer.',
    'Please do not under any circumstances submit my answer.',
    'Please don’t click submit my answer.',
    '我做了测试，先不要马上提交回答。',
    '先不要替我提交回答。',
    'I tried it. Don’t email it or submit my answer.',
    'Please wait before you submit my answer.',
    'I would never submit my answer.',
    'The customer said “That’s my answer.”',
    'The screen says "Submit my answer".',
    'Please do not send this until I check the last number.',
  ])('requires manual review of ambiguous speech without trapping the manual submit button • %s', (s) => {
    expect(endDelay(s, 'pause')).toBe(0);
    expect(endDelay(s, 'command')).toBe(0);
    expect(conversationRequest(s)).toBeUndefined();
  });
  it.each([
    "I never submit an order automatically. That's my answer.",
    'The process should never send an order. That’s my answer.',
    'I would not share private data. That’s my answer.',
    '我不会自动提交订单。回答完毕。',
  ])('allows explicit submission of a negative claim about a work process • %s', (s) => {
    expect(endDelay(s, 'pause')).toBe(500);
    expect(endDelay(s, 'command')).toBe(500);
    expect(conversationRequest(withoutEndPhrase(s))).toBeUndefined();
  });
  it('ignores empty silence, partial thoughts, and manual pauses', () => {
    for (const s of [
      '',
      '   ',
      'Um',
      'And then',
      'I designed it because...',
      'My decision was to',
      'So the user said that',
      '然后',
    ]) {
      expect(endDelay(s, 'manual')).toBe(0);
      if (requestKind(s) !== 'think') expect(endDelay(s, 'pause')).toBe(0);
    }
    expect(endDelay('I owned the pilot.', 'command')).toBe(0);
    expect(endDelay('I owned the pilot.', 'pause')).toBe(6000);
    expect(endDelay('I owned the pilot. Can I take a moment?', 'command')).toBe(1300);
    expect(endDelay('I owned the pilot. That’s my answer.', 'command')).toBe(500);
    expect(endDelay('That’s my answer.', 'command')).toBe(0);
    expect(withoutEndPhrase('I owned the pilot. That’s my answer.')).toBe('I owned the pilot.');
    expect(withoutEndPhrase('我负责验证回答完毕')).toBe('我负责验证');
    expect(withoutEndPhrase('我负责验证。回答完毕。')).toBe('我负责验证。');
    expect(withoutEndPhrase('That’s my answer to the client.')).toBe('That’s my answer to the client.');
  });
  it('handles closing questions and polite sign-offs in both languages', () => {
    for (const text of [
      'No more questions, thanks.',
      'That’s all for me.',
      '没有问题了，谢谢。',
      '我没有别的问题了，谢谢。',
      'No, I’m good. Thank you for your time.',
      'Thank you, that is all from me.',
      'No further questions. Thank you for your time!',
      'No, that’s it. Thanks for your time!',
      'I think that’s all for me, thanks.',
      'No further questions from me.',
      'I guess that’s it.',
      '没有了，谢谢你的时间。',
    ]) {
      expect(doneAsking(text)).toBe(true);
      expect(endDelay(text, 'command', true)).toBe(1300);
    }
    expect(doneAsking('No more questions about that, but how does the team work?')).toBe(false);
    expect(doneAsking('No more questions about salary, but what does the team do?')).toBe(false);
    expect(answerCandidate('No more questions about salary, but what does the team do?', settings)).toContain(
      'support',
    );
    expect(withoutEndPhrase('What should I learn? That’s my question.', true)).toBe('What should I learn?');
    expect(withoutEndPhrase('这份工作怎么入门？提问完毕。', true)).toBe('这份工作怎么入门？');
  });
  it('does not spend closing questions on time, permission, audio checks or replays', () => {
    for (const text of [
      'Could you take that a little slower?',
      'Can I take a moment?',
      'Can you hear me?',
      'Can I ask one more question?',
      '请重复一下问题。',
    ]) {
      expect(closingControl(text), text).toBeDefined();
      expect(endDelay(text, 'command', true), text).toBe(1300);
    }
    expect(closingControl('What is your team working on? Let me think.')).toMatchObject({
      kind: 'think',
      draft: 'What is your team working on?',
    });
    expect(closingControl('Can you explain how your team evaluates support agents?')).toBeUndefined();
    expect(closingControl('Do you expect me to speak with customers?')).toBeUndefined();
    expect(countdownStatus('Please repeat the question.', 2)).toContain('Replaying');
    expect(countdownStatus('Can I take a moment?', 2, true)).toContain('draft');
    expect(countdownStatus('没有问题了。', 1, true, true)).toContain('复盘');
    expect(countdownStatus('I ran the pilot.', 4)).toContain('Sending in 4s');
  });
  it('listens for an explicit skip without advancing on uncertainty or a quoted command', () => {
    for (const s of ['Skip.', 'Can we skip this question?', 'Please pass.', 'Let’s move on.', '请跳过这题。']) {
      expect(endDelay(s, 'command'), s).toBe(1300);
      expect(endDelay(s, 'command', true), s).toBe(0);
      expect(endDelay(s, 'manual'), s).toBe(0);
    }
    for (const s of ['I’m not sure.', 'I don’t know.', 'We can skip the cache.', '我不知道。'])
      expect(endDelay(s, 'command')).toBe(0);
  });
  it('filters cumulative prompt echoes without losing a revised interim result', () => {
    const line = 'Hi, thanks for joining me. Tell me about your project.';
    const filter = transcriptFilter(false);
    const item = (transcript: string, isFinal = true) => ({ 0: { transcript }, isFinal });
    const echo = item('Thanks for joining me.');
    expect(soundsLikePrompt('I talked to three users', line)).toBe(false);
    expect(filter([echo], line)).toBe('');
    expect(filter([echo, item('I built a', false)], line)).toBe('I built a');
    expect(filter([echo, item('I built a prototype.'), item('It was offline.')], '')).toBe(
      'I built a prototype. It was offline.',
    );
    expect(filter([item('I got feedback.')], '')).toBe('I got feedback.');
    expect(transcriptFilter(true)([item('我做了'), item('原型。')], '')).toBe('我做了原型。');
  });
  it('preserves PCM for pitch-preserving slower replay', async () => {
    const wav = wavBlob(['AAABAA==', 'AgADAA==']);
    const v = new DataView(await wav.arrayBuffer());
    expect(v.getUint32(24, true)).toBe(24000);
    expect(v.getUint32(40, true)).toBe(8);
    expect(v.getInt16(50, true)).toBe(3);
  });
  it('can separate a long question tail and an interruption even in one result', () => {
    const filter = transcriptFilter(false);
    const item = (transcript: string, isFinal = true) => ({ 0: { transcript }, isFinal });
    const line = 'Tell me about your project. How did you decide on a tool?';
    expect(filter([item('How did you decide on a tool I chose', false)], line)).toBe('I chose');
    expect(filter([item('How did you decide on a tool I chose an API.')], '')).toBe('I chose an API.');
    expect(filter([item('A tool I used was Python.')], line)).toBe('A tool I used was Python.');
    expect(transcriptFilter(true)([item('你会怎么判断这是不是问题我会先验证')], '你会怎么判断这是不是问题？')).toBe(
      '我会先验证',
    );
  });
  it('excludes waiting and pauses exactly once, including paused page recovery', () => {
    const s = begin(settings, 1000);
    const paused = pauseClock(s, true, 4200);
    expect(pauseClock(paused, true, 8000)).toBe(paused);
    expect(elapsed(restore(JSON.stringify(paused))!, 50000)).toBe(3);
    const continued = pauseClock(paused, false, 50400);
    expect(elapsed(continued, 52300)).toBe(5);
    expect(pauseClock(continued, false, 62000)).toBe(continued);
  });
});

describe('memory, personal focus and wrap-up', () => {
  afterEach(() => vi.unstubAllGlobals());
  it.each(['fde', 'agents'] as const)(
    'branches within one fictional customer case, keeping the original interview intact on %s',
    (track) => {
      const initial = begin({
        ...settings,
        track,
        style: 'mock',
        caseStudy: true,
        resume: 'SQL. A private firm.',
        jobDescription: 'SQL.',
      });
      const first = initial.items[0];
      expect(first.question).toContain('product table');
      expect(first.question).not.toContain('private firm');
      expect(first.question).toContain(track === 'fde' ? 'investigate' : 'outside the model');
      const probe = record({ ...initial, draft: 'I would observe the rep.' }, 9, reply);
      expect(probe.items[1].followUp).toBe(true);
      const s = record({ ...probe, draft: 'I would confirm the selected part before ordering it.' }, 4);
      expect(s.items[2].question).toContain('earlier confirmation');
      expect(clarifyQuestion(s.items[2], s.settings)).toContain('left-hand part');
      expect(coachInput(s).history.map((t) => t.answer)).toEqual([
        'I would observe the rep.',
        'I would confirm the selected part before ordering it.',
      ]);
      const pilot = record({ ...s, draft: 'I would escalate it to a specialist.' }, 5);
      expect(pilot.items[3].question).toContain('more calls');
      expect(transition(pilot.settings, pilot.items[3], 3)).toContain('One last');
      const reviewed = finish(record({ ...pilot, draft: 'I would compare time per ticket.' }, 7));
      expect(exportNotes(reviewed)).toContain('Parts desk case');
      const drill = retry(restore(JSON.stringify(reviewed))!, 2);
      const after = advance(record({ ...drill, draft: 'I would look it up.' }, 7));
      expect(after.items.map((i) => i.question)).toEqual(reviewed.items.map((i) => i.question));
      expect(coachInput(retry(after, 3)).history.at(-1)?.answer).toContain('specialist');
    },
  );
  it('keeps the base case coherent after corrections, skips and bilingual reloads', () => {
    const en = begin({ ...settings, caseStudy: true, style: 'mock' });
    const revised = record({ ...en, draft: 'I would confirm the code. Scratch that. I would observe a call.' }, 3);
    expect(revised.items[1].question).toContain('partial code');
    const skipped = record(revised, 5, undefined, true);
    expect(skipped.items[2].question).toContain('offline matches');
    const zh = begin({ ...settings, caseStudy: true, style: 'mock', language: 'zh-CN', coaching: 'en-US' });
    const second = record({ ...zh, draft: '我会要求确认' }, 4);
    const third = record({ ...second, draft: '我会转人工处理。' }, 4);
    expect(restore(JSON.stringify(third))!.items[2].question).toContain('专家');
    expect(third.items[2].tip).toContain('Compare');
    expect(restore(JSON.stringify({ ...zh, settings: { ...zh.settings, alternate: true } }))).toBeNull();
    expect(restore(JSON.stringify({ ...zh, settings: { ...zh.settings, track: 'custom' } }))).toBeNull();
  });
  it('pins the actual interview answer behind a probe across drills, reload and a change of project', () => {
    const original = begin(settings);
    const first = record({ ...original, draft: 'My first attempt.' }, 5, reply);
    const second = record({ ...retry(first, 0), draft: 'I chose Atlas.' }, 6, reply);
    const probe = advance(second);
    const reviewed = finish(record({ ...probe, draft: 'I compared the variants.' }, 7, { feedback: reply.feedback }));
    const drill = retry(reviewed, 0);
    const switched = advance(record({ ...drill, draft: 'I chose Beacon.' }, 8, reply));
    const again = advance(record({ ...retry(switched, 0), draft: 'I chose Nova.' }, 9, reply));
    const restored = restore(JSON.stringify(again))!;
    expect(coachInput(retry(restored, 0)).previousAttempt).toBe('I chose Nova.');
    const input = coachInput(retry(restored, 1));
    expect(input.history[0].answer).toBe('I chose Atlas.');
    expect(input.previousAttempt).toBe('I compared the variants.');
    expect(restored.items[0].originalAttempt).toBe(1);
    restored.items[0].originalAttempt = 99;
    expect(restore(JSON.stringify(restored))).toBeNull();
  });
  it.each(['deep_dive', 'mlsd'] as const)(
    'retains opening constraints and the latest exchange in a full %s round',
    (track) => {
      let s = begin({ ...settings, track, length: 6, style: 'mock' });
      for (let n = 0; n < 11; n++)
        s = record({ ...s, draft: n === 0 ? 'Atlas must work offline.' : 'Answer ' + n }, 3, {
          ...reply,
          probe: 'What would you check at stage ' + n + '?',
        });
      const input = coachInput(s);
      expect(input.history.map((h) => h.answer)).toEqual([
        'Atlas must work offline.',
        'Answer 8',
        'Answer 9',
        'Answer 10',
      ]);
    },
  );
  it('does not erase a substantive answer or an AI review after passing a retry', () => {
    const first = record({ ...begin({ ...settings, length: 6 }), draft: 'I built it.' }, 9, reply);
    const result = advance(record({ ...retry(finish(first), 0), draft: 'I don’t know.' }, 2));
    const stats = summary(result);
    expect(stats.answered).toHaveLength(1);
    expect(stats.coached).toHaveLength(1);
    expect(stats.totalSeconds).toBe(11);
    expect(roundTargets(result)).toEqual(['evidence']);
    expect(exportNotes(result)).toContain('1/6 topics reached');
    expect(coachInput(retry(result, 0)).previousAttempt).toBe('I built it.');
  });
  it('prioritizes a technical issue and then the selected English practice goal', () => {
    const start = begin({ ...settings, style: 'mock', target: 'english' });
    let s = record({ ...start, draft: 'I built it.' }, 5, { feedback: reply.feedback });
    s = record({ ...s, draft: 'I built it. It can understands the user.' }, 9, { feedback: reply.feedback });
    expect(summary(s).priority).toBe(s.items[1]);
    s = record({ ...s, draft: 'I built it.' }, 13, { feedback: { ...reply.feedback, issue: 'technical' } });
    expect(summary(s).priority).toBe(s.items[2]);
  });
  it('keeps the conclusion, important numbers and the corrected version within the context budget', () => {
    const example =
      'We supported a warehouse. ' +
      'word '.repeat(195) +
      'We measured 24 offline cases. ' +
      'plain '.repeat(550) +
      'ZX-14R versus ZX-14L. We had no online results.';
    const context = contextAnswer(example);
    expect(context.length).toBeLessThanOrEqual(HISTORY_CHARS);
    expect(context).toMatch(/^We supported/);
    expect(context).toContain('24 offline cases.');
    expect(context).toMatch(/ZX-14R versus ZX-14L. We had no online results.$/);
    const short = example.slice(0, 1076) + ' My example was ZX-14R versus ZX-14L.';
    expect(contextAnswer(short)).toBe(short);
    expect(coachInput(advance(record({ ...begin(settings), draft: example }, 12, reply))).history[0].answer).toBe(
      context,
    );
  });
  it('prefers a grounded model question and removes stale probes if a retry resolves the gap', () => {
    const s = record(
      { ...begin(settings), draft: 'We measured only offline results. We never measured production impact.' },
      12,
      reply,
    );
    expect(s.items[1].question).toBe(reply.probe);
    const second = retry(s, 0);
    expect(coachInput(second).canProbe).toBe(true);
    const improved = record({ ...second, draft: 'I built it.' }, 3, { feedback: reply.feedback });
    expect(improved.items[1].topic).toBe('Discovery');
    expect(improved.items[0].attempts).toHaveLength(2);
    expect(retry(finish(s), 0).items).toHaveLength(s.items.length);
  });
  it('tailors follow-up explanations to the point being discussed', () => {
    const s = begin({ ...settings, coaching: 'zh-CN' });
    for (const [probe, term, tip] of [
      ['How would you measure the impact?', 'evidence', '检查方法'],
      ['What did you notice on that call?', 'see or hear', '场景'],
      ['Which part did you personally own?', 'yours', '你做的动作'],
      ['How would you decide between these tools?', 'guide your decision', '判断过程'],
      ['Did you discuss the issue with the supervisor?', 'in your project', '实际情况'],
      ['How did you know they were searching for an order?', 'see or hear', '场景'],
      ['Which detail would you ask about to tell the variants apart?', 'one detail', '不同的值'],
      ['What would you do if the tool returned an error?', 'first thing', '第一个动作'],
      ['How does the assistant identify the requested change?', 'concrete example', '哪个组件'],
    ]) {
      const next = advance(record({ ...s, draft: 'I built it.' }, 2, { ...reply, probe }));
      expect(clarifyQuestion(next.items[1], next.settings)).toContain(term);
      expect(coachInput({ ...next, clarified: true }).rubric).toContain(tip);
    }
  });
  it('keeps follow-up hints tied to the same intent when switching the explanation language', () => {
    const zh = begin({ ...settings, language: 'zh-CN', coaching: 'en-US' });
    for (const [probe, cn, english] of [
      ['你当时有没有和主管讨论？', '实际发生', 'actually happened'],
      ['哪条信息能区分两个选项？', '哪一条', 'two different values'],
      ['假如权限已经失效，怎么办？', '先做什么', 'first action'],
      ['后端如何处理变更？', '关键判断', 'single example'],
    ]) {
      const s = advance(record({ ...zh, draft: '我完成了这个功能。' }, 3, { ...reply, probe }));
      expect(clarifyQuestion(s.items[1], s.settings)).toContain(cn);
      expect(coachInput({ ...s, clarified: true }).rubric).toContain(english);
    }
  });
  it('offers optional questions after substantive practice, excluding skips and custom sets', () => {
    let s = begin({ ...settings, style: 'mock' });
    s = record({ ...s, draft: 'I built it.' }, 10, { feedback: reply.feedback });
    s = record({ ...s, draft: 'I verified it.' }, 10);
    s = record({ ...s, draft: 'Pass.' }, 5);
    expect(s.closing).toBe(true);
    expect(summary(s).answered).toHaveLength(2);
    expect(summary(s).coached).toHaveLength(1);
    const reviewed = finish({ ...s, questions: [{ question: 'What next?', response: 'A mock deep dive.' }] });
    expect(reviewed.closing).toBe(false);
    expect(exportNotes(reviewed)).toContain('A mock deep dive.');
    expect(exportNotes(reviewed)).toContain('1 with AI feedback');
    expect(restore(JSON.stringify(reviewed))).toEqual(reviewed);
    const one = begin({ ...settings, track: 'custom', custom: 'Tell me more.', style: 'mock' });
    expect(record({ ...one, draft: 'I built it.' }, 4, reply).closing).toBe(false);
  });
  it('saves only selected focus categories once per round with an eight-round cap', () => {
    const data = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => data.get(k),
      setItem: (k: string, v: string) => data.set(k, v),
      removeItem: (k: string) => data.delete(k),
    });
    const s = record(
      { ...begin({ ...settings, resume: 'Sensitive resume here' }), draft: 'I built it. I can understands the issue.' },
      3,
      reply,
    );
    expect(loadProgress()).toEqual([]);
    expect(roundTargets(s)).toEqual(['english', 'evidence']);
    expect(saveProgress(s)).toBe(true);
    expect(saveProgress(s)).toBe(true);
    expect(loadProgress()).toHaveLength(1);
    expect(Object.keys(loadProgress()[0]).sort()).toEqual(['id', 'targets']);
    expect([...data.values()][0]).not.toMatch(/Sensitive|resume|I built|pilot/);
    for (let i = 0; i < 10; i++) saveProgress({ ...s, practiceId: crypto.randomUUID() });
    expect(loadProgress()).toHaveLength(8);
    expect(rankTargets(loadProgress().flatMap((row) => row.targets))[0]).toEqual(['english', 8]);
    expect(clearProgress()).toBe(true);
    expect(data.size).toBe(0);
  });
});

describe('local mock feedback in the background', () => {
  const start = begin({ ...settings, style: 'mock', provider: 'ollama', caseStudy: true });
  const onProbe = {
    ...record({ ...start, draft: 'I would watch a call.' }, 6, reply),
    draft: 'I would confirm the part.',
  };
  const reviewed = { feedback: { ...reply.feedback, quote: 'confirm the part' } };
  it('merges feedback into only the submitted follow-up without replacing the new draft', () => {
    const pending = deferLocalFeedback(onProbe, 4, 12000)!;
    expect(pending.index).toBe(2);
    expect(pending.items[2].question).toContain('earlier confirmation');
    expect(pending.items[1].attempts[0]).toMatchObject({ answer: onProbe.draft, source: 'pending', seconds: 4 });
    expect(pending.since).toBe(12000);
    expect(onProbe.items[1].attempts).toHaveLength(0);
    const live = { ...pending, draft: 'My next answer.', pausedAt: 15000 };
    const next = settleLocalFeedback(live, onProbe, 4, reviewed);
    expect(next.items[1].attempts[0]).toMatchObject({ source: 'ai', provider: 'ollama', feedback: reviewed.feedback });
    expect(next.items[2]).toBe(live.items[2]);
    expect(next.draft).toBe(live.draft);
    expect(next.pausedAt).toBe(15000);
    expect(summary(next).waiting).toHaveLength(0);
    expect(summary(next).totalSeconds).toBe(10);
    expect(settleLocalFeedback(next, onProbe, 4, reviewed)).toBe(next);
    const fresh = begin(start.settings);
    expect(settleLocalFeedback(fresh, onProbe, 4, reviewed)).toBe(fresh);
  });
  it('keeps a completed later attempt and an early review if a response arrives late', () => {
    const pending = deferLocalFeedback(onProbe, 4)!;
    const later = finish(record({ ...pending, draft: 'Use a fresh confirmation.' }, 8, { feedback: reply.feedback }));
    expect(summary(later).waiting).toHaveLength(1);
    expect(retry(later, 1)).toBe(later);
    const updated = settleLocalFeedback(later, onProbe, 4, reviewed);
    expect(updated.phase).toBe('review');
    expect(updated.items[2]).toBe(later.items[2]);
    expect(summary(updated).coached).toHaveLength(3);
    expect(summary(updated).totalSeconds).toBe(18);
  });
  it('recovers from a failed or interrupted local review without replaying it', () => {
    const pending = deferLocalFeedback(onProbe, 4)!;
    const saved = { ...pending, draft: 'New work in progress.' };
    for (const session of [restore(JSON.stringify(saved))!, settleLocalFeedback(saved, onProbe, 4)]) {
      expect(session.items[1].attempts[0]).toMatchObject({ source: 'unavailable', answer: onProbe.draft });
      expect(session.draft).toBe(saved.draft);
      expect(session.recoverFeedback).toBeUndefined();
      expect(retry(finish(session), 1).draft).toBe(onProbe.draft);
      expect(settleLocalFeedback(session, onProbe, 4, reviewed)).toBe(session);
    }
  });
  it('keeps the foreground path for paid models, decisions, retries and the final turn', () => {
    expect(deferLocalFeedback({ ...start, draft: 'I built it.' }, 1)).toBeUndefined();
    for (const patch of [
      { settings: { ...onProbe.settings, provider: 'gemini-4-live' as const } },
      { settings: { ...onProbe.settings, style: 'coach' as const } },
      { drill: true },
      { guideOnly: true },
      { recoverFeedback: true },
      { draft: 'Pass.' },
      { items: onProbe.items.slice(0, 2) },
    ])
      expect(deferLocalFeedback({ ...onProbe, ...patch }, 1)).toBeUndefined();
  });
});
