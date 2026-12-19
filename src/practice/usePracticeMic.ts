import { useCallback, useEffect, useRef, useState } from 'react';
import { mapAsrError } from '../voice/useASR';
import type { InterviewLanguage } from '../agent/types';
import { localDictation, localDictationAvailable, voiceInputAvailable } from './localDictation';

type MicState = 'off' | 'listening' | 'finishing';
// A failed browser service should not interrupt each new question. This
// preference lasts only until reload and never grants microphone access.
let preferLocal = false;

interface Options {
  language: InterviewLanguage;
  onDraft: (value: string) => void;
  onVoice: () => void;
  onFailure: () => void;
  audibleLine: () => string;
}

const words = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
export function soundsLikePrompt(transcript: string, line: string) {
  if (!line) return false;
  const said = words(transcript),
    prompt = words(line);
  if (!said || !prompt) return false;
  if ((' ' + prompt + ' ').includes(' ' + said + ' ') || (/[\u4e00-\u9fff]/.test(said) && prompt.includes(said)))
    return true;
  const tokens = said.split(' ');
  const spoken = new Set(prompt.split(' '));
  return tokens.length > 4 && tokens.filter((t) => spoken.has(t)).length / tokens.length > 0.85;
}

// Some recognizers put the tail of the question and the start of the
// answer in one result. Remove only a long, exact suffix of what was
// actually playing. A shared technical term is not enough to cut speech.
function echoPrefix(transcript: string, line: string) {
  const split = (s: string) => [...s.matchAll(/[\u4e00-\u9fff]|[a-zA-Z0-9\u00C0-\u024F]+/gu)];
  const heard = split(transcript);
  const prompt = split(line);
  const min = /[\u4e00-\u9fff]/.test(transcript[0]) ? 8 : 5;
  for (let length = Math.min(heard.length - 1, prompt.length); length >= min; length--) {
    if (prompt.slice(-length).every((t, i) => t[0].toLowerCase() === heard[i][0].toLowerCase()))
      return transcript.slice(0, heard[length].index);
  }
  return '';
}

// SpeechRecognition sends the entire recognition history on every update.
// Remember finalized speaker echo even after the audio has stopped. A new
// interim hypothesis can change in place, so never discard an index alone.
export function transcriptFilter(zh: boolean) {
  const ignored = new Map<number, string>();
  const prefixes = new Map<number, string>();
  type Result = { 0: { transcript: string }; isFinal: boolean };
  return (results: ArrayLike<Result>, line: string) => {
    const parts: string[] = [];
    for (let i = 0; i < results.length; i++) {
      let transcript = results[i][0].transcript.trim();
      if (!transcript || ignored.get(i) === transcript) continue;
      const prefix = (line && echoPrefix(transcript, line)) || prefixes.get(i);
      if (prefix && transcript.startsWith(prefix)) {
        prefixes.set(i, prefix);
        transcript = transcript.slice(prefix.length).trim();
        if (!transcript) continue;
      } else if (line && soundsLikePrompt(transcript, line)) {
        if (results[i].isFinal) ignored.set(i, transcript);
        continue;
      }
      parts.push(transcript);
    }
    return parts.join(zh ? '' : ' ');
  };
}

