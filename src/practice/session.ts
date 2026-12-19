import { plan, tracks, type CueCard, type Settings } from './questions';
import { materialExcerpts } from './materials';
import { isOpening } from './introduction';
import { isGemini, LIVE, type Provider } from './providers';
import { fdeDrill } from './fde';
import { caseCoaching } from './customerCase';
import { scaffold, suggestions, unsafeExample, type Focus } from './coaching';
import { practiceEnglish, type EnglishNotes, type EnglishEdit } from './english';
import { clarifyQuestion, correctedAnswer, followUpGuidance, isPass, type Exchange } from './dialogue';
import { lastAnswer, targets } from './progress';

export interface Coaching {
  focus: Focus;
  quote: string;
  observation: string;
  change: string;
  rewrite: string;
  practiceCue?: boolean;
  changeCue?: boolean;
  outline?: boolean;
  issue?: 'technical' | 'off-topic';
}

export interface Reply {
  feedback: Coaching;
  probe?: string;
  english?: EnglishEdit;
}

function validFeedback(value: unknown): value is Coaching {
  if (!value || typeof value !== 'object') return false;
  const f = value as Coaching;
  return (
    typeof f.focus === 'string' &&
    Object.hasOwn(suggestions, f.focus) &&
    typeof f.quote === 'string' &&
    !!f.quote.trim() &&
    f.quote.length <= 160 &&
    typeof f.observation === 'string' &&
    !!f.observation.trim() &&
    f.observation.length <= 800 &&
    typeof f.change === 'string' &&
    f.change.length <= 800 &&
    typeof f.rewrite === 'string' &&
    (f.practiceCue === undefined || typeof f.practiceCue === 'boolean') &&
    (f.changeCue === undefined || typeof f.changeCue === 'boolean') &&
    f.rewrite.length <= 1600 &&
    (f.issue === undefined || ['technical', 'off-topic'].includes(f.issue)) &&
    (f.outline === undefined || typeof f.outline === 'boolean')
  );
}

function validEdit(edit: EnglishEdit) {
  return (
    !!edit && [edit.before, edit.after, edit.why].every((v) => typeof v === 'string' && v.length > 0 && v.length <= 260)
  );
}

// A truncated or malformed success response must remain retryable. Never
// count it as coaching or let it replace the candidate's draft.
export function validReply(value: unknown, answer: string): value is Reply {
  if (!value || typeof value !== 'object') return false;
  const reply = value as Reply;
  return (
    validFeedback(reply.feedback) &&
    answer.includes(reply.feedback.quote) &&
    (reply.probe === undefined ||
      (typeof reply.probe === 'string' && reply.probe.length <= 200 && /^[^?？\n]+[?？]$/.test(reply.probe))) &&
    (reply.english === undefined || (validEdit(reply.english) && answer.includes(reply.english.before)))
  );
}

export interface Attempt {
  answer: string;
  provider?: Provider;
  clarification?: string;
  seconds: number;
  feedback?: Coaching;
  english?: EnglishNotes;
  source: 'ai' | 'guide' | 'unavailable' | 'pending' | 'skip' | 'pass';
}
export interface Item extends CueCard {
  attempts: Attempt[];
  // Index of the answer in the interview, before any post-session drills.
  originalAttempt?: number;
}
export interface Session {
  settings: Settings;
  items: Item[];
  index: number;
  phase: 'answer' | 'feedback' | 'review';
  drill: boolean;
  draft: string;
  since: number;
  pausedAt?: number;
  exchange?: Exchange;
  clarified?: boolean;
  agreedScope?: string;
  closing?: boolean;
  questions?: { question: string; response: string }[];
  guideOnly?: boolean;
  flashFeedback?: boolean;
  recoverFeedback?: boolean;
  practiceId?: string;
}

export const MAX_ANSWER = 5000;
export const MAX_ATTEMPTS = 5;
export const SESSION_KEY = 'aura.practice.v1';

export function feedbackProvider(s: Session) {
  if (s.guideOnly) return 'guide';
  return s.flashFeedback && s.settings.provider === LIVE ? 'gemini' : s.settings.provider;
}

