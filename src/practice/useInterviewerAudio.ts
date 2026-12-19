import { useCallback, useEffect, useRef, useState } from 'react';
import { usePlaybackControl } from '../voice/usePlaybackControl';
import { questionAudio } from './client';
import { LIVE } from './providers';
import type { Settings } from './questions';

// Only the current question is cached, in memory. Use the browser's pitch
// preservation when replaying more slowly, without requesting another turn.
export function wavBlob(chunks: string[]) {
  const parts = chunks.map((chunk) => Uint8Array.from(atob(chunk), (c) => c.charCodeAt(0)));
  const length = parts.reduce((n, b) => n + b.byteLength, 0);
  const header = new DataView(new ArrayBuffer(44));
  header.setUint32(0, 0x52494646); // RIFF
  header.setUint32(4, 36 + length, true);
  header.setUint32(8, 0x57415645); // WAVE
  header.setUint32(12, 0x666d7420); // fmt
  header.setUint32(16, 16, true);
  header.setUint16(20, 1, true);
  header.setUint16(22, 1, true);
  header.setUint32(24, 24000, true);
  header.setUint32(28, 48000, true);
  header.setUint16(32, 2, true);
  header.setUint16(34, 16, true);
  header.setUint32(36, 0x64617461); // data
  header.setUint32(40, length, true);
  return new Blob([header, ...parts], { type: 'audio/wav' });
}

export function useInterviewerAudio(settings: Settings, primary: string) {
  const { language } = settings;
  const live = settings.provider === LIVE;
  const browserVoice = !!window.speechSynthesis && !!window.SpeechSynthesisUtterance;
  const available = live ? !!window.AudioContext : browserVoice;
  const [speaking, setSpeaking] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [streaming, setStreaming] = useState(false);
  const { playTTSStream, stopAudio, playbackError } = usePlaybackControl(language);
  const active = useRef<AbortController | null>(null);
  const cache = useRef<{ line: string; chunks: string[] } | null>(null);
  const last = useRef({ text: '', until: 0 });
  const audibleLine = useCallback(() => (last.current.until > Date.now() ? last.current.text : ''), []);
  const stop = useCallback(() => {
    if (!active.current) return;
    active.current.abort();
    active.current = null;
    if (last.current.until) last.current.until = Date.now() + 450;
    setSpeaking(false);
    setLoading(false);
  }, []);
  useEffect(() => {
    const hide = () => {
      if (document.hidden) stop();
    };
    document.addEventListener('visibilitychange', hide);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      stop();
    };
  }, [stop]);
  const play = useCallback(
    (text: string, slower = false, browser = false, spokenLanguage = language) => {
      stop();
      if (!(browser ? browserVoice : available) || !text.trim()) return;
      const controller = new AbortController();
      const { signal } = controller;
      active.current = controller;
      last.current = { text, until: 0 };
      const started = () => {
        if (signal.aborted) return;
        last.current.until = Infinity;
        setLoading(false);
      };
      const done = () => {
        if (active.current === controller) stop();
      };
      const failed = (reason?: unknown) => {
        if (signal.aborted) return;
        setError(
          reason instanceof Error && reason.message.length < 155
            ? reason.message
            : 'Playback unavailable. You can still read the question.',
        );
        done();
      };
      setError('');
      setStreaming(live && !browser && !slower);
      setSpeaking(true);
      setLoading(true);
      const watchdog = setTimeout(() => failed(new Error('Playback timed out. Use Read aloud to try again.')), 55000);
      const initial = setTimeout(() => {
        if (!last.current.until) failed(new Error('Couldn’t start audio. Press Read aloud or continue with the text.'));
      }, 11000);
      signal.addEventListener(
        'abort',
        () => {
          clearTimeout(initial);
          clearTimeout(watchdog);
        },
        { once: true },
      );
      if (!live || browser) {
        const line = new SpeechSynthesisUtterance(text);
        line.lang = spokenLanguage;
        line.rate = slower ? 0.78 : 0.96;
        line.onstart = started;
        line.onend = done;
        line.onerror = () => failed();
        signal.addEventListener(
          'abort',
          () => {
            line.onstart = line.onend = line.onerror = null;
            window.speechSynthesis.cancel();
          },
          { once: true },
        );
        try {
          window.speechSynthesis.speak(line);
        } catch {
          failed();
        }
        return;
      }
      const cached = cache.current?.line === text ? cache.current.chunks : undefined;
      const captured: string[] = [];
      async function* stream() {
        if (cached) {
          yield* cached;
          return;
        }
        let changed = false;
        const mismatch = () => {
          changed = true;
          if (!signal.aborted) setError('Audio may differ from the text. Follow the wording on screen.');
        };
        for await (const chunk of questionAudio(text, spokenLanguage, signal, mismatch)) {
          if (signal.aborted) return;
          captured.push(chunk);
          yield chunk;
        }
        if (!signal.aborted && !changed && text === primary && captured.length)
          cache.current = { line: text, chunks: captured };
      }
      if (slower) {
        void (async () => {
          const parts: string[] = [];
          for await (const chunk of stream()) parts.push(chunk);
          if (signal.aborted) return;
          const url = URL.createObjectURL(wavBlob(parts));
          const element = new Audio(url);
          element.playbackRate = 0.8;
          element.preservesPitch = true;
          element.onplaying = started;
          element.onended = done;
          element.onerror = () => failed();
          signal.addEventListener(
            'abort',
            () => {
              element.onplaying = element.onended = element.onerror = null;
              element.pause();
              URL.revokeObjectURL(url);
            },
            { once: true },
          );
          await element.play();
        })().catch(failed);
      } else {
        signal.addEventListener('abort', stopAudio, { once: true });
        void playTTSStream(stream(), started).then(done, failed);
      }
    },
    [stop, available, live, language, primary, browserVoice, playTTSStream, stopAudio],
  );
  return {
    available,
    speaking,
    loading,
    error: error || (streaming ? playbackError : null),
    browserVoice,
    replayWithBrowser: () => play(last.current.text || primary, false, true),
    play,
    stop,
    audibleLine,
  };
}
