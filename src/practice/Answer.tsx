import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUp, Clock3, LoaderCircle, Pause, Volume2, VolumeX } from 'lucide-react';
import MicButton, { HandsFreeChoices } from './MicButton';
import { elapsed, interviewAnswer, MAX_ANSWER, type Session } from './session';
import { lastAnswer } from './progress';
import { conversationRequest, exchange, transition, type Exchange, type RequestKind } from './dialogue';
import { Wave } from './Setup';
import { isGemini, LIVE } from './providers';
import { availableProviders } from './client';
import { useVoiceTurn } from './useVoiceTurn';
import { useInterviewerAudio } from './useInterviewerAudio';
import { countdownStatus, type VoiceMode } from './voice';

export function duration(seconds: number) {
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}

export type SubmitAction = 'answer' | 'skip' | 'guide' | 'guideOnly' | 'flash' | 'local';
interface Props {
  session: Session;
  resumeSilent: boolean;
  busy: boolean;
  failure: string;
  mode: VoiceMode;
  onManual: () => void;
  onHandsFree: (mode: 'pause' | 'command') => void;
  onRestoreLive: () => void;
  onDraft: (value: string) => void;
  onExchange: (message: Exchange | undefined, draft: string) => void;
  onPause: (pause: boolean) => void;
  onSubmit: (action: SubmitAction, draft: string) => void;
  onCancel: () => void;
  onEnd: () => void;
}