export function begin(settings: Settings, now = Date.now()): Session {
  const cards = plan(settings);
  if (!settings.role.trim() || cards.length === 0 || cards.length > 12 || cards.some((c) => c.question.length > 500))
    throw new Error('Invalid practice plan');
  return {
    settings: {
      ...settings,
      context: settings.provider !== 'guide' ? settings.context : '',
      custom: settings.track === 'custom' ? settings.custom : '',
    },
    items: cards.map((card) => ({ ...card, attempts: [] })),
    practiceId: crypto.randomUUID(),
    index: 0,
    phase: 'answer',
    drill: false,
    draft: '',
    since: now,
  };
}

export function latest(item: Item) {
  return item.attempts.at(-1);
}

export function elapsed(session: Session, now = Date.now()) {
  return Math.max(0, Math.floor(((session.pausedAt ?? now) - session.since) / 1000));
}

export function pauseClock(s: Session, paused: boolean, now = Date.now()): Session {
  if (s.phase !== 'answer' || (s.pausedAt != null) === paused) return s;
  if (paused) return { ...s, pausedAt: now };
  return { ...s, since: s.since + Math.max(0, now - s.pausedAt!), pausedAt: undefined };
}

export function advance(session: Session, now = Date.now()): Session {
  if (session.drill) return finish(session);
  if (!session.items[session.index + 1]) {
    return { ...finish(session), closing: offerClosing(session) };
  }
  const next = session.index + 1;
  let items = session.items;
  // Choose the next unseen stage once. Review drills cannot rewrite the
  // premise of questions the interviewer has already asked.
  if (session.settings.caseStudy && !items[next].followUp && !items[next].attempts.length) {
    const previous = items.slice(session.index - Number(items[session.index].followUp), next);
    const evidence = previous.map((item) => correctedAnswer(lastAnswer(item)?.answer ?? '')).join(' ');
    const stage = plan(session.settings, evidence).find((card) => card.topic === items[next].topic);
    if (stage) {
      items = [...items];
      items[next] = { ...stage, attempts: [] };
    }
  }
  return {
    ...session,
    index: next,
    items,
    phase: 'answer',
    since: now,
    pausedAt: undefined,
    exchange: undefined,
    clarified: undefined,
    agreedScope: undefined,
    draft: '',
  };
}

export function offerClosing(session: Session) {
  return session.settings.track !== 'custom' && session.items.some(lastAnswer);
}

export function finish(session: Session): Session {
  return {
    ...session,
    phase: 'review',
    drill: false,
    closing: false,
    recoverFeedback: undefined,
    exchange: undefined,
    clarified: undefined,
    agreedScope: undefined,
    pausedAt: undefined,
    draft: '',
  };
}

export function retry(session: Session, index: number, now = Date.now()): Session {
  const previous = session.items[index] && latest(session.items[index]);
  if (!previous || previous.source === 'pending' || session.items[index].attempts.length >= MAX_ATTEMPTS)
    return session;
  const drill = session.drill || session.phase === 'review';
  const items = [...session.items];
  if (drill && items[index].originalAttempt === undefined) {
    items[index] = { ...items[index], originalAttempt: items[index].attempts.length - 1 };
  }
  // An upcoming probe belongs to the old attempt. Preserve all asked questions
  // during review, but let a fresh answer replace an unasked follow-up.
  if (!drill && !items[index].followUp && items[index + 1]?.followUp && !latest(items[index + 1]))
    items.splice(index + 1, 1);
  const agreedScope = (lastAnswer(items[index]) ?? latest(items[index]))?.clarification;
  return {
    ...session,
    items,
    phase: 'answer',
    drill,
    index,
    since: now,
    draft: previous.source === 'unavailable' && items[index].followUp ? previous.answer : '',
    closing: false,
    pausedAt: undefined,
    exchange: undefined,
    clarified: agreedScope ? true : undefined,
    agreedScope,
  };
}

