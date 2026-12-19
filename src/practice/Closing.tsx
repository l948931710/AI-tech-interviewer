import { useCallback, useEffect, useRef } from 'react';
import { ArrowRight, Volume2, VolumeX } from 'lucide-react';
import MicButton, { HandsFreeChoices } from './MicButton';
import { answerCandidate } from './dialogue';
import { useVoiceTurn } from './useVoiceTurn';
import { closingControl, countdownStatus, doneAsking, type VoiceMode } from './voice';
import { useInterviewerAudio } from './useInterviewerAudio';
import type { Session } from './session';
import { LIVE } from './providers';

interface Props {
  session: Session;
  resumeSilent: boolean;
  mode: VoiceMode;
  onManual: () => void;
  onHandsFree: (mode: 'pause' | 'command') => void;
  update: (s: Session) => void;
  onFinish: () => void;
}

export default function Closing({ session, resumeSilent, mode, onManual, onHandsFree, update, onFinish }: Props) {
  const { settings, draft, questions = [], exchange: help } = session;
  const zh = settings.language === 'zh-CN';
  const greeting = zh
    ? '谢谢你的分享。结束之前，你想问我什么？'
    : 'Thanks for walking me through your thinking. Before we wrap up, what would you like to ask me?';
  const line = questions.at(-1)?.response ?? greeting;
  const editor = useRef<HTMLTextAreaElement>(null);
  const lastReply = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (questions.length) lastReply.current?.scrollIntoView({ block: 'nearest' });
  }, [questions.length]);
  const voice = useInterviewerAudio(session.guideOnly ? { ...settings, provider: 'guide' } : settings, greeting);
  const greetingTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const silence = useCallback(() => {
    clearTimeout(greetingTimer.current);
    voice.stop();
  }, [voice.stop]);
  const mic = useVoiceTurn({
    language: settings.language,
    draft,
    mode,
    onManual,
    onDraft: (value) => update({ ...session, draft: value, exchange: undefined }),
    onVoice: silence,
    audibleLine: voice.audibleLine,
    speaking: voice.speaking,
    blocked: questions.length >= 3,
    limit: 500,
    closing: true,
    resumeDraft: !!help,
    thinking: help?.kind === 'think',
    onSend: ask,
    onStopRequest: (retained) => {
      silence();
      update({ ...session, draft: retained, exchange: undefined });
    },
  });
  const choices = zh
    ? ['入职前三个月，怎样才算做得好？', '团队怎么评估智能体？', '团队最大的挑战是什么？']
    : [
        'What would success look like in my first three months?',
        'How does your team evaluate agents?',
        'What is the team’s biggest challenge?',
      ];
  useEffect(() => {
    if (resumeSilent || !settings.readAloud || session.guideOnly || questions.length) return;
    greetingTimer.current = setTimeout(() => {
      if (!document.hidden) voice.play(greeting);
    }, 60);
    return () => clearTimeout(greetingTimer.current);
  }, [settings.readAloud, session.guideOnly, resumeSilent, greeting, voice.play, questions.length]);
  function ask(raw: string) {
    const question = raw.trim();
    if (!question || question.length > 500 || questions.length >= 3 || mic.state !== 'off') return;
    silence();
    if (doneAsking(question)) {
      onFinish();
      return;
    }
    const control = closingControl(question);
    if (control) {
      const { kind, text, draft: retained } = control;
      const response =
        kind === 'repeat' || kind === 'slower'
          ? line
          : kind === 'think'
            ? zh
              ? '当然，慢慢想。'
              : 'Of course. Take your time.'
            : kind === 'stop'
              ? zh
                ? '已暂停。准备好后可以继续提问或查看复盘。'
                : 'Paused. You can ask another question or see your review.'
              : kind === 'audio'
                ? zh
                  ? '收到了，你可以继续提问。'
                  : 'I got that. Go ahead with your question.'
                : zh
                  ? '当然，想问什么？'
                  : 'Of course. What would you like to know?';
      update({ ...session, draft: retained, exchange: { kind, text, response } });
      if (kind === 'stop') onManual();
      else if (settings.readAloud && !session.guideOnly) voice.play(response, kind === 'slower');
      return;
    }
    const response = answerCandidate(question, settings, questions.at(-1)?.response);
    update({ ...session, draft: '', exchange: undefined, questions: [...questions, { question, response }] });
    if (settings.readAloud && !session.guideOnly) voice.play(response);
  }
  return (
    <section className="practice-answer">
      <div className="flex items-center justify-between">
        <div className="eyebrow text-primary">Your questions · Optional</div>
        {voice.available && (
          <button
            className="quiet"
            disabled={mic.state !== 'off' && !mic.handsFree}
            onClick={() => (voice.speaking ? silence() : voice.play(line))}
          >
            {voice.speaking ? (
              <>
                <VolumeX size={16} />
                Stop audio
              </>
            ) : (
              <>
                <Volume2 size={16} />
                Read aloud
              </>
            )}
          </button>
        )}
      </div>
      <h1 className="mt-4" lang={settings.language}>
        {greeting}
      </h1>
      {voice.error && (
        <div role="status" className="hint">
          {voice.error}{' '}
          {voice.browserVoice && !session.guideOnly && settings.provider === LIVE && (
            <button
              className="document-action"
              disabled={mic.state !== 'off' && !mic.handsFree}
              onClick={voice.replayWithBrowser}
            >
              Read with browser voice
            </button>
          )}
        </div>
      )}
      <p className="hint">
        {questions.length} of 3 questions asked. These replies are fictional. This part is ungraded.
      </p>
      <div aria-live="polite">
        {questions.map((q, n) => (
          <div className="response-note" key={n} ref={n === questions.length - 1 ? lastReply : undefined}>
            <div className="eyebrow muted">You</div>
            <p className="mt-1">{q.question}</p>
            <div className="eyebrow text-primary mt-4">Interviewer · Role play</div>
            <p className="mt-1" lang={settings.language}>
              {q.response}
            </p>
          </div>
        ))}
      </div>
      {questions.length < 3 && (
        <>
          {help && (
            <div className="response-note" role="status" lang={settings.language}>
              {help.response}
            </div>
          )}
          {!questions.length && (
            <div className="space-y-2 my-5">
              <p className="hint">Use a suggestion as a draft or write your own question.</p>
              {choices.map((q) => (
                <button
                  className="suggestion"
                  key={q}
                  disabled={mic.state !== 'off' || !!draft.trim()}
                  onClick={() => {
                    silence();
                    mic.edit(q);
                    editor.current?.focus();
                  }}
                >
                  {q}
                </button>
              ))}
            </div>
          )}
          <div className="answer-box mt-4">
            <textarea
              ref={editor}
              aria-label="Your question"
              placeholder="Ask about the role…"
              value={draft}
              maxLength={500}
              rows={3}
              readOnly={mic.state === 'listening'}
              onChange={(e) => mic.edit(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  ask(draft);
                }
              }}
            />
            <div className="flex justify-between items-center gap-2 p-3">
              {mic.available && (
                <MicButton
                  listening={mic.listening}
                  finishing={mic.finishing}
                  countdown={mic.countdown}
                  disabled={mic.state === 'finishing'}
                  onClick={() => {
                    silence();
                    if (mic.state === 'listening') mic.stop();
                    else mic.start(draft);
                  }}
                />
              )}
              <button
                className="primary ml-auto"
                disabled={mic.state !== 'off' || !draft.trim() || draft.length > 500}
                onClick={() => ask(draft)}
              >
                Ask question
              </button>
            </div>
          </div>
          <div className="hint" role="status">
            {mic.device === 'ready' && mic.listening ? 'On-device dictation · ' : ''}
            {draft.length > 500
              ? 'Shorten your question to 500 characters.'
              : mic.finishing
                ? 'Finishing the transcript…'
                : mic.device === 'connecting'
                  ? 'Starting on-device dictation… Allow microphone access if prompted.'
                  : mic.countdown
                    ? countdownStatus(draft, mic.countdown, true, zh)
                    : mic.listening && mic.handsFree
                      ? zh
                        ? '说“提问完毕”提交，或说“没有问题了”查看复盘。'
                        : 'Say “That’s my question” to ask or “No more questions” to see your review.'
                      : mic.listening
                        ? 'Stop the mic to edit and ask your question.'
                        : mic.error}
          </div>
        </>
      )}
      <div className="flex flex-wrap gap-3 items-center mt-6">
        {!mic.handsFree && mic.available && mic.state === 'off' && questions.length < 3 && (
          <HandsFreeChoices
            enable={(selected) => {
              onHandsFree(selected);
              mic.start(draft);
            }}
          />
        )}
        {mic.handsFree && questions.length < 3 && (
          <button className="quiet" onClick={mic.stop}>
            Turn off hands-free
          </button>
        )}
        <button
          className="secondary ml-auto"
          onClick={() => {
            if (draft.trim() && !doneAsking(draft) && !window.confirm('Discard your unsent question?')) return;
            mic.release();
            silence();
            onFinish();
          }}
        >
          See review <ArrowRight size={16} />
        </button>
      </div>
    </section>
  );
}
