import processor from './dictation.worklet.js?url';

export function localDictationAvailable() {
  return !!(
    import.meta.env.PRACTICE_DICTATION &&
    window.isSecureContext &&
    typeof navigator.mediaDevices?.getUserMedia === 'function' &&
    window.AudioContext &&
    window.AudioWorkletNode
  );
}

export function voiceInputAvailable() {
  return !!(window.SpeechRecognition || window.webkitSpeechRecognition || localDictationAvailable());
}

type Result = { 0: { transcript: string }; isFinal: boolean };
interface Callbacks {
  ready(): void;
  result(results: Result[]): void;
  activity(): void;
  fail(reason: 'denied' | 'device' | 'unavailable'): void;
  done(): void;
}

// The caller owns this capture, including time spent waiting for permission.
// Do not let a late permission grant reopen a stopped or hidden microphone.
export function localDictation(callbacks: Callbacks) {
  let context: AudioContext | undefined;
  let stream: MediaStream | undefined;
  let node: AudioWorkletNode | undefined;
  let socket: WebSocket | undefined;
  let closed = false;
  let stopping = false;
  let ready = false;
  let started = false;
  let announced = false;
  let lastActivity = 0;
  const finals: Result[] = [];
  const unavailable = () => {
    if (!closed) callbacks.fail('unavailable');
  };
  const timeout = setTimeout(unavailable, 30000);

  function announce() {
    if (ready && started && !stopping && !announced) {
      announced = true;
      clearTimeout(timeout);
      callbacks.ready();
    }
  }
  function disconnect() {
    stream?.getTracks().forEach((track) => track.stop());
    if (node) {
      node.port.close();
      node.disconnect();
    }
    if (context && context.state !== 'closed') void context.close();
    context = undefined;
  }
  function release() {
    closed = true;
    clearTimeout(timeout);
    disconnect();
    socket?.close();
  }
  function stop() {
    stopping = true;
    disconnect();
    if (socket?.readyState === WebSocket.OPEN && started) socket.send('finish');
    else callbacks.done();
  }
  function receive(event: MessageEvent) {
    if (closed) return;
    const { type, text } = JSON.parse(event.data);
    if (type === 'ready') {
      ready = true;
      announce();
    } else if (type === 'done' && stopping) callbacks.done();
    else if ((type === 'partial' || type === 'final') && text) {
      const result = { 0: { transcript: text }, isFinal: type === 'final' };
      if (result.isFinal) finals.push(result);
      callbacks.result(result.isFinal ? finals : [...finals, result]);
    } else unavailable();
  }
  function transmit({ data }: MessageEvent<Int16Array>) {
    if (closed || stopping || socket?.readyState !== WebSocket.OPEN) return;
    if (socket.bufferedAmount > 64000) return unavailable();
    if (!started) {
      started = true;
      announce();
    }
    // Speech can resume in the last fraction of a countdown, before
    // the next transcript. Sound may delay a send but cannot arm one.
    if (performance.now() - lastActivity > 400) {
      let power = 0;
      for (const sample of data) power += sample * sample;
      if (power / data.length > 900 ** 2) {
        lastActivity = performance.now();
        callbacks.activity();
      }
    }
    socket.send(data.buffer);
  }
  async function open() {
    context = new AudioContext({ sampleRate: 16000 });
    const input = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    if (closed || stopping || document.hidden) {
      input.getTracks().forEach((track) => track.stop());
      return;
    }
    stream = input;
    for (const track of stream.getAudioTracks()) track.onended = unavailable;
    await Promise.all([context.resume(), context.audioWorklet.addModule(processor)]);
    if (closed || stopping) return;
    const source = context.createMediaStreamSource(stream);
    node = new AudioWorkletNode(context, 'practice-input', { numberOfOutputs: 0, channelCount: 1 });
    node.port.onmessage = transmit;
    node.onprocessorerror = unavailable;
    const worklet = node;
    socket = new WebSocket('ws://' + location.host + '/api/practice/dictation');
    socket.onopen = () => {
      if (!closed && !stopping) source.connect(worklet);
    };
    socket.onmessage = receive;
    socket.onclose = socket.onerror = unavailable;
  }
  void open().catch((error) => {
    if (closed || stopping) return;
    callbacks.fail(
      error.name === 'NotAllowedError'
        ? 'denied'
        : error.name === 'NotFoundError' || error.name === 'NotReadableError'
          ? 'device'
          : 'unavailable',
    );
  });
  return { release, stop };
}