export const HISTORY_CHARS = 2400;
export function contextAnswer(raw: string) {
  const text = correctedAnswer(raw);
  if (text.length <= HISTORY_CHARS) return text;
  const start = text.slice(0, 850);
  const end = text.slice(-950);
  const center = text.slice(850, -950);
  const evidence = center
    .split(/(?<=[.!?])\s+|(?<=[。！？])|\n+/u)
    .filter((s) =>
      /\d|\b(?:never|not|only|instead|decided|measured|because|chose|owned|verified|correction)\b|但|没|只|负责|验证|选择|更正/i.test(
        s,
      ),
    )
    .join(' ')
    .slice(0, 590);
  return [start, evidence, end].filter(Boolean).join(' … ');
}

export function interviewAnswer(item: Item) {
  return item.originalAttempt === undefined ? latest(item) : item.attempts[item.originalAttempt];
}

// Only a new, substantive answer can introduce a new probe.
export function coachInput(session: Session) {
  const { settings, items, index } = session;
  // Only staged discussions share context between topics. A fresh behavioral
  // story or customer scenario must not inherit details from a previous one.
  const continuous = settings.caseStudy || settings.track === 'deep_dive' || settings.track === 'mlsd';
  const preceding = items.slice(0, index);
  const history = continuous ? preceding : items[index].followUp ? preceding.slice(-1) : [];
  // Retain the initial project or design constraints as well as recent detail.
  // A new rehearsal must never rewrite the premise of an existing question.
  if (history.length > 4) history.splice(1, history.length - 4);
  return {
    track: settings.track,
    role: settings.role,
    ...materialExcerpts(settings),
    language: settings.language,
    coaching: settings.coaching,
    rubric: items[index].tip,
    ...(items[index].topic === 'Introduction' && !items[index].followUp ? { introduction: true as const } : {}),
    question: items[index].question,
    answer: correctedAnswer(session.draft),
    ...(session.clarified ? { clarification: session.agreedScope ?? clarifyQuestion(items[index], settings) } : {}),
    previousAttempt: correctedAnswer(lastAnswer(items[index])?.answer ?? ''),
    history: history.map((item) => {
      const answer = interviewAnswer(item);
      const scoped = answer?.clarification ? item.question + ' ' + answer.clarification : item.question;
      return {
        question: scoped.length <= 500 ? scoped : item.question,
        answer: contextAnswer(answer?.answer ?? ''),
      };
    }),
    canProbe: !session.drill && settings.track !== 'custom' && !items[index].followUp && !items[index + 1]?.followUp,
  };
}

