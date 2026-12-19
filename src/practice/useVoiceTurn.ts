import { useEffect, useRef, useState } from 'react';
import { usePracticeMic } from './usePracticeMic';
import { doneAsking, endDelay, withoutEndPhrase, type VoiceMode } from './voice';
import { conversationRequest, submissionHold } from './dialogue';

interface Turn extends Omit<Parameters<typeof usePracticeMic>[0], 'onFailure'> {
  draft: string;
  mode: VoiceMode;
  speaking: boolean;
  blocked: boolean;
  limit: number;
  closing?: boolean;
  resumeDraft?: boolean;
  thinking?: boolean;
  onManual: () => void;
  onSend: (answer: string) => void;
  onStopRequest: (draft: string) => void;
}

// A single lifecycle for a spoken answer and a closing question. Do not
// submit on an interim result, on a background tab, or if ASR changed the
// text between stop() and the final event.
export function useVoiceTurn(turn: Turn) {
  const { draft, mode, speaking, blocked, limit, closing, resumeDraft, thinking, onManual } = turn;
  const [countdown, setCountdown] = useState<number>();
  const [pending, setPending] = useState<string>();
  // Only new speech can arm a countdown. A retained partial answer must
  // wait for the candidate after a replay, help request or thinking break.
  const heard = useRef<string | undefined>(undefined);
  const send = useRef(turn.onSend);
  send.current = turn.onSend;
  const stopRequest = useRef(turn.onStopRequest);
  stopRequest.current = turn.onStopRequest;
  function manual() {
    heard.current = undefined;
    setPending(undefined);
    onManual();
  }
  const mic = usePracticeMic({
    ...turn,
    onFailure: manual,
    onDraft(value) {
      heard.current = value;
      turn.onDraft(value);
    },
  });
  const handsFree = mode !== 'manual';
  const listening = mic.state === 'listening';
  const finishing = mic.state === 'finishing';

  useEffect(() => {
    if (
      handsFree &&
      mic.available &&
      !blocked &&
      !pending &&
      !document.hidden &&
      mic.state === 'off' &&
      (!draft || resumeDraft)
    ) {
      // Strict Mode can discard the first render. Acquire the mic only
      // after the new turn is still mounted.
      const timer = setTimeout(() => {
        if (!document.hidden) mic.start(draft);
      }, 0);
      return () => clearTimeout(timer);
    }
  }, [handsFree, mic.available, mic.state, mic.start, blocked, pending, draft, resumeDraft]);

  useEffect(() => {
    setCountdown(undefined);
    if (listening && !mic.interim && draft && heard.current === draft) {
      const hold = submissionHold(draft);
      const stop = hold ? undefined : conversationRequest(draft);
      const stopMic =
        stop?.kind === 'stop' &&
        !(closing && doneAsking(draft)) &&
        (handsFree || /recording|listening|mic(?:rophone)?\b|录音|麦克风|听写/i.test(stop.text));
      if (stopMic || (hold && (handsFree || hold.explicit))) {
        heard.current = undefined;
        mic.release();
        onManual();
        stopRequest.current(hold?.draft ?? stop?.draft ?? draft);
        return;
      }
    }
    if (speaking || thinking) heard.current = undefined;
    if (
      !handsFree ||
      !listening ||
      pending ||
      blocked ||
      draft.length > limit ||
      heard.current !== draft ||
      mic.interim
    )
      return;
    const ms = endDelay(draft, mode, closing);
    if (!ms) return;
    const end = Date.now() + ms;
    const tick = () => setCountdown(Math.max(0, Math.ceil((end - Date.now()) / 1000)));
    tick();
    const interval = setInterval(tick, 250);
    const timeout = setTimeout(() => {
      heard.current = undefined;
      setPending(draft);
      mic.stop('auto');
    }, ms);
    return () => {
      clearInterval(interval);
      clearTimeout(timeout);
    };
  }, [
    handsFree,
    listening,
    pending,
    blocked,
    draft,
    limit,
    speaking,
    mic.interim,
    mic.version,
    mic.stop,
    mic.release,
    thinking,
    mode,
    closing,
    onManual,
  ]);

  useEffect(() => {
    if (!pending || mic.state !== 'off') return;
    setPending(undefined);
    if (!handsFree || mic.error || document.hidden || blocked) return;
    const value = withoutEndPhrase(draft, closing);
    if (draft === pending && value.trim() && value.length <= limit) send.current(value);
    else onManual();
  }, [pending, mic.state, handsFree, mic.error, draft, closing, limit, onManual, blocked]);

  function stop() {
    manual();
    mic.stop();
  }
  function edit(value: string) {
    heard.current = undefined;
    if (finishing) mic.release();
    setPending(undefined);
    turn.onDraft(value);
  }
  return { ...mic, stop, edit, handsFree, listening, finishing, countdown };
}
