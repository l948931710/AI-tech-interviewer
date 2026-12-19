// AudioContext resamples to 16 kHz. Transfer 80 ms chunks without routing
// the microphone to the speakers.
class PracticeInput extends AudioWorkletProcessor {
  frame = new Int16Array(1280);
  offset = 0;
  process(inputs) {
    const samples = inputs[0]?.[0];
    if (!samples) return true;
    for (const sample of samples) {
      this.frame[this.offset++] = Math.max(-32768, Math.min(32767, sample * 32768));
      if (this.offset === this.frame.length) {
        this.port.postMessage(this.frame, [this.frame.buffer]);
        this.frame = new Int16Array(1280);
        this.offset = 0;
      }
    }
    return true;
  }
}
registerProcessor('practice-input', PracticeInput);