export function record(session: Session, seconds: number, reply?: Reply, skip = false): Session {
  if (session.phase !== 'answer') return session;
  const { index, settings } = session;
  const items = [...session.items];
  const item = items[index];
  const answer = skip ? '' : session.draft.trim();
  if ((!skip && !answer) || answer.length > MAX_ANSWER || item.attempts.length >= MAX_ATTEMPTS) return session;
  const effective = correctedAnswer(answer);
  const source = skip
    ? 'skip'
    : isPass(effective)
      ? 'pass'
      : reply
        ? 'ai'
        : settings.provider !== 'guide' && !session.guideOnly
          ? 'unavailable'
          : 'guide';
  const substantive = source !== 'pass' && source !== 'skip';
  const blocked = unsafeExample(effective);
  const english =
    substantive && settings.language === 'en-US' && !blocked
      ? practiceEnglish(effective, settings.coaching === 'zh-CN', reply?.english)
      : undefined;
  const drill =
    (settings.track === 'fde' || item.topic === 'Introduction') &&
    settings.language === 'en-US' &&
    settings.coaching === 'en-US' &&
    substantive &&
    !session.drill &&
    !blocked
      ? fdeDrill(item, effective)
      : undefined;
  // A local cue is only a fallback. The interviewer can close a topic without
  // being forced to repeat a canned probe, even when the rubric happens to match.
  let feedback = source === 'ai' ? reply?.feedback : drill?.feedback;
  let followUp = reply?.probe;
  if (settings.caseStudy && feedback && !feedback.issue && source === 'ai') {
    const calibrated = caseCoaching(settings, item, effective, feedback, followUp);
    feedback = calibrated.feedback;
    followUp = calibrated.probe;
  }
  if (feedback) {
    feedback = { ...feedback };
    if (!reply) feedback.practiceCue = true;
    if (blocked || feedback.issue) feedback.rewrite = '';
    else if (english && english.text !== effective && english.text.length <= 1600) {
      feedback.rewrite = english.text;
      feedback.outline = false;
    } else if (!reply) {
      feedback.rewrite ||= scaffold(feedback.focus, settings.language, effective, feedback.quote);
      feedback.outline = true;
    }
  }
  const attempt: Attempt = { answer, seconds, source, feedback, english: feedback?.issue ? undefined : english?.notes };
  if (source === 'ai') attempt.provider = feedbackProvider(session);
  if (session.clarified) attempt.clarification = session.agreedScope ?? clarifyQuestion(item, settings);
  items[index] = { ...item, attempts: [...item.attempts, attempt] };

  // Redirect a diversion using this topic's own clarification. A smaller
  // model may otherwise ask about the unrelated story the candidate told.
  const redirect = feedback?.issue === 'off-topic' && !session.clarified;
  const probe = redirect
    ? clarifyQuestion(item, settings)
    : source === 'ai'
      ? followUp
      : source === 'unavailable'
        ? drill?.probe
        : undefined;
  if (probe && feedback && coachInput(session).canProbe && !items.some((i) => i.question === probe)) {
    const tip = redirect ? item.tip : followUpGuidance(probe, settings).tip;
    items.splice(index + 1, 0, { topic: item.topic, question: probe, tip, followUp: true, attempts: [] });
  }
  const saved: Session = {
    ...session,
    items,
    draft: '',
    exchange: undefined,
    clarified: undefined,
    agreedScope: undefined,
    pausedAt: undefined,
    phase: 'feedback',
  };
  return session.drill || (settings.style === 'coach' && !skip) ? saved : advance(saved);
}

// A follow-up cannot spawn another probe. Only local mock rounds can move
// on in parallel, and only if the next topic is already known. Persist the
// answer before waiting, even if the user closes the tab during inference.
export function deferLocalFeedback(s: Session, seconds: number, now = Date.now()) {
  if (
    !s.practiceId ||
    s.settings.provider !== 'ollama' ||
    s.settings.style !== 'mock' ||
    s.phase !== 'answer' ||
    s.drill ||
    s.guideOnly ||
    s.recoverFeedback ||
    !s.items[s.index].followUp ||
    !s.items[s.index + 1] ||
    s.items.some((i) => latest(i)?.source === 'pending')
  )
    return;
  const next = record(s, seconds);
  const attempt = latest(next.items[s.index]);
  if (next.index !== s.index + 1 || attempt?.source !== 'unavailable') return;
  // record() created a fresh attempt. Only its feedback is outstanding.
  attempt.source = 'pending';
  return { ...next, since: now };
}

export function settleLocalFeedback(current: Session, original: Session, seconds: number, result?: Reply) {
  const index = original.index;
  const item = current.items[index];
  const pending = item && latest(item);
  if (
    !original.practiceId ||
    current.practiceId !== original.practiceId ||
    pending?.source !== 'pending' ||
    pending.answer !== original.draft.trim() ||
    item.question !== original.items[index].question
  )
    return current;
  // Merge one completed item. The user may already be on a later question
  // with a new draft, at the closing exchange, or reading the review.
  const items = [...current.items];
  items[index] = record(original, seconds, result).items[index];
  return { ...current, items };
}

