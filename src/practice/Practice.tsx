import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, AudioLines } from 'lucide-react';
import type { Settings } from './questions';
import {
  advance,
  begin,
  deferLocalFeedback,
  elapsed,
  finish,
  pauseClock,
  record,
  restore,
  retry,
  SESSION_KEY,
  settleLocalFeedback,
  type Reply,
  type Session,
} from './session';
import { correctedAnswer, isPass, type Exchange } from './dialogue';
import type { VoiceMode } from './voice';
import { coach } from './client';
import { LIVE } from './providers';
import Setup from './Setup';
import Answer, { type SubmitAction } from './Answer';
import Closing from './Closing';
import { Feedback, Review } from './Feedback';
import './practice.css';

function readSession() {
  try {
    return restore(sessionStorage.getItem(SESSION_KEY));
  } catch {
    return null;
  }
}

export default function Practice() {
  const [session, set] = useState<Session | null>(readSession);
  // Restoring a tab is not permission to spend another voice request.
  const [resumeSilent, setResumeSilent] = useState(!!session);
  const [initial, setInitial] = useState<Settings>();
  const unsavedSetup = useRef(false);
  const markSetup = useCallback((dirty: boolean) => {
    unsavedSetup.current = dirty;
  }, []);
  function leaveSetup(event: MouseEvent<HTMLAnchorElement>) {
    if (!unsavedSetup.current || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return;
    if (!window.confirm('Leave setup and discard these materials and notes?')) event.preventDefault();
  }
  const [busy, setBusy] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const [failure, setFailure] = useState(
    session?.recoverFeedback ? 'No feedback was saved for this draft. Retrying starts another request.' : '',
  );
  // Never resume a microphone from stored state after a refresh.
  const [mode, setMode] = useState<VoiceMode>('manual');
  const manual = useCallback(() => setMode('manual'), []);
  function start(settings: Settings, selected: VoiceMode) {
    setMode(selected);
    setResumeSilent(false);
    set(begin(settings));
  }
  const request = useRef<AbortController | null>(null);
  const background = useRef<AbortController | null>(null);
  const heading = useRef<HTMLElement>(null);

  useEffect(() => {
    try {
      if (session) sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
      else sessionStorage.removeItem(SESSION_KEY);
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
  }, [session]);

  useEffect(() => {
    const hide = () => {
      if (document.hidden) manual();
    };
    document.addEventListener('visibilitychange', hide);
    return () => {
      request.current?.abort();
      request.current = null;
      background.current?.abort();
      background.current = null;
      document.removeEventListener('visibilitychange', hide);
    };
  }, [manual]);
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
    heading.current?.focus({ preventScroll: true });
    if (session?.phase === 'review' && !session.closing) manual();
  }, [session?.phase, session?.index, session?.closing, manual]);

  const draft = useCallback((value: string) => {
    if (!value.trim()) setFailure('');
    set((s) =>
      s
        ? {
            ...s,
            draft: value,
            recoverFeedback: value.trim() ? s.recoverFeedback : undefined,
            exchange:
              (s.exchange?.kind === 'think' || s.exchange?.kind === 'stop') && value.trim() ? undefined : s.exchange,
          }
        : s,
    );
  }, []);
  const pause = useCallback((paused: boolean) => set((s) => (s ? pauseClock(s, paused) : s)), []);
  const respond = useCallback((exchange: Exchange | undefined, value: string) => {
    setFailure('');
    set((s) =>
      s
        ? {
            ...s,
            exchange,
            draft: value,
            recoverFeedback: undefined,
            clarified: exchange?.kind === 'clarify' || s.clarified,
            agreedScope: exchange?.kind === 'clarify' ? exchange.response : s.agreedScope,
          }
        : s,
    );
  }, []);
  function cancel() {
    request.current?.abort();
    request.current = null;
    setBusy(false);
    setFailure('');
    set((s) => (s?.recoverFeedback ? { ...s, recoverFeedback: undefined } : s));
    manual();
  }

  function reset(keepSettings = false) {
    const message = keepSettings
      ? 'Start over with the same settings and documents? Your answers will be cleared. Save notes first if you want a copy.'
      : 'Clear this session, its documents and answers from this tab? Save notes first if you want a copy.';
    if (!window.confirm(message)) return;
    cancel();
    background.current?.abort();
    background.current = null;
    setInitial(keepSettings ? session?.settings : undefined);
    set(null);
  }

  async function submit(action: SubmitAction, value: string) {
    if (!session || session.phase !== 'answer') return;
    const fallback = action === 'guide' || action === 'guideOnly';
    if (request.current && !fallback) return;
    if (fallback) cancel();
    // An explicit switch to the local model also changes playback. A later
    // question must not send text back to the previous cloud provider.
    const settings = action === 'local' ? { ...session.settings, provider: 'ollama' as const } : session.settings;
    const snapshot = {
      ...session,
      settings,
      draft: value,
      recoverFeedback: undefined,
      guideOnly: session.guideOnly || action === 'guideOnly',
      flashFeedback: settings.provider === LIVE && (action === 'flash' || session.flashFeedback),
    };
    const seconds = elapsed(snapshot);
    const skip = action === 'skip';
    setFailure('');
    let result: Reply | undefined;
    if (
      !skip &&
      !fallback &&
      !snapshot.guideOnly &&
      snapshot.settings.provider !== 'guide' &&
      !isPass(correctedAnswer(value))
    ) {
      const controller = new AbortController();
      const deferred =
        action === 'answer' && !session.recoverFeedback && !background.current
          ? deferLocalFeedback(snapshot, seconds)
          : undefined;
      if (deferred) {
        background.current = controller;
        setResumeSilent(false);
        set(deferred);
        const timeout = setTimeout(() => controller.abort(), 28000);
        try {
          result = await coach(snapshot, controller.signal);
        } catch {
          // Unavailable feedback can be retried explicitly in the review.
        } finally {
          clearTimeout(timeout);
          if (background.current === controller) {
            background.current = null;
            set((s) => s && settleLocalFeedback(s, snapshot, seconds, result));
          }
        }
        return;
      }
      request.current = controller;
      setBusy(true);
      set({ ...snapshot, recoverFeedback: true });
      const timeout = setTimeout(() => controller.abort(), snapshot.settings.provider === 'ollama' ? 28000 : 15000);
      try {
        result = await coach(snapshot, controller.signal);
      } catch (err) {
        if (request.current !== controller) return;
        request.current = null;
        manual();
        setBusy(false);
        setFailure(
          controller.signal.aborted
            ? 'The coach took too long to respond.'
            : err instanceof TypeError
              ? 'Connection lost.'
              : err instanceof Error
                ? err.message
                : 'The coach is unavailable.',
        );
        return;
      } finally {
        clearTimeout(timeout);
      }
      if (request.current !== controller) return;
      request.current = null;
      setBusy(false);
    }
    setResumeSilent(false);
    // A previous follow-up may have finished while this request ran.
    set((s) => s && record({ ...snapshot, items: s.items }, seconds, result, skip));
  }

  function end() {
    if (!session) return;
    if (session.draft && !window.confirm('Discard your unsubmitted draft?')) return;
    cancel();
    if (session.items.some((i) => i.attempts.length)) set((s) => s && finish(s));
    else {
      setInitial(session.settings);
      set(null);
    }
  }

  function again(index: number) {
    setFailure('');
    setResumeSilent(false);
    set((s) => s && retry(s, index));
  }

  return (
    <div className="practice min-h-[100dvh]">
      <nav className="practice-nav">
        <Link to="/" className="flex items-center gap-2 font-display font-bold text-xl" onClick={leaveSetup}>
          <AudioLines size={23} className="text-primary" />
          AURA
        </Link>
        <span className="muted text-sm border-l border-white/15 pl-4">Practice</span>
        {session ? (
          <button className="quiet ml-auto" onClick={() => reset()}>
            Clear session
          </button>
        ) : (
          <Link className="quiet ml-auto" to="/hr" onClick={leaveSetup}>
            HR portal <ArrowUpRight size={15} />
          </Link>
        )}
      </nav>
      <main tabIndex={-1} ref={heading} className="outline-none">
        {storageError && (
          <p className="notice" role="alert">
            Tab storage unavailable. A refresh may lose your work.
          </p>
        )}
        {!session ? (
          <Setup initial={initial} start={start} onDirty={markSetup} />
        ) : session.phase === 'answer' ? (
          <Answer
            key={session.index}
            session={session}
            resumeSilent={resumeSilent}
            busy={busy}
            failure={failure}
            mode={mode}
            onManual={manual}
            onHandsFree={setMode}
            onRestoreLive={() => {
              setFailure('');
              set({ ...session, flashFeedback: false, recoverFeedback: undefined });
            }}
            onDraft={draft}
            onPause={pause}
            onExchange={respond}
            onSubmit={submit}
            onEnd={end}
            onCancel={cancel}
          />
        ) : session.phase === 'feedback' ? (
          <Feedback
            session={session}
            onRetry={again}
            onNext={() => {
              setResumeSilent(false);
              set(advance(session));
            }}
          />
        ) : session.closing ? (
          <Closing
            session={session}
            resumeSilent={resumeSilent}
            mode={mode}
            onManual={manual}
            onHandsFree={setMode}
            update={(next) => set((s) => s && { ...next, items: s.items })}
            onFinish={() => set((s) => s && finish(s))}
          />
        ) : (
          <Review session={session} onRetry={again} onNew={() => reset(true)} />
        )}
      </main>
    </div>
  );
}
