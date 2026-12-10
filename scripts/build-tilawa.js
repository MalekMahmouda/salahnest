'use strict';

// Keep large generated assets out of git. Only the Lite model is downloaded
// at first use; the matching Quran reference and WASM runtime ship locally.
const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');
const root = path.join(__dirname, '..');
const out = path.join(root, 'js/vendor/tilawa');
const ort = path.join(root, 'node_modules/onnxruntime-web/dist');
const core = path.join(root, 'node_modules/@tilawa/core');

fs.mkdirSync(out, { recursive: true });
esbuild.buildSync({
  stdin: { contents: 'export { createTilawa, prepareMicrophone, cacheStorage } from "@tilawa/core/web";', resolveDir: root },
  bundle: true,
  format: 'esm',
  minify: true,
  legalComments: 'eof',
  // Tilawa supports multiple backends. This app only uses WASM.
  alias: { 'onnxruntime-web/all': 'onnxruntime-web/wasm' },
  conditions: ['onnxruntime-web-use-extern-wasm'],
  outfile: path.join(out, 'tilawa.mjs'),
});
for (const f of ['ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm']) {
  fs.copyFileSync(path.join(ort, f), path.join(out, f));
}
for (const [src, name] of [['assets/ref-v3.json', 'ref-v3.json'], ['LICENSE', 'TILAWA-LICENSE.txt'], ['NOTICE.md', 'TILAWA-NOTICE.md']]) {
  fs.copyFileSync(path.join(core, src), path.join(out, name));
}