export default function Answer({
  session,
  resumeSilent,
  busy,
  failure,
  mode,
  onManual,
  onHandsFree,
  onRestoreLive,
  onDraft,
  onExchange,
  onPause,
  onSubmit,
  onCancel,
  onEnd,
}: Props) {
  const { settings, index, items, draft, exchange: help } = session;
  const current = items[index];
  const live = settings.provider === LIVE && !session.guideOnly;
  const lead = current.attempts.length ? '' : transition(settings, current, index);
  const line = lead && lead.length + current.question.length < 500 ? lead + ' ' + current.question : current.question;
  const [timer, setTimer] = useState(elapsed(session));
  const [slowRequest, setSlowRequest] = useState(false);
  const [revising, setRevising] = useState(false);
  const [override, setOverride] = useState(false);
  const [hidden, setHidden] = useState(document.hidden);
  const [localCoach, setLocalCoach] = useState<string>();
  const editor = useRef<HTMLTextAreaElement>(null);
  const notice = useRef<HTMLDivElement>(null);
  const previous = lastAnswer(current) ?? current.attempts.at(-1);
  const parent = current.followUp && session.drill ? items[index - 1] : undefined;
  const original = parent && interviewAnswer(parent);
  const autoplay = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const voice = useInterviewerAudio(session.guideOnly ? { ...settings, provider: 'guide' } : settings, line);
  const silence = useCallback(() => {
    clearTimeout(autoplay.current);
    voice.stop();
  }, [voice.stop]);
  const thinking = help?.kind === 'think' || help?.kind === 'stop';
  const mic = useVoiceTurn({
    language: settings.language,
    draft,
    mode,
    onManual,
    onDraft,
    onVoice: silence,
    audibleLine: voice.audibleLine,
    speaking: voice.speaking,
    blocked: busy || !!failure,
    limit: MAX_ANSWER,
    resumeDraft: !!help,
    thinking,
    onSend: (value) => send('answer', value),
    onStopRequest: (retained) => respond('stop', '', retained),
  });
  const { handsFree, listening, finishing, countdown } = mic;
  const paused = hidden || thinking || voice.speaking || busy || (!!failure && !revising);
  const oversize = draft.length > MAX_ANSWER;
  const canSubmit = !busy && !listening && !finishing && !!draft.trim() && !oversize;

  useEffect(() => {
    if (busy || !failure) setRevising(false);
  }, [busy, failure]);
  useEffect(() => {
    if (failure || slowRequest) notice.current?.scrollIntoView({ block: 'nearest' });
  }, [failure, slowRequest]);
  useEffect(() => {
    if (!failure || !isGemini(settings.provider) || !import.meta.env.PRACTICE_LOCAL) return;
    let active = true;
    void availableProviders().then((p) => {
      if (active) setLocalCoach(p.ollama);
    });
    return () => {
      active = false;
    };
  }, [failure, settings.provider]);
  useEffect(() => {
    onPause(paused);
  }, [onPause, paused]);
  useEffect(() => {
    const sync = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, []);
  useEffect(() => {
    setTimer(elapsed(session));
    if (paused) return;
    const interval = setInterval(() => setTimer(elapsed(session)), 500);
    return () => clearInterval(interval);
  }, [paused, session.since, session.pausedAt]);
  useEffect(() => {
    if (!busy) {
      setSlowRequest(false);
      return;
    }
    const id = setTimeout(() => setSlowRequest(true), 2800);
    return () => clearTimeout(id);
  }, [busy]);
  useEffect(() => {
    if (!resumeSilent && settings.readAloud && !draft && !help && !session.guideOnly) {
      autoplay.current = setTimeout(() => {
        if (!document.hidden) voice.play(line);
      }, 40);
    }
    return silence;
    // One mount per question or retry. Editing a draft must never restart audio.
  }, [line, settings.readAloud, resumeSilent, session.guideOnly, silence, voice.play]);

  function toggleMic() {
    silence();
    if (listening) {
      mic.stop();
      editor.current?.focus();
    } else if (!finishing) {
      if (failure) setRevising(true);
      mic.start(draft);
    }
  }

  function respond(kind: RequestKind, raw = '', retained = draft) {
    silence();
    const reply = exchange(kind, raw, current, settings);
    onExchange(reply, retained);
    if (kind === 'stop') onManual();
    else if (voice.available && ((!raw && kind === 'slower') || (settings.readAloud && !session.guideOnly))) {
      voice.play(
        kind === 'repeat' || kind === 'slower' ? line : reply.response,
        kind === 'slower',
        false,
        reply.responseLanguage,
      );
    }
    setOverride(false);
    if (!handsFree) editor.current?.focus();
  }

  function send(action: SubmitAction = 'answer', value = draft) {
    if (listening || finishing || busy || (action !== 'skip' && (!value.trim() || value.length > MAX_ANSWER))) return;
    if (action === 'skip' && value.trim() && !window.confirm('Skip this question and discard your draft?')) return;
    silence();
    const request = !override && action === 'answer' && conversationRequest(value);
    if (request) {
      respond(request.kind, request.text, request.draft);
      return;
    }
    onSubmit(action, value);
  }

  function edit(value: string) {
    if (failure) setRevising(true);
    setOverride(false);
    mic.edit(value);
  }
  const micBusy = listening || finishing;
  const status = busy
    ? slowRequest
      ? 'Still waiting for the coach. You can keep your answer and continue.'
      : settings.style === 'coach'
        ? 'Reviewing your answer…'
        : 'Preparing the next turn…'
    : oversize
      ? 'Shorten your answer to 5,000 characters before submitting.'
      : finishing
        ? 'Finishing the transcript…'
        : countdown
          ? countdownStatus(draft, countdown, false, settings.language === 'zh-CN')
          : mic.device === 'connecting'
            ? 'Starting on-device dictation… Allow microphone access if prompted.'
            : listening && thinking
              ? 'Take your time. Speak when you’re ready.'
              : listening && mode === 'pause'
                ? settings.language === 'zh-CN'
                  ? '正在听写。完整回答停顿 6 秒后自动提交，也可以说“回答完毕”。'
                  : 'Listening · Pause for 6 seconds after a complete thought or say “That’s my answer” to send.'
                : listening && handsFree && settings.language === 'zh-CN'
                  ? '正在听写。说“回答完毕”提交，暂停麦克风可编辑。'
                  : listening
                    ? handsFree
                      ? 'Listening · Say “That’s my answer” to send. Stop the mic to edit.'
                      : 'Listening · Stop the mic to edit and submit. Pauses won’t submit your answer.'
                    : mic.error ||
                      (voice.loading ? 'Preparing audio…' : 'Edit before sending · ⌘ / Ctrl + Enter to submit');

  return (
    <section className="practice-answer practice-turn">
      <div className="flex items-center gap-3 justify-between">
        <div className="eyebrow text-primary">
          {settings.caseStudy && 'Parts desk · '}
          {session.drill
            ? 'Retry'
            : 'Topic ' +
              items.slice(0, index + 1).filter((i) => !i.followUp).length +
              ' of ' +
              items.filter((i) => !i.followUp).length}
          {current.followUp ? ' · Follow-up' : ''}
        </div>
        <div
          className="flex items-center gap-1.5 muted font-mono text-sm"
          title="Response time excluding playback and pauses"
        >
          <Clock3 size={15} />
          {duration(timer)}
        </div>
      </div>
      <div className="topic-progress flex gap-1.5 mt-4 mb-8" aria-hidden>
        {items
          .filter((i) => !i.followUp)
          .map((item, n) => (
            <div
              key={n}
              className={'rounded-full h-1 grow ' + (items.indexOf(item) <= index ? 'bg-primary' : 'bg-white/10')}
            />
          ))}
      </div>
      <div className="flex gap-2 items-center flex-wrap mb-3">
        <div className="w-14">
          <Wave active={voice.speaking && !voice.loading} />
        </div>
        <span className="eyebrow">
          {live ? 'Gemini 4 Live' : settings.provider === 'ollama' && !session.guideOnly ? 'Aura · Local AI' : 'Aura'}
        </span>
        {voice.available && (
          <button
            className="quiet ml-auto"
            disabled={busy || (micBusy && !handsFree)}
            onClick={() => (voice.speaking ? silence() : voice.play(line))}
          >
            {voice.speaking ? (
              <>
                <VolumeX size={17} />
                Stop audio
              </>
            ) : (
              <>
                <Volume2 size={17} />
                Read aloud
              </>
            )}
          </button>
        )}
      </div>
      {lead && (
        <p lang={settings.language} className="muted mb-2">
          {lead}
        </p>
      )}
      <h1 lang={settings.language} aria-live="polite">
        {current.question}
      </h1>
      {current.topic === 'Introduction' && !current.followUp && (
        <p className="hint" lang={settings.language}>
          {settings.language === 'zh-CN'
            ? '建议用 60–90 秒介绍自己。时间仅供参考。'
            : 'Aim for a 60–90 second introduction. Take more time if you need it.'}
        </p>
      )}
      {session.agreedScope && help?.kind !== 'clarify' && (
        <p className="hint" lang={settings.language}>
          {session.agreedScope}
        </p>
      )}
      {parent && original && parent.originalAttempt !== undefined && (
        <details className="practice-details mt-3">
          <summary>Based on your interview answer · Attempt {parent.originalAttempt + 1}</summary>
          <p lang={settings.language}>{original.answer}</p>
        </details>
      )}
      {voice.error && !busy && (
        <div className="hint" role="status">
          {voice.error}{' '}
          {live && voice.browserVoice && (
            <button className="document-action" disabled={micBusy && !handsFree} onClick={voice.replayWithBrowser}>
              Read with browser voice
            </button>
          )}
        </div>
      )}
      <div className="turn-actions">
        <button disabled={busy || micBusy} onClick={() => respond('clarify')}>
          Clarify question
        </button>
        {voice.available && (
          <button disabled={busy || (micBusy && !handsFree)} onClick={() => respond('slower')}>
            Repeat slower
          </button>
        )}
        <button
          disabled={busy || finishing || (listening && !handsFree)}
          onClick={() => (thinking ? onExchange(undefined, draft) : respond('think'))}
        >
          {thinking ? 'Resume' : 'Thinking time'}
        </button>
      </div>
      {help && (
        <div role="status" className="response-note">
          <div className="eyebrow mb-1">
            {help.kind === 'ask' ? 'Interviewer · Role play' : thinking ? 'Timer paused' : 'Interviewer'}
          </div>
          <p lang={help.responseLanguage ?? settings.language}>{help.response}</p>
          {help.kind === 'clarify' && !micBusy && (
            <button className="document-action mt-2" disabled={busy} onClick={() => respond('language')}>
              {settings.language === 'en-US' ? '中文提示' : 'Hint in English'}
            </button>
          )}
          {help.kind === 'stop' && (
            <button className="secondary mt-3" onClick={onEnd}>
              {items.some((i) => i.attempts.length) ? 'Finish and review' : 'Return to setup'}
            </button>
          )}
          {help.kind !== 'stop' &&
            help.text &&
            !draft &&
            !micBusy &&
            !(help.kind === 'restart' && conversationRequest(help.text)?.kind === 'restart') && (
              <button
                className="document-action mt-2"
                onClick={() => {
                  silence();
                  onExchange(undefined, help.text);
                  setOverride(help.kind !== 'restart');
                  editor.current?.focus();
                }}
              >
                {help.kind === 'restart' ? 'Restore previous draft' : 'Use my last message as an answer'}
              </button>
            )}
        </div>
      )}
      {!!previous && (
        <details className="practice-details mt-3">
          <summary>
            Last attempt &amp; coaching <span className="text-primary text-xl">+</span>
          </summary>
          <p className="muted text-sm mb-3" lang={settings.language}>
            {previous.answer || 'Skipped'}
          </p>
          <p lang={settings.coaching}>{previous.feedback?.change || current.tip}</p>
          {previous.english?.edits.map((e, i) => (
            <p key={i} className="mt-2 text-sm" lang="en">
              {e.before} → <strong>{e.after}</strong>
            </p>
          ))}
        </details>
      )}
      <div className="answer-box mt-4">
        <textarea
          aria-label="Your answer"
          ref={editor}
          rows={6}
          maxLength={MAX_ANSWER}
          value={draft}
          readOnly={busy || listening}
          placeholder={
            mic.device === 'connecting'
              ? 'Starting microphone…'
              : listening
                ? 'Listening…'
                : 'Type your answer here' + (mic.available ? ' or use the mic…' : '…')
          }
          onChange={(e) => edit(e.target.value)}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send();
            }
          }}
        />
        <div className="flex items-center justify-between flex-wrap gap-3 p-3">
          {mic.available ? (
            <MicButton
              listening={listening}
              finishing={finishing}
              disabled={busy || finishing}
              countdown={countdown}
              onClick={toggleMic}
            />
          ) : (
            <span className="hint">Voice input unavailable</span>
          )}
          {busy ? (
            <button className="secondary" onClick={onCancel}>
              Cancel
            </button>
          ) : (
            <button className="primary" disabled={!canSubmit} onClick={() => send()}>
              {failure ? 'Retry feedback' : 'Submit answer'} <ArrowUp size={17} />
            </button>
          )}
        </div>
      </div>
      <div role="status" className="hint flex items-center gap-2">
        {(busy || finishing || mic.device === 'connecting') && (
          <LoaderCircle size={16} className="animate-spin text-primary" />
        )}
        {mic.device === 'ready' && listening ? 'On-device dictation · ' : ''}
        {status}
      </div>
      {handsFree && (
        <button className="quiet" onClick={mic.stop}>
          <Pause size={15} />
          Turn off hands-free
        </button>
      )}
      {!handsFree && mic.available && !micBusy && !busy && !failure && (
        <HandsFreeChoices
          enable={(selected) => {
            onHandsFree(selected);
            mic.start(draft);
          }}
        />
      )}
      {(failure || (busy && slowRequest)) && (
        <div className="notice mt-4" role="alert" ref={notice}>
          {failure && <p>{failure} Your answer is still here. Retry, or continue with self-review.</p>}
          {failure && localCoach && isGemini(settings.provider) && (
            <>
              <button className="secondary mt-3" disabled={!canSubmit} onClick={() => onSubmit('local', draft)}>
                Continue with Local AI
              </button>
              <p className="hint">
                Retry this answer with {localCoach} on this computer. Use Ollama and browser voice for the rest of this
                interview.
              </p>
            </>
          )}
          {live && failure && !session.flashFeedback && !/billing|limit|sign in/i.test(failure) && (
            <>
              <button className="secondary mt-3" disabled={!canSubmit} onClick={() => onSubmit('flash', draft)}>
                Retry with Flash
              </button>
              <p className="hint">
                Send this answer and materials to Gemini 3.6 Flash for feedback. Keep Flash for later answers and Live
                for voice. API charges may apply.
              </p>
            </>
          )}
          <div className="flex gap-3 flex-wrap mt-2">
            <button className="secondary" disabled={micBusy || oversize} onClick={() => onSubmit('guide', draft)}>
              Use guide this time
            </button>
            <button className="quiet" disabled={micBusy || oversize} onClick={() => onSubmit('guideOnly', draft)}>
              Use guide for rest
            </button>
          </div>
        </div>
      )}
      {live && session.flashFeedback && (
        <div className="hint">
          Gemini 3.6 Flash is coaching this round.{' '}
          <button className="document-action" disabled={busy} onClick={onRestoreLive}>
            Use Live for feedback
          </button>
        </div>
      )}
      {session.guideOnly && <div className="hint">Self-review for the rest of this interview.</div>}
      <div className="mt-6 flex justify-between gap-4">
        <button
          className="quiet"
          disabled={busy || micBusy}
          onClick={() => {
            silence();
            onEnd();
          }}
        >
          {session.drill
            ? 'Back to review'
            : items.some((item) => item.attempts.length)
              ? 'End & review'
              : 'Back to setup'}
        </button>
        {!session.drill && (
          <button className="quiet" disabled={busy || micBusy} onClick={() => send('skip')}>
            Skip question
          </button>
        )}
      </div>
    </section>
  );
}
