import { suggestions, type Focus } from './coaching';
import type { Item, Session } from './session';
import type { EnglishEdit } from './english';

export const targets = {
  ownership: 'Show personal ownership',
  evidence: 'Back up outcomes',
  depth: 'Explain mechanisms',
  tradeoffs: 'Compare alternatives',
  clarity: 'Speak clearly',
  relevance: 'Answer directly',
  english: 'Polish spoken English',
};
export type Target = Focus | 'english';

export function targetTip(target: Target, zh: boolean) {
  if (target === 'english')
    return zh
      ? '练习用自然口语表达。优先关注一句可改进的英文表达。'
      : 'Practice spoken English. Check one phrase for grammar or natural phrasing while preserving the facts.';
  return suggestions[target][zh ? 1 : 0];
}

const key = 'aura.practice.focus.v1';
interface SavedRound {
  id: string;
  targets: Target[];
}
// A later pass or skipped retry is an attempt, not a retraction of work.
export function lastAnswer(item: Item) {
  return [...item.attempts].reverse().find((a) => a.source !== 'pass' && a.source !== 'skip');
}

// Recompute from the latest substantive attempts. A corrected answer retires
// the old phrase, while a skipped retry leaves the previous example intact.
export function englishRecap(items: Item[]) {
  const phrases = new Map<string, { edit: EnglishEdit; questions: number[] }>();
  items.forEach((item, index) => {
    const attempt = lastAnswer(item);
    if (!attempt?.english || attempt.feedback?.issue || attempt.source === 'pending') return;
    for (const edit of attempt.english.edits) {
      const key = JSON.stringify([edit.before.toLowerCase(), edit.after.toLowerCase()]);
      const entry = phrases.get(key) ?? { edit, questions: [] as number[] };
      if (entry.questions.at(-1) !== index) entry.questions.push(index);
      phrases.set(key, entry);
    }
  });
  return [...phrases.values()].sort((a, b) => b.questions.length - a.questions.length).slice(0, 3);
}

export function roundTargets(session: Session) {
  const results: Target[] = [];
  for (const item of session.items) {
    const latest = lastAnswer(item);
    if (latest?.english?.edits.length) results.push('english');
    if (latest?.feedback && Object.hasOwn(targets, latest.feedback.focus)) results.push(latest.feedback.focus);
  }
  return results;
}

export function rankTargets(entries: Target[]) {
  const counts = new Map<Target, number>();
  for (const target of entries) counts.set(target, (counts.get(target) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]);
}

export function loadProgress(): SavedRound[] {
  try {
    const rows = JSON.parse(localStorage.getItem(key) ?? '[]');
    if (!Array.isArray(rows)) return [];
    return rows
      .slice(-8)
      .filter(
        (r: SavedRound) =>
          r &&
          typeof r.id === 'string' &&
          /^[a-f0-9-]{36}$/.test(r.id) &&
          Array.isArray(r.targets) &&
          r.targets.length <= 24 &&
          r.targets.every((t) => typeof t === 'string' && Object.hasOwn(targets, t)),
      );
  } catch {
    return [];
  }
}

// Opt-in storage contains only random round IDs and focus categories. Saving
// the same round after a retry replaces its entry.
export function saveProgress(session: Session) {
  const id = session.practiceId;
  const list = roundTargets(session);
  if (!id || !/^[a-f0-9-]{36}$/.test(id) || !list.length) return false;
  try {
    const rounds = loadProgress().filter((r) => r.id !== id);
    localStorage.setItem(key, JSON.stringify([...rounds, { id, targets: list }].slice(-8)));
    return true;
  } catch {
    return false;
  }
}

export function clearProgress() {
  try {
    localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}
