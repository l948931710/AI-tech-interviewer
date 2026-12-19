import { coachInput, feedbackProvider, validReply, type Reply, type Session } from './session';
import { isGemini, LIVE, type Provider } from './providers';

async function currentSession() {
  const { supabase } = await import('../lib/supabase');
  return (await supabase.auth.getSession()).data.session;
}

export interface Providers {
  ollama?: string;
  gemini: boolean;
}
let checking: Promise<Providers> | undefined;
async function localProviders(): Promise<Providers> {
  const gemini = !!import.meta.env.PRACTICE_CONFIGURED;
  try {
    const result = await fetch('/api/practice/providers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
      signal: AbortSignal.timeout(4000),
    });
    if (result.ok) return { gemini, ollama: (await result.json()).ollama };
  } catch {
    /* Continue with the built-in guide. */
  }
  return { gemini };
}
export async function availableProviders(): Promise<Providers> {
  // Share concurrent checks (including Strict Mode's second mount). Never
  // cache a sign-in or assume that a local model is still available later.
  if (import.meta.env.PRACTICE_LOCAL)
    return (checking ??= localProviders().finally(() => {
      checking = undefined;
    }));
  return { gemini: !!(await currentSession())?.access_token };
}

const billing = 'Check Gemini billing and prepaid credits in Google AI Studio.';
const limit = 'The practice request limit was reached. Try again later.';

async function request(provider: Provider, body: object, signal: AbortSignal) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', 'X-Practice-Provider': provider };
  if (!import.meta.env.PRACTICE_LOCAL) {
    const active = await currentSession();
    if (!active || !isGemini(provider)) throw new Error('Sign in to use Gemini.');
    headers.Authorization = 'Bearer ' + active.access_token;
  }
  const res = await fetch('/api/practice', {
    method: 'POST',
    headers,
    signal,
    body: JSON.stringify(body),
  });
  if (res.status === 402) throw new Error(billing);
  if (res.status === 429) throw new Error(limit);
  if (res.status === 504) throw new Error('The coach took too long to respond.');
  if (res.status === 401 || res.status === 403) throw new Error('Please sign in again to use Gemini.');
  return res;
}

export async function coach(session: Session, signal: AbortSignal): Promise<Reply> {
  const input = coachInput(session);
  const res = await request(feedbackProvider(session), input, signal);
  const body: unknown = res.ok ? await res.json().catch(() => null) : null;
  if (!validReply(body, input.answer)) throw new Error('The coach couldn’t return reliable feedback for this answer.');
  return body;
}

// Voice requests contain only the current question. Audio never goes in tab storage.
export async function* questionAudio(
  question: string,
  language: string,
  signal: AbortSignal,
  onWordingDifference?: () => void,
) {
  const response = await request(LIVE, { action: 'read', question, language }, signal);
  const failed = 'Gemini voice unavailable. You can still read the question.';
  if (!response.ok || !response.body) throw new Error(failed);
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let processed = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) throw new Error(failed);
      buffer += decoder.decode(value, { stream: true });
      if (processed + buffer.length > 3200000) throw new Error(failed);
      const frames = buffer.split('\n\n');
      buffer = frames.pop()!;
      for (const frame of frames) {
        if (!frame.startsWith('data: ')) continue;
        const data = frame.slice(6);
        if (data === '[DONE]') {
          if (!processed) throw new Error(failed);
          return;
        }
        if (data === '[WORDING]') {
          if (!signal.aborted) onWordingDifference?.();
          continue;
        }
        if (data === '[BILLING]') throw new Error(billing);
        if (data === '[LIMIT]') throw new Error(limit);
        if (!/^[A-Za-z0-9+/]+={0,2}$/.test(data) || data.length % 4 !== 0) throw new Error(failed);
        processed += data.length;
        yield data;
      }
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
