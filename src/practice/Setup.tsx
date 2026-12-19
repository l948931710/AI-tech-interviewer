import { useEffect, useRef, useState } from 'react';
import { ArrowRight, AudioLines, ChevronDown, LockKeyhole, Volume2 } from 'lucide-react';
import { defaults, plan, tracks, type Settings } from './questions';
import { materialTopic, MAX_CONTEXT } from './materials';
import { introductionOptions, introOutline, type Opening } from './introduction';
import { MAX_DOCUMENT_CHARS } from './documents';
import DocumentInput from './DocumentInput';
import { availableProviders, type Providers } from './client';
import { FLASH, isGemini, LIVE, providerLabels } from './providers';
import type { VoiceMode } from './voice';
import { localDictationAvailable, voiceInputAvailable } from './localDictation';
import { clearProgress, loadProgress, rankTargets, targets } from './progress';

export function Wave({ active = false }: { active?: boolean }) {
  return (
    <div className={'practice-wave' + (active ? ' running' : '')} aria-hidden>
      {Array.from({ length: 81 }, (_, i) => {
        const peak = (x: number, width: number) => Math.exp(-(((i - x) / width) ** 2));
        const energy = peak(23, 10) * 0.6 + peak(39, 6) + peak(59, 9) * 0.58;
        const h = 4 + 93 * energy * (0.52 + 0.48 * Math.abs(Math.sin(i * 3.53)));
        return <i key={i} style={{ height: h + '%', animationDelay: -(i % 9) * 0.09 + 's' }} />;
      })}
    </div>
  );
}

const languages = (
  <>
    <option value="en-US">English</option>
    <option value="zh-CN">中文</option>
  </>
);