export function summary(session: Session) {
  const seen = session.items.filter((item) => latest(item));
  const answered = seen.filter(lastAnswer);
  const planned = session.items.filter((item) => !item.followUp).length;
  const covered = seen.filter((item) => !item.followUp).length;
  const totalSeconds = seen.reduce((sum, item) => sum + item.attempts.reduce((n, a) => n + a.seconds, 0), 0);
  const focusCounts = new Map<string, number>();
  for (const item of answered) {
    const focus = lastAnswer(item)?.feedback?.focus;
    if (focus) focusCounts.set(focus, (focusCounts.get(focus) ?? 0) + 1);
  }
  const [topFocus] = [...focusCounts].sort((a, b) => b[1] - a[1]);
  const waiting = seen.filter((i) => latest(i)?.source === 'pending');
  const available = seen.filter((i) => i.attempts.length < MAX_ATTEMPTS && !waiting.includes(i));
  const priority =
    available.find((i) => lastAnswer(i)?.feedback?.issue === 'technical') ??
    available.find((i) => !answered.includes(i)) ??
    (session.settings.target &&
      available.find((i) =>
        session.settings.target === 'english'
          ? lastAnswer(i)?.english?.edits.length
          : lastAnswer(i)?.feedback?.focus === session.settings.target,
      )) ??
    (topFocus && available.find((i) => lastAnswer(i)?.feedback?.focus === topFocus[0])) ??
    available[0];
  const coached = answered.filter((item) => {
    const answer = lastAnswer(item);
    return answer?.source === 'ai' && !answer.feedback?.practiceCue;
  });
  const cues = answered.filter((item) => lastAnswer(item)?.feedback?.practiceCue);
  return { seen, answered, coached, cues, waiting, totalSeconds, topFocus, priority, covered, planned };
}

export function exportNotes(session: Session) {
  const { seen, answered, coached, totalSeconds, covered, planned } = summary(session);
  return [
    session.settings.role +
      ' • ' +
      tracks[session.settings.track] +
      (session.settings.caseStudy ? ' • Parts desk case' : ''),
    covered + '/' + planned + ' topics reached • ' + (seen.length - covered) + ' follow-ups',
    answered.length +
      '/' +
      seen.length +
      ' answered • ' +
      coached.length +
      ' with AI feedback • ' +
      totalSeconds +
      's across all attempts',
    ...seen.flatMap((item, index) => [
      '',
      index + 1 + '. ' + item.question,
      ...item.attempts.flatMap(({ answer, seconds, source, feedback, english, clarification, provider }, n) => [
        '',
        'Attempt ' + (n + 1) + ' (' + seconds + 's, ' + (provider ?? source) + ')',
        ...(item.originalAttempt === n ? ['Original interview context'] : []),
        ...(clarification ? ['Clarification • ' + clarification] : []),
        answer || '[Skipped]',
        ...(feedback
          ? [
              feedback.quote,
              ...(feedback.practiceCue ? ['Built-in practice cue'] : []),
              feedback.observation,
              ...(feedback.changeCue ? ['Built-in next step'] : []),
              feedback.change,
              feedback.rewrite && feedback.rewrite.trim() !== correctedAnswer(answer)
                ? (feedback.outline ? 'Practice outline • ' : 'Spoken version • ') + feedback.rewrite
                : '',
            ]
          : [item.tip]),
        ...(english ? [...english.edits.map((e) => e.before + ' → ' + e.after + ' | ' + e.why), english.delivery] : []),
      ]),
    ]),
    ...(session.questions ?? []).flatMap((q) => ['', 'Your question • ' + q.question, 'Role play • ' + q.response]),
  ].join('\n');
}

