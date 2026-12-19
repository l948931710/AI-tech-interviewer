import { fork } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import type { ViteDevServer } from 'vite';
import { WebSocket, WebSocketServer } from 'ws';
import { localPracticeOrigin } from './localPractice';

const directory = path.resolve('scripts/practice-speech');
export function speechInstalled() {
  return [
    'node_modules/sherpa-onnx-node/package.json',
    'model/encoder.int8.onnx',
    'model/decoder.onnx',
    'model/joiner.int8.onnx',
    'model/tokens.txt',
  ].every((file) => existsSync(path.join(directory, file)));
}

// This route is attached exclusively by the loopback practice command.
// The app passes the decoder only audio, without interview data or env keys.
export function attachPracticeSpeech(server: NonNullable<ViteDevServer['httpServer']>) {
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 2560, perMessageDeflate: false });
  server.on('upgrade', (req, socket, head) => {
    if (req.url !== '/api/practice/dictation') return;
    if (!localPracticeOrigin(req) || sockets.clients.size >= 2) return socket.destroy();
    sockets.handleUpgrade(req, socket, head, start);
  });
  server.once('close', () => {
    for (const client of sockets.clients) client.terminate();
    sockets.close();
  });
}

function start(socket: WebSocket) {
  const child = fork(path.join(directory, 'recognize.cjs'), [], {
    serialization: 'advanced',
    stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    env: {},
    execArgv: [],
  });
  const abort = () => socket.terminate();
  const startup = setTimeout(abort, 12000);
  const idle = setTimeout(abort, 15000);
  const limit = setTimeout(abort, 30 * 60 * 1000);
  socket.on('error', abort);
  socket.once('close', () => {
    clearTimeout(startup);
    clearTimeout(idle);
    clearTimeout(limit);
    child.kill();
  });
  child.once('error', abort);
  child.once('exit', abort);
  child.once('message', () => clearTimeout(startup));
  child.on('message', (message) => {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
  });
  let finishing = false;
  let last = Date.now();
  let allowance = 25;
  socket.on('message', (frame, binary) => {
    if (finishing || !child.connected || !Buffer.isBuffer(frame)) return abort();
    idle.refresh();
    if (binary) {
      // One 80 ms frame of 16 kHz mono PCM, with two seconds of jitter.
      const now = Date.now();
      allowance = Math.min(25, allowance + (now - last) / 80) - 1;
      last = now;
      if (frame.length !== 2560 || allowance < 0) return abort();
    } else if (frame.toString() === 'finish') {
      finishing = true;
    } else return abort();
    if (!child.send(binary ? frame : 'finish')) abort();
  });
}
