// Explicit setup only. Never download a model on microphone activation.
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { pipeline } = require('node:stream/promises');
const model = 'sherpa-onnx-x-asr-160ms-streaming-zipformer-transducer-zh-en-punct-int8-2026-06-05';
const checksum = '8a6fca056e1a342546edd78be4d50274e2c01898e7b8ae8fc336f6410319c399';
const files = ['encoder.int8.onnx', 'decoder.onnx', 'joiner.int8.onnx', 'tokens.txt', 'README.md'];
const destination = path.join(__dirname, 'model');

async function install() {
  require('sherpa-onnx-node');
  fs.mkdirSync(destination, { recursive: true });
  const temp = fs.mkdtempSync(path.join(destination, '.install-'));
  try {
    const archive = process.argv[2] || path.join(temp, 'archive.tar.bz2');
    if (!process.argv[2]) {
      console.log('Downloading the English and Chinese speech model (128 MiB)…');
      const url = 'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/' + model + '.tar.bz2';
      const response = await fetch(url);
      if (!response.ok) throw Error('Model download failed (HTTP ' + response.status + ')');
      await pipeline(response.body, fs.createWriteStream(archive));
    }
    const hash = createHash('sha256');
    for await (const chunk of fs.createReadStream(archive)) hash.update(chunk);
    if (hash.digest('hex') !== checksum) throw Error('Unexpected speech model checksum');
    execFileSync('tar', ['-xjf', archive, '-C', temp, '--strip-components=1', ...files.map((f) => model + '/' + f)]);
    for (const file of files) fs.renameSync(path.join(temp, file), path.join(destination, file));
    console.log('On-device dictation installed. Restart npm run practice to enable it.');
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}
install().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