// Treat tab storage as optional and fall back to an empty setup on invalid data.
export function restore(raw: string | null): Session | null {
  try {
    if (!raw) return null;
    const s: Session = JSON.parse(raw);
    // Keep sessions created before separate document inputs resumable.
    s.settings.resume ??= '';
    s.settings.jobDescription ??= '';
    if (
      typeof s.settings.track !== 'string' ||
      !Object.hasOwn(tracks, s.settings.track) ||
      ![3, 6].includes(s.settings.length) ||
      [s.clarified, s.closing, s.guideOnly, s.flashFeedback, s.settings.alternate, s.settings.caseStudy].some(
        (v) => v !== undefined && typeof v !== 'boolean',
      ) ||
      (s.settings.caseStudy && (s.settings.alternate || !['agents', 'fde'].includes(s.settings.track))) ||
      (s.flashFeedback && s.settings.provider !== LIVE) ||
      (s.recoverFeedback !== undefined && (s.recoverFeedback !== true || s.phase !== 'answer' || !s.draft?.trim())) ||
      (s.agreedScope !== undefined &&
        (!s.clarified || typeof s.agreedScope !== 'string' || !s.agreedScope.trim() || s.agreedScope.length > 500)) ||
      (s.practiceId !== undefined && (typeof s.practiceId !== 'string' || !/^[a-f0-9-]{36}$/.test(s.practiceId))) ||
      (s.settings.target !== undefined && !Object.hasOwn(targets, s.settings.target)) ||
      (s.settings.opening !== undefined && !isOpening(s.settings.opening)) ||
      (!['guide', 'ollama'].includes(s.settings.provider) && !isGemini(s.settings.provider)) ||
      !['coach', 'mock'].includes(s.settings.style) ||
      typeof s.settings.readAloud !== 'boolean' ||
      typeof s.drill !== 'boolean' ||
      ![s.settings.context, s.settings.custom, s.settings.resume, s.settings.jobDescription].every(
        (v) => typeof v === 'string',
      ) ||
      ![s.settings.language, s.settings.coaching].every((v) => ['en-US', 'zh-CN'].includes(v)) ||
      !Number.isInteger(s.index) ||
      (s.pausedAt != null && !Number.isFinite(s.pausedAt)) ||
      (s.exchange &&
        (typeof s.exchange.text !== 'string' ||
          typeof s.exchange.response !== 'string' ||
          typeof s.exchange.kind !== 'string' ||
          (s.exchange.responseLanguage !== undefined && !['en-US', 'zh-CN'].includes(s.exchange.responseLanguage)))) ||
      (s.closing && s.phase !== 'review') ||
      (s.questions &&
        (!Array.isArray(s.questions) ||
          s.questions.length > 3 ||
          !s.questions.every((q) => typeof q.question === 'string' && typeof q.response === 'string'))) ||
      !Number.isFinite(s.since) ||
      typeof s.draft !== 'string' ||
      typeof s.settings.role !== 'string' ||
      !['answer', 'feedback', 'review'].includes(s.phase) ||
      !Array.isArray(s.items) ||
      !s.items[s.index] ||
      s.items.length > 12 ||
      (s.phase === 'answer' && s.items[s.index].attempts.length >= MAX_ATTEMPTS) ||
      (s.phase === 'feedback' && !latest(s.items[s.index])) ||
      !s.items.every(
        (i) =>
          typeof i.followUp === 'boolean' &&
          [i.topic, i.tip, i.question].every((t) => typeof t === 'string') &&
          (i.clarification === undefined || typeof i.clarification === 'string') &&
          (i.otherClarification === undefined || typeof i.otherClarification === 'string') &&
          Array.isArray(i.attempts) &&
          (i.originalAttempt === undefined ||
            (Number.isInteger(i.originalAttempt) && i.originalAttempt >= 0 && i.originalAttempt < i.attempts.length)) &&
          i.attempts.length <= MAX_ATTEMPTS &&
          i.attempts.every(
            (a) =>
              typeof a.answer === 'string' &&
              Number.isFinite(a.seconds) &&
              a.seconds >= 0 &&
              ['ai', 'guide', 'unavailable', 'pending', 'skip', 'pass'].includes(a.source) &&
              (a.source !== 'pending' || (s.settings.provider === 'ollama' && i.followUp && !a.feedback)) &&
              (a.source !== 'ai' || !!a.feedback) &&
              (a.provider !== undefined && a.provider !== 'ollama' ? isGemini(a.provider) : true) &&
              (a.clarification === undefined || typeof a.clarification === 'string') &&
              (!a.english ||
                (typeof a.english.delivery === 'string' &&
                  Array.isArray(a.english.edits) &&
                  a.english.edits.length <= 5 &&
                  a.english.edits.every(validEdit))) &&
              (!a.feedback || validFeedback(a.feedback)),
          ),
      )
    )
      return null;
    // A page refresh cannot recover a running fetch. Keep the submitted
    // answer available for an explicit retry without starting a new call.
    for (const item of s.items)
      for (const attempt of item.attempts) if (attempt.source === 'pending') attempt.source = 'unavailable';
    return s;
  } catch {
    return null;
  }
}
