// One process per microphone. Exiting drops all decoder state, including
// partial words. Only the loopback server talks to this process over IPC.
const { OnlineRecognizer } = require('sherpa-onnx-node');
const path = require('node:path');
const file = (name) => path.join(__dirname, 'model', name);
const recognizer = new OnlineRecognizer({
  featConfig: { sampleRate: 16000, featureDim: 80 },
  modelConfig: {
    transducer: {
      encoder: file('encoder.int8.onnx'),
      decoder: file('decoder.onnx'),
      joiner: file('joiner.int8.onnx'),
    },
    tokens: file('tokens.txt'),
    numThreads: 1,
    provider: 'cpu',
    debug: 0,
  },
  enableEndpoint: true,
  rule1MinTrailingSilence: 2.4,
  rule2MinTrailingSilence: 0.75,
  rule3MinUtteranceLength: 40,
  decodingMethod: 'modified_beam_search',
  maxActivePaths: 4,
});
const stream = recognizer.createStream();
let partial = '';
process.on('message', (frame) => {
  const finish = frame === 'finish';
  // Pad the tail on a manual stop so the last syllables can be decoded.
  const samples = finish ? new Float32Array(16000) : new Float32Array(frame.length / 2);
  if (!finish) {
    for (let i = 0; i < samples.length; i++) samples[i] = frame.readInt16LE(i * 2) / 32768;
  }
  stream.acceptWaveform({ samples, sampleRate: 16000 });
  if (finish) stream.inputFinished();
  while (recognizer.isReady(stream)) recognizer.decode(stream);
  const text = recognizer.getResult(stream).text.trim();
  if (finish || recognizer.isEndpoint(stream)) {
    if (text || partial) process.send({ type: 'final', text });
    partial = '';
    if (finish) process.send({ type: 'done' });
    else recognizer.reset(stream);
  } else if (text && text !== partial) {
    partial = text;
    process.send({ type: 'partial', text });
  }
});
process.send({ type: 'ready' });