export default function Setup({
  initial,
  start,
  onDirty,
}: {
  initial?: Settings;
  start: (settings: Settings, mode: VoiceMode) => void;
  onDirty: (dirty: boolean) => void;
}) {
  const [settings, set] = useState(initial ?? defaults);
  const [mode, setMode] = useState<VoiceMode>('manual');
  const [progress, setProgress] = useState(loadProgress);
  const english = settings.language === 'en-US';
  const suggested = rankTargets(progress.flatMap((r) => r.targets)).find(
    ([name]) => english || name !== 'english',
  )?.[0];
  const voiceAvailable = voiceInputAvailable();
  const voiceControls = useRef<HTMLSelectElement>(null);
  const editedRole = useRef(!!initial && initial.role !== defaults.role && initial.role !== 'AI Engineer');
  const [readingResume, setReadingResume] = useState(false);
  const [readingJob, setReadingJob] = useState(false);
  const reading = readingResume || readingJob;
  const unsaved = !!(settings.resume || settings.jobDescription || settings.context || settings.custom);
  const [providers, setProviders] = useState<Providers>();
  const change = (patch: Partial<Settings>) => set((old) => ({ ...old, ...patch }));
  useEffect(() => {
    let active = true;
    availableProviders()
      .catch(() => ({ gemini: false, ollama: undefined }))
      .then((p) => {
        if (!active) return;
        setProviders(p);
        const provider = initial?.provider;
        change({
          provider: provider === 'guide' || (isGemini(provider) && p.gemini) ? provider : p.ollama ? 'ollama' : 'guide',
        });
      });
    return () => {
      active = false;
    };
  }, [initial]);
  useEffect(() => {
    onDirty(unsaved);
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      onDirty(false);
      window.removeEventListener('beforeunload', warn);
    };
  }, [unsaved, onDirty]);

  const cards = plan(settings);
  const topic = materialTopic(settings, settings.language === 'zh-CN');
  const custom = settings.track === 'custom';
  const hasScenarios = settings.track === 'fde' || settings.track === 'agents';
  const core = hasScenarios && !settings.caseStudy && !settings.alternate;
  const options = core ? introductionOptions(settings) : [];
  const intro = cards[0]?.topic === 'Introduction';
  const selected = intro ? (options.find((o) => o.id === settings.opening) ?? options[0]) : undefined;
  const opening =
    topic &&
    !intro &&
    cards[0]?.question.includes(topic.name) &&
    ['fde', 'agents', 'deep_dive'].includes(settings.track);
  const ai = settings.provider !== 'guide';
  const tooLong = settings.resume.length > MAX_DOCUMENT_CHARS || settings.jobDescription.length > MAX_DOCUMENT_CHARS;
  const excerpted = settings.resume.length + settings.jobDescription.length + settings.context.length > MAX_CONTEXT;
  const invalid = tooLong
    ? 'Shorten each document to 60,000 characters or fewer.'
    : !settings.role.trim()
      ? 'Enter a target role.'
      : !cards.length || cards.length > 12 || cards.some((c) => c.question.length > 500)
        ? 'Enter 1–12 questions, up to 500 characters each.'
        : '';

  return (
    <form
      className="practice-setup"
      onSubmit={(e) => {
        e.preventDefault();
        if (!reading && !invalid && providers) start(settings, mode);
      }}
    >
      <section className="space-y-6 min-w-0">
        <div>
          <h1>Mock interview</h1>
          <p className="muted mt-2">
            {english ? 'Speak or type. English coaching is included.' : 'Speak or type. Try any answer again.'}
          </p>
          {voiceAvailable && (
            <button
              type="button"
              className="document-action flex items-center gap-2 mt-2"
              onClick={() => {
                setMode('command');
                change({ style: 'mock', readAloud: true });
                voiceControls.current?.focus({ preventScroll: true });
                voiceControls.current?.scrollIntoView({ block: 'center', behavior: 'instant' });
              }}
            >
              <AudioLines size={16} />
              Set up a hands-free mock
            </button>
          )}
        </div>
        <label>
          Target role
          <input
            value={settings.role}
            maxLength={100}
            onChange={(e) => {
              editedRole.current = true;
              change({ role: e.target.value });
            }}
            placeholder="e.g. Machine Learning Engineer"
            required
          />
        </label>
        <div className="flex gap-4 flex-wrap">
          <label className="grow basis-56">
            Interview focus
            <select
              value={settings.track}
              onChange={(e) => {
                const track = e.target.value as Settings['track'];
                const role =
                  !editedRole.current && (track === 'agents' || track === 'fde')
                    ? track === 'agents'
                      ? 'AI Engineer'
                      : defaults.role
                    : settings.role;
                change({ track, role, alternate: false, caseStudy: false, opening: undefined });
              }}
            >
              {Object.entries(tracks).map(([key, title]) => (
                <option key={key} value={key}>
                  {title}
                </option>
              ))}
            </select>
          </label>
          {!custom && (
            <label className="grow basis-40">
              Length
              <select
                value={settings.length}
                onChange={(e) => change({ length: Number(e.target.value) as Settings['length'] })}
              >
                <option value={3}>Quick · 3 topics</option>
                <option value={6}>Full · 6 topics</option>
              </select>
            </label>
          )}
        </div>
        <fieldset className="min-w-0">
          <legend>
            Interview materials <span className="muted font-normal">· Optional</span>
          </legend>
          <div className="practice-documents">
            <DocumentInput
              title="Résumé"
              value={settings.resume}
              onChange={(resume) => change({ resume, opening: settings.opening === 'direct' ? 'direct' : undefined })}
              onBusy={setReadingResume}
            />
            <DocumentInput
              title="Job description"
              value={settings.jobDescription}
              onChange={(jobDescription) =>
                change({ jobDescription, opening: settings.opening === 'direct' ? 'direct' : undefined })
              }
              onBusy={setReadingJob}
            />
          </div>
          <p className="hint">
            PDF, DOCX, TXT or Markdown · Up to 10 MB each. Read in your browser. Saved in this tab after you start.
          </p>
          {(settings.resume || settings.jobDescription) && (
            <p className="hint" role="status">
              {opening && (
                <span className="block mb-1">
                  Opening topic ·{' '}
                  <strong className="text-primary" lang={settings.language}>
                    {topic.name}
                  </strong>
                  {' · '}
                  {topic.inResume && topic.inRole ? 'Both documents' : topic.inResume ? 'Résumé' : 'Job description'}
                </span>
              )}
              {ai
                ? 'Review the text and remove private details. ' +
                  (excerpted
                    ? 'The coach receives excerpts totaling up to 10,000 characters per answer.'
                    : 'The coach receives the text with your answers.')
                : 'Choose an AI interviewer for document-based coaching. The guide uses built-in questions and tips.'}
            </p>
          )}
        </fieldset>
        {hasScenarios && (
          <div className={core ? 'grid gap-4 sm:grid-cols-2' : ''}>
            <label className="min-w-0">
              Question set
              <select
                value={settings.caseStudy ? 'case' : settings.alternate ? 'alternate' : 'core'}
                onChange={(e) =>
                  change({ alternate: e.target.value === 'alternate', caseStudy: e.target.value === 'case' })
                }
              >
                <option value="core">
                  {settings.track === 'fde' ? 'Core · Projects & discovery' : 'Core · Agent design'}
                </option>
                <option value="alternate">
                  {settings.track === 'fde' ? 'Customer scenarios' : 'Production scenarios'}
                </option>
                <option value="case">One customer case · Parts desk</option>
              </select>
              {settings.caseStudy && (
                <span className="hint">
                  Work through one fictional customer problem. Your earlier answers can change what comes next.
                </span>
              )}
            </label>
            {core && (
              <label className="min-w-0">
                Opening question
                <select
                  value={selected?.id ?? 'direct'}
                  onChange={(e) => change({ opening: e.target.value as Opening })}
                >
                  {options.map((o) => (
                    <option key={o.id} value={o.id}>
                      Intro · {o.label}
                    </option>
                  ))}
                  <option value="direct">
                    {settings.track === 'fde' ? 'Start with a project' : 'Start with agent design'}
                  </option>
                </select>
              </label>
            )}
          </div>
        )}
        {core && (
          <section className="opening-preview" aria-label="First question preview">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="eyebrow">{intro ? 'Your introduction' : 'First question'}</h3>
              <span className="muted text-xs">{intro ? '60–90 sec suggested' : 'Topic 1 of ' + settings.length}</span>
            </div>
            <p className="mt-2" lang={settings.language}>
              {cards[0].question}
            </p>
            {selected && (
              <>
                <p className="hint" role="status">
                  Opening topic · <strong className="text-primary">{selected.label}</strong> ·{' '}
                  {selected.id === 'role'
                    ? 'Target role'
                    : selected.id === 'skill' && topic?.inResume
                      ? topic.inRole
                        ? 'Both documents'
                        : 'Résumé'
                      : 'Job description'}
                </p>
                <details className="practice-details">
                  <summary>
                    Plan your introduction <ChevronDown size={16} />
                  </summary>
                  <p lang={settings.coaching} className="text-sm muted">
                    {cards[0].tip}
                  </p>
                  <p className="mt-3 text-sm" lang={settings.language}>
                    {introOutline(selected, english)}
                  </p>
                </details>
              </>
            )}
          </section>
        )}
        {custom && (
          <label>
            Questions · one per line
            <textarea
              rows={4}
              value={settings.custom}
              maxLength={6012}
              placeholder="What are you looking for in your next role?"
              onChange={(e) => change({ custom: e.target.value })}
            />
            <span className="hint">Asked exactly as written, in order.</span>
          </label>
        )}
        <div className="grid grid-cols-2 gap-4">
          <label>
            Interview language
            <select
              value={settings.language}
              onChange={(e) => {
                const language = e.target.value as Settings['language'];
                change({
                  language,
                  target: language === 'zh-CN' && settings.target === 'english' ? undefined : settings.target,
                });
              }}
            >
              {languages}
            </select>
          </label>
          <label>
            Coaching language
            <select
              value={settings.coaching}
              onChange={(e) => change({ coaching: e.target.value as Settings['coaching'] })}
            >
              {languages}
            </select>
          </label>
        </div>
        {!custom && (
          <details className="practice-details" open={!!suggested || !!initial?.target}>
            <summary>
              Practice goal · {settings.target ? targets[settings.target] : 'Optional'}
              <ChevronDown size={17} />
            </summary>
            {suggested && (
              <div className="response-note">
                <p className="text-sm">
                  Most frequent focus in {progress.length} saved {progress.length === 1 ? 'interview' : 'interviews'}
                </p>
                <div className="flex gap-3 justify-between flex-wrap">
                  <button type="button" className="document-action" onClick={() => change({ target: suggested })}>
                    Practice · {targets[suggested]}
                  </button>
                  <button
                    type="button"
                    className="quiet"
                    onClick={() => {
                      if (clearProgress()) setProgress([]);
                    }}
                  >
                    Forget history
                  </button>
                </div>
              </div>
            )}
            <label className="mt-3">
              Emphasize in feedback
              <select
                value={settings.target ?? ''}
                onChange={(e) => change({ target: (e.target.value || undefined) as Settings['target'] })}
              >
                <option value="">Follow the question</option>
                {Object.entries(targets)
                  .filter(([value]) => english || value !== 'english')
                  .map(([value, title]) => (
                    <option key={value} value={value}>
                      {title}
                    </option>
                  ))}
              </select>
            </label>
          </details>
        )}
        {ai && (
          <details className="practice-details" open={!!initial?.context}>
            <summary>
              <span>
                Additional notes for the interviewer <span className="muted font-normal">· Optional</span>
              </span>
              <ChevronDown size={17} />
            </summary>
            <textarea
              aria-label="Additional notes"
              className="mt-3"
              rows={5}
              maxLength={MAX_CONTEXT}
              placeholder="What should the interviewer probe?"
              value={settings.context}
              onChange={(e) => change({ context: e.target.value })}
            />
            <div className="hint">
              Used for coaching and follow-ups after the opening question. {settings.context.length.toLocaleString()} /
              10,000
            </div>
          </details>
        )}
      </section>
      <aside className="practice-panel session-options space-y-5">
        <div className="flex items-center gap-2">
          <AudioLines size={18} className="text-primary" />
          <span className="eyebrow">Your session</span>
          <Wave />
        </div>
        <label>
          Interviewer
          <select
            aria-label="Interviewer"
            disabled={!providers}
            value={settings.provider}
            onChange={(e) => change({ provider: e.target.value as Settings['provider'] })}
          >
            {providers?.ollama && <option value="ollama">Local AI · {providers.ollama}</option>}
            {providers?.gemini && <option value="gemini">{providerLabels.gemini}</option>}
            {providers && (
              <option value={LIVE} disabled={!providers.gemini}>
                {providerLabels[LIVE]}
                {!providers.gemini && (import.meta.env.PRACTICE_LOCAL ? ' (API key required)' : ' (sign in required)')}
              </option>
            )}
            <option value="guide">{providers ? 'Built-in practice guide' : 'Checking available coaches…'}</option>
          </select>
          <span className="hint">
            {isGemini(settings.provider) && <span>{settings.provider === LIVE ? LIVE : FLASH} · </span>}
            {settings.provider === 'ollama'
              ? 'Answers and document text go to Ollama on this computer. Long sessions may use shorter document excerpts.'
              : settings.provider === LIVE
                ? 'Google receives questions, submitted answers and document text. Turn on Read questions aloud for Gemini’s voice. API charges may apply.'
                : settings.provider === 'gemini'
                  ? 'Answers and document text go to Google Gemini. API charges may apply.'
                  : 'Practice with prompts and self-review tips. No AI evaluation.'}
          </span>
        </label>
        <fieldset>
          <legend>Feedback timing</legend>
          <div className="choice">
            {(['coach', 'mock'] as const).map((style) => (
              <button
                key={style}
                type="button"
                aria-pressed={settings.style === style}
                onClick={() => change({ style })}
              >
                {style === 'coach' ? 'After each answer' : 'At the end'}
              </button>
            ))}
          </div>
          <p className="hint">
            {settings.style === 'coach'
              ? 'Pause to review each answer and try again.'
              : settings.provider === 'ollama' && !custom
                ? 'Continue to the next topic while Local AI reviews a follow-up. See feedback at the end.'
                : 'Stay in the interview until the final review.'}
          </p>
        </fieldset>
        <label className="toggle">
          <Volume2 size={18} /> Read questions aloud
          <input
            type="checkbox"
            checked={settings.readAloud}
            onChange={(e) => {
              change({ readAloud: e.target.checked });
              if (!e.target.checked) setMode('manual');
            }}
          />
        </label>
        {voiceAvailable ? (
          <label>
            Voice controls
            <select
              ref={voiceControls}
              value={mode}
              onChange={(e) => {
                const next = e.target.value as VoiceMode;
                setMode(next);
                if (next !== 'manual') change({ readAloud: true, style: 'mock' });
              }}
            >
              <option value="manual">Tap to speak and submit</option>
              <option value="command">Hands-free · Command</option>
              <option value="pause">Hands-free · 6s pause</option>
            </select>
            <span className="hint">
              {mode === 'manual'
                ? 'Edit your answer before submitting. Pauses never send it.'
                : 'Start opens your mic, including during playback. Use headphones. ' +
                  (settings.language === 'zh-CN' ? '说“回答完毕”提交。' : 'Say “That’s my answer” to send.') +
                  (mode === 'pause'
                    ? ' A complete thought also sends after 6 seconds of quiet.'
                    : ' Pauses alone won’t submit an answer.') +
                  ' Spoken help requests are handled automatically.'}
              {localDictationAvailable() &&
                ' If browser recognition disconnects, this computer can transcribe your voice locally.'}
            </span>
          </label>
        ) : (
          <p className="hint">Speech recognition is unavailable here. You can type answers and play questions.</p>
        )}
        <div className="practice-start">
          <button className="primary w-full" disabled={reading || !!invalid || !providers}>
            {reading ? 'Reading files…' : 'Start interview'} <ArrowRight size={18} />
          </button>
          {invalid ? (
            <p className="hint" role="alert">
              {invalid}
            </p>
          ) : (
            <p className="hint text-center">
              <span className="mobile-summary">
                {providerLabels[settings.provider]} ·{' '}
                {mode === 'manual' ? (settings.language === 'en-US' ? 'English' : '中文') : 'Mic on at start'} ·{' '}
              </span>
              {custom ? cards.length + ' questions' : settings.length + ' topics'}
              {!custom && ai && <span className="desktop-summary"> · Up to one follow-up per topic</span>}
            </p>
          )}
        </div>
        <p className="flex gap-2 muted text-xs leading-relaxed">
          <LockKeyhole size={14} className="shrink-0 mt-0.5" />
          After you start, this tab keeps your materials and answers for refresh recovery. No camera or recruiter
          report. Voice features may use your browser’s speech services.
        </p>
      </aside>
    </form>
  );
}