// One recognition instance per start. Finishing accepts trailing final results
// until the browser closes that instance. An edit or navigation invalidates it.
export function usePracticeMic(options: Options) {
  const latest = useRef(options);
  latest.current = options;
  const [state, setState] = useState<MicState>('off');
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  const [interim, setInterim] = useState(false);
  const [device, setDevice] = useState<'connecting' | 'ready'>();
  const current = useRef<{ stop: (reason?: 'auto') => void; release: () => void } | null>(null);
  const available = voiceInputAvailable();

  const release = useCallback(() => current.current?.release(), []);
  const stop = useCallback((reason?: 'auto') => current.current?.stop(reason), []);
  const start = useCallback((initial: string) => {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!voiceInputAvailable() || current.current || document.hidden) return;
    const zh = latest.current.language === 'zh-CN';
    let prefix = initial.trimEnd();
    let result = prefix;
    let unfinished = false;
    let stopped = false;
    let autoSending = false;
    let rapidRestarts = 0;
    let previousStart = Date.now();
    let timeout: ReturnType<typeof setTimeout>;
    const unavailable = zh
      ? '语音识别持续中断，可以重试或输入答案。'
      : 'Speech recognition stopped. Try again or type your answer.';
    let recognizer: InstanceType<typeof Recognition> | undefined;
    let local: ReturnType<typeof localDictation> | undefined;
    const active = () => current.current === capture;
    function detachBrowser(abort: boolean) {
      if (!recognizer) return;
      recognizer.onresult = recognizer.onend = recognizer.onerror = recognizer.onspeechstart = null;
      if (abort) {
        try {
          recognizer.abort ? recognizer.abort() : recognizer.stop();
        } catch {
          /* already closed */
        }
      }
      recognizer = undefined;
    }
    function done() {
      if (!active()) return;
      clearTimeout(timeout);
      current.current = null;
      detachBrowser(false);
      local?.release();
      setDevice(undefined);
      setInterim(false);
      setState('off');
    }
    function fail(message: string) {
      if (!active()) return;
      detachBrowser(true);
      done();
      setError(message);
      latest.current.onFailure();
    }
    const capture = {
      release() {
        detachBrowser(true);
        done();
      },
      stop(reason?: 'auto') {
        if (stopped || !active()) return;
        autoSending = reason === 'auto';
        stopped = true;
        setState('finishing');
        if (local) {
          timeout = setTimeout(() => fail(unavailable), 2000);
          local.stop();
          return;
        }
        timeout = setTimeout(capture.release, 800);
        try {
          recognizer.stop();
        } catch {
          done();
        }
      },
    };
    current.current = capture;
    setError('');
    let filter = transcriptFilter(zh);
    function resumedSpeech() {
      // Speech can restart after the timer fired, before onend. Cancel
      // auto-send immediately, but still accept the last transcript.
      if (autoSending) {
        autoSending = false;
        latest.current.onFailure();
        setError(
          zh ? '你又开口了，请确认草稿后再提交。' : 'You started speaking again. Check the draft before sending.',
        );
      }
      unfinished = !!result;
      setInterim(true);
    }
    function onResults(results: Parameters<typeof filter>[0]) {
      if (!active()) return;
      const speech = filter(results, latest.current.audibleLine());
      const partial = !results[results.length - 1]?.isFinal;
      if (stopped && partial) resumedSpeech();
      else setInterim(partial);
      if (!speech) return;
      unfinished = partial;
      const next = [prefix, speech].filter(Boolean).join(zh ? '' : ' ');
      if (result === next) return;
      result = next;
      latest.current.onVoice();
      latest.current.onDraft(result);
      setVersion((v) => v + 1);
    }
    function startLocal() {
      detachBrowser(true);
      prefix = result;
      filter = transcriptFilter(zh);
      // A pre-disconnect draft needs fresh speech before it can be sent.
      setInterim(true);
      setState('listening');
      setDevice('connecting');
      local = localDictation({
        ready: () => setDevice('ready'),
        result: onResults,
        activity: () => {
          if (result && !unfinished) setVersion((v) => v + 1);
        },
        fail(reason) {
          if (reason === 'denied') return fail(mapAsrError('not-allowed', zh)!.message);
          if (reason === 'device') return fail(mapAsrError('audio-capture', zh)!.message);
          fail(
            zh
              ? '本机听写连接失败，草稿已保留。请重试或打字。'
              : 'On-device dictation disconnected. Your draft is safe. Retry or type your answer.',
          );
        },
        done,
      });
    }
    if (localDictationAvailable() && (preferLocal || !Recognition)) return startLocal();
    try {
      recognizer = new Recognition();
    } catch {
      fail(unavailable);
      return;
    }
    recognizer.continuous = true;
    recognizer.interimResults = true;
    recognizer.lang = latest.current.language;
    recognizer.onspeechstart = () => {
      if (recognizer && active()) resumedSpeech();
    };
    recognizer.onresult = (event: { results: Parameters<typeof filter>[0] }) => {
      if (recognizer) onResults(event.results);
    };
    recognizer.onerror = (event: { error: string }) => {
      if (!recognizer || !active()) return;
      if (event.error === 'network' && !stopped && !document.hidden && localDictationAvailable()) {
        preferLocal = true;
        if (!unfinished) return startLocal();
        return fail(
          zh
            ? '听写中断，请核对草稿。再次开启免提将使用本机听写。'
            : 'Dictation was interrupted. Check your draft and re-enable hands-free for on-device dictation.',
        );
      }
      const mapped = mapAsrError(event.error, zh);
      if (mapped) fail(mapped.message);
      else if (stopped) done();
      else if (event.error === 'aborted')
        fail(zh ? '听写已中断，可以重新开始。' : 'Dictation stopped. You can restart the mic.');
    };
    function listen() {
      try {
        recognizer.start();
        if (active()) setState('listening');
      } catch {
        fail(unavailable);
      }
    }
    recognizer.onend = () => {
      if (!recognizer || !active()) return;
      if (stopped) return done();
      // A restarted recognizer may replay the provisional words. Do not
      // promote a partial hypothesis to a final answer or append it twice.
      if (unfinished) {
        fail(zh ? '听写中断，请核对草稿再继续。' : 'Dictation was interrupted. Check your draft before continuing.');
        return;
      }
      const now = Date.now();
      rapidRestarts = now - previousStart < 2000 ? rapidRestarts + 1 : 0;
      if (rapidRestarts > 3) return fail(unavailable);
      previousStart = now;
      prefix = result;
      filter = transcriptFilter(zh);
      listen();
    };
    listen();
  }, []);

  useEffect(() => {
    function background() {
      if (document.hidden && current.current) {
        release();
        latest.current.onFailure();
        setError(
          latest.current.language === 'zh-CN'
            ? '标签页切到后台时，麦克风已暂停。'
            : 'Microphone paused while the tab was hidden.',
        );
      }
    }
    document.addEventListener('visibilitychange', background);
    return () => {
      document.removeEventListener('visibilitychange', background);
      release();
    };
  }, [release, options.language]);
  return { state, start, stop, release, version, interim, available, error, device };
}
