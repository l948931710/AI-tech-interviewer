import assert from 'node:assert/strict';
import { it } from 'vitest';
import { defaults, tracks, type Track } from '../../src/practice/questions';
import {
  advance,
  begin,
  coachInput,
  exportNotes,
  record,
  restore,
  retry,
  summary,
  validReply,
  type Session,
} from '../../src/practice/session';
import { parseReply, validInput } from '../../server/practice';

// Cross the UI/coach and storage boundaries throughout the round, including
// retries before a probe and retries from review. No real provider calls.
function roundTrip(session: Session) {
  const snapshot = JSON.stringify(session);
  const restored = restore(snapshot);
  assert.ok(restored, 'A valid practice snapshot must be restorable');
  assert.equal(JSON.stringify(restored), snapshot);
  const { items, index } = restored;
  assert.ok(items.length <= 12 && index < items.length);
  items.forEach((item, i) => {
    if (item.followUp) {
      assert.ok(i > 0 && items[i - 1].topic === item.topic && !items[i - 1].followUp);
    }
    assert.ok(item.attempts.length <= 5);
  });
  return restored;
}

function exercise(start: Session) {
  const { language, coaching, provider, track } = start.settings;
  const answer =
    language === 'zh-CN'
      ? '我负责实现这个检查。我们只做了离线验证。'
      : 'I implemented the check. We only tested it offline.';
  let session = roundTrip(start);
  let steps = 0;
  while (session.phase !== 'review') {
    assert.ok(++steps < 60, 'The interview failed to reach review');
    if (session.phase === 'feedback') {
      session = roundTrip(advance(session));
      continue;
    }
    const item = session.items[session.index];
    const turn = { ...session, draft: answer };
    const input = coachInput(turn);
    assert.ok(validInput(input), item.topic);
    const probe =
      language === 'zh-CN'
        ? '下一步你怎么验证' + item.topic + '？'
        : 'How would you check the outcome for ' + item.topic + '?';
    const feedback = {
      quote: 'Q1',
      quality: 'relevant',
      probe,
      focus: 'evidence',
      rewrite: '',
      observation: coaching === 'zh-CN' ? '你说清了个人的决定。' : 'You identified your decision.',
      change: input.rubric,
    };
    const reply = provider === 'guide' ? undefined : parseReply(JSON.stringify(feedback), input);
    if (reply) assert.ok(validReply(reply, answer));
    session = roundTrip(record(turn, 5, reply));
    if (session.phase === 'feedback' && !item.followUp && !item.attempts.length) {
      session = roundTrip(retry(session, session.index));
    }
  }
  assert.equal(summary(session).answered.length, session.items.length);
  const allowProbes = track !== 'custom' && provider !== 'guide';
  assert.equal(session.items.length, start.items.length * (allowProbes ? 2 : 1));
  assert.ok(exportNotes(session).includes(session.items[0].question));
  session = roundTrip({ ...session, closing: false });
  for (let n = session.items[0].attempts.length; n < 5; n++) {
    session = roundTrip(retry(session, 0));
    const drill = { ...session, draft: answer };
    assert.equal(coachInput(drill).canProbe, false);
    session = roundTrip(advance(roundTrip(record(drill, 2))));
    assert.equal(session.phase, 'review');
    assert.equal(session.items[0].attempts.length, n + 1);
  }
  assert.equal(retry(session, 0), session);
}

const languages = ['en-US', 'zh-CN'] as const;
const custom = Array.from({ length: 12 }, (_, i) => 'Question ' + (i + 1) + '?').join('\n');
it.each(Object.keys(tracks) as Track[])('completes and restores each configuration for %s', (track) => {
  const sets = track === 'fde' || track === 'agents' ? [{}, { alternate: true }, { caseStudy: true }] : [{}];
  for (const length of [3, 6] as const)
    for (const language of languages)
      for (const coaching of languages)
        for (const style of ['coach', 'mock'] as const)
          for (const provider of ['guide', 'gemini-4-live'] as const)
            for (const set of sets)
              exercise(
                begin({
                  ...defaults,
                  track,
                  length,
                  language,
                  coaching,
                  style,
                  provider,
                  ...set,
                  custom,
                  resume: 'A sample project in Python',
                  jobDescription: 'Python for customers',
                }),
              );
});
