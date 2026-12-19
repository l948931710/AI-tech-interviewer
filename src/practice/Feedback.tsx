import { useState } from 'react';
import { ArrowRight, Download, RefreshCcw } from 'lucide-react';
import { latest, summary, offerClosing, MAX_ATTEMPTS, exportNotes, type Item, type Session } from './session';
import { duration } from './Answer';
import { englishRecap, lastAnswer, rankTargets, roundTargets, saveProgress, targets } from './progress';
import { correctedAnswer } from './dialogue';
import { providerLabels } from './providers';

function Attempts({ item, session }: { item: Item; session: Session }) {
  const zh = session.settings.coaching === 'zh-CN';
  const shown = session.phase === 'review' ? (lastAnswer(item) ?? latest(item)) : latest(item);
  return (
    <div className="space-y-5">
      {item.attempts.map((attempt, index) => {
        const { feedback, answer, seconds, source, english } = attempt;
        const content = (
          <>
            {attempt.clarification && (
              <p className="muted text-sm mb-4" lang={session.settings.language}>
                {attempt.clarification}
              </p>
            )}
            <p className="eyebrow muted mb-2">
              Your answer · {duration(seconds)}
              {attempt.provider && ' · ' + providerLabels[attempt.provider]}
              {item.originalAttempt === index && ' · In the interview'}
            </p>
            <p className="whitespace-pre-wrap" lang={session.settings.language}>
              {answer || 'Skipped'}
            </p>
            {correctedAnswer(answer) !== answer.trim() && (
              <p className="hint">
                {zh ? '已识别更正，按更正后的说法反馈。' : 'Your correction was used for feedback.'}
              </p>
            )}
            {source === 'unavailable' && (
              <p className="text-warning mt-3 text-sm">
                AI feedback unavailable. This attempt uses the built-in guide.
              </p>
            )}
            {source === 'pending' && (
              <p className="hint" role="status">
                Local feedback is still being prepared.
              </p>
            )}
            {feedback ? (
              <div className="mt-6 space-y-5" lang={session.settings.coaching}>
                <div>
                  <h3>
                    {feedback.practiceCue
                      ? zh
                        ? '内置练习提示'
                        : 'Built-in practice cue'
                      : zh
                        ? '反馈'
                        : 'What stood out'}
                  </h3>
                  <blockquote className="my-2 border-l-2 border-primary pl-4 muted">“{feedback.quote}”</blockquote>
                  <p>{feedback.observation}</p>
                </div>
                <div>
                  <h3>
                    {feedback.changeCue
                      ? zh
                        ? '下一步 · 内置建议'
                        : 'Built-in next step'
                      : zh
                        ? '下次尝试'
                        : 'Next time'}
                  </h3>
                  <p>{feedback.change}</p>
                </div>
                {feedback.issue === 'technical' && (
                  <p className="notice">
                    {zh ? '先纠正技术判断，再练习表达。' : 'Revisit the technical claim before rehearsing the wording.'}
                  </p>
                )}
                {feedback.rewrite && feedback.rewrite.trim() !== correctedAnswer(answer) && !feedback.issue && (
                  <div>
                    <h3>
                      {feedback.outline || feedback.rewrite.includes('[')
                        ? zh
                          ? '练习提纲'
                          : 'Practice outline'
                        : zh
                          ? '参考表达'
                          : 'Try saying it this way'}
                    </h3>
                    <p lang={session.settings.language}>{feedback.rewrite}</p>
                    <p className="hint">
                      {feedback.outline || feedback.rewrite.includes('[')
                        ? zh
                          ? '引号里是你的原话。用自己的话练习一次。'
                          : 'The quote is yours. Try building around it in your own words.'
                        : zh
                          ? '请核实每个细节。'
                          : 'Check the wording against your experience.'}
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-5">
                <h3>{zh ? '练习提示' : 'Self-review prompt'}</h3>
                <p lang={session.settings.coaching}>{item.tip}</p>
              </div>
            )}
            {english && (
              <div className="response-note mt-5">
                <h3>{zh ? '英语表达' : 'Spoken English'}</h3>
                {english.edits.map((e, i) => (
                  <div key={i} className="mt-3">
                    <p lang="en">
                      <span className="muted">{e.before}</span> → <strong>{e.after}</strong>
                    </p>
                    <p className="hint">{e.why}</p>
                  </div>
                ))}
                {english.delivery && <p className="mt-3 text-sm">{english.delivery}</p>}
              </div>
            )}
          </>
        );
        return attempt === shown ? (
          <div key={index}>{content}</div>
        ) : (
          <details key={index} className="practice-details">
            <summary>Compare with attempt {index + 1}</summary>
            <div className="py-4">{content}</div>
          </details>
        );
      })}
    </div>
  );
}

interface Props {
  session: Session;
  onRetry: (index: number) => void;
}
function Retry({ item, action }: { item: Item; action: () => void }) {
  if (latest(item)?.source === 'pending') return null;
  return item.attempts.length < MAX_ATTEMPTS ? (
    <button className="secondary" onClick={action}>
      <RefreshCcw size={15} />
      Try again
    </button>
  ) : (
    <span className="hint">Five attempts completed</span>
  );
}

export function Feedback({ session, onNext, onRetry }: Props & { onNext: () => void }) {
  const { items, index, drill } = session;
  const item = items[index];
  return (
    <section className="practice-answer">
      <p className="eyebrow text-primary">Answer review · {item.topic}</p>
      <h1 className="mt-4" lang={session.settings.language}>
        {item.question}
      </h1>
      <div className="practice-panel my-7">
        <Attempts item={item} session={session} />
      </div>
      <div className="flex flex-wrap gap-3 justify-between">
        <Retry item={item} action={() => onRetry(index)} />
        <button className="primary" onClick={onNext}>
          {drill
            ? 'Session review'
            : items[index + 1]
              ? 'Next question'
              : offerClosing(session)
                ? 'Wrap up'
                : 'Session review'}{' '}
          <ArrowRight size={17} />
        </button>
      </div>
    </section>
  );
}

function download(session: Session) {
  const url = URL.createObjectURL(new Blob([exportNotes(session)], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'aura-practice-' + new Date().toISOString().slice(0, 10) + '.txt';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function Review({ session, onRetry, onNew }: Props & { onNew: () => void }) {
  const { seen, answered, coached, cues, waiting, totalSeconds, priority, covered, planned } = summary(session);
  const [saveState, setSaveState] = useState<'initial' | 'ok' | 'failed'>('initial');
  const goals = rankTargets(roundTargets(session)).slice(0, 3);
  const zh = session.settings.coaching === 'zh-CN';
  const rehearsal = priority && lastAnswer(priority);
  const edit = session.settings.target === 'english' && !rehearsal?.feedback?.issue && rehearsal?.english?.edits[0];
  const focus = edit ? 'english' : rehearsal?.feedback?.focus;
  const phrases = session.settings.language === 'en-US' ? englishRecap(session.items) : [];
  return (
    <section className="practice-answer">
      <p className="eyebrow text-primary mb-3">
        {session.settings.role}
        {session.settings.caseStudy && ' · Parts desk case'}
      </p>
      <h1>Session review</h1>
      <p className="mt-4" lang={session.settings.language}>
        {covered} of {planned} topics reached
        {seen.length > covered &&
          ' · ' + (seen.length - covered) + (seen.length - covered === 1 ? ' follow-up' : ' follow-ups')}
        {covered < planned && ' · Ended early'}
      </p>
      <p className="muted my-3">
        {answered.length} answered · {coached.length} with AI feedback · {seen.length - answered.length} passed or
        skipped · {duration(totalSeconds)} response time
      </p>
      {cues.length > 0 && (
        <p className="hint">
          {cues.length}{' '}
          {cues.length === 1 ? 'answer uses a built-in practice cue' : 'answers use built-in practice cues'}. These are
          excluded from the AI feedback count.
        </p>
      )}
      {waiting.length > 0 && (
        <p className="hint" role="status">
          Local AI is reviewing a follow-up. Your answer is saved.
        </p>
      )}
      {priority && (
        <div className="practice-panel my-7">
          <div className="eyebrow text-primary mb-3">Practice next{focus ? ' · ' + targets[focus] : ''}</div>
          <h2 className="mb-2">{priority.question}</h2>
          {edit ? (
            <p className="muted mb-5" lang="en">
              “{edit.before}” → “{edit.after}”
            </p>
          ) : (
            <p className="muted mb-5" lang={session.settings.coaching}>
              {rehearsal?.feedback?.change || priority.tip}
            </p>
          )}
          <Retry item={priority} action={() => onRetry(session.items.indexOf(priority))} />
        </div>
      )}
      {phrases.length > 0 && (
        <section className="english-recap my-7" aria-labelledby="phrases-title" lang={session.settings.coaching}>
          <h2 id="phrases-title">{zh ? '英语表达复练' : 'English to rehearse'}</h2>
          <p className="hint">
            {zh
              ? '从各题最近一次回答中选出最多三处修改。用新说法再回答原题。'
              : 'Up to three edits from your latest answers. Try each phrase in the original question.'}
          </p>
          <ul>
            {phrases.map(({ edit, questions }) => {
              const index = questions.find((i) => session.items[i].attempts.length < MAX_ATTEMPTS);
              return (
                <li key={JSON.stringify([edit.before, edit.after])}>
                  <div className="min-w-0">
                    <p lang="en">
                      <span className="muted">{edit.before}</span> →{' '}
                      <strong className="text-primary">{edit.after}</strong>
                    </p>
                    <p className="hint">
                      {questions.length > 1 && (zh ? questions.length + ' 题 · ' : questions.length + ' answers · ')}
                      {edit.why}
                    </p>
                  </div>
                  {index !== undefined && (
                    <button className="document-action shrink-0" onClick={() => onRetry(index)}>
                      {zh ? '重练第 ' + (index + 1) + ' 题' : 'Retry question ' + (index + 1)}
                      <ArrowRight size={15} aria-hidden />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {!!goals.length && session.practiceId && !waiting.length && (
        <div className="response-note mb-7">
          <h3>Practice focus</h3>
          <p className="text-sm">{goals.map(([name, count]) => targets[name] + ' × ' + count).join(' · ')}</p>
          <p className="hint">
            Save only focus categories on this device to tailor future interviews. Up to eight rounds. No answers or
            documents.
          </p>
          <button className="document-action" onClick={() => setSaveState(saveProgress(session) ? 'ok' : 'failed')}>
            {saveState === 'ok' ? 'Focus saved' : 'Save practice focus'}
          </button>
          {saveState === 'failed' && (
            <p className="hint" role="status">
              Storage is unavailable.
            </p>
          )}
        </div>
      )}
      <h2 className="mt-8 mb-1">{zh ? '逐题复盘' : 'Question by question'}</h2>
      {seen.map((item) => {
        const index = session.items.indexOf(item);
        const answer = lastAnswer(item);
        return (
          <details className="practice-details" key={index}>
            <summary>
              <span className="flex gap-3">
                <span className="muted shrink-0 tabular-nums">{String(index + 1).padStart(2, '0')}</span>
                <span>
                  {item.question}
                  <span className="hint">
                    {item.attempts.length} {item.attempts.length > 1 ? 'attempts' : 'attempt'} ·{' '}
                    {answer ? duration(answer.seconds) : 'Not answered'}
                    {answer && answer !== latest(item) && ' · Last retry passed or skipped'}
                    {answer?.english?.edits.length
                      ? ' · ' +
                        answer.english.edits.length +
                        (answer.english.edits.length === 1 ? ' English edit' : ' English edits')
                      : null}
                    {answer?.source === 'pending' && ' · Reviewing…'}
                    {answer?.source === 'unavailable' &&
                      item.followUp &&
                      ' · Feedback unavailable · Try again to reuse your answer'}
                  </span>
                </span>
              </span>
              <span className="text-primary text-xl">+</span>
            </summary>
            <div className="pb-5 space-y-5">
              <Attempts item={item} session={session} />
              <Retry item={item} action={() => onRetry(index)} />
            </div>
          </details>
        );
      })}
      {!!session.questions?.length && (
        <details className="practice-details">
          <summary>
            Your questions · Role play <span className="text-primary text-xl">+</span>
          </summary>
          {session.questions.map((q, i) => (
            <div key={i} className="py-3">
              <p>{q.question}</p>
              <p className="mt-2 muted">{q.response}</p>
            </div>
          ))}
        </details>
      )}
      <div className="mt-8 flex justify-between gap-3 flex-wrap">
        <button className="secondary" onClick={() => download(session)}>
          <Download size={16} />
          {waiting.length ? 'Save notes so far' : 'Save notes'}
        </button>
        <button className="primary" onClick={onNew}>
          New interview <ArrowRight size={16} />
        </button>
      </div>
    </section>
  );
}
