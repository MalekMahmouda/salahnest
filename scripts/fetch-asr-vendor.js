'use strict';
/**
 * Downloads the on-device recitation AI runtime into js/vendor/asr/ (git-ignored).
 * Free, no account: files come from the public npm packages via jsDelivr.
 *   transformers.min.js      – @huggingface/transformers (Apache-2.0)
 *   ort-wasm-simd-threaded.* – onnxruntime-web WASM runtime (MIT)
 *   ort.wasm.bundle.min.mjs  – standalone onnxruntime-web API for the tajweed model (MIT)
 * Run before `npm run www` / `npm run web` / `npm run apk`; builds without the
 * folder still work, the Recite button then says the runtime is not in the build.
 */
const fs = require('fs');
const path = require('path');
const https = require('https');

const TRANSFORMERS = '4.3.2';
const ORT = '1.31.0-dev.20260914-8d85527a0';
const OUT = path.join(__dirname, '..', 'js', 'vendor', 'asr');
const FILES = [
  [`https://cdn.jsdelivr.net/npm/@huggingface/transformers@${TRANSFORMERS}/dist/transformers.min.js`, 'transformers.min.js'],
  [`https://cdn.jsdelivr.net/npm/onnxruntime-web@${ORT}/dist/ort-wasm-simd-threaded.mjs`, 'ort-wasm-simd-threaded.mjs'],
  [`https://cdn.jsdelivr.net/npm/onnxruntime-web@${ORT}/dist/ort-wasm-simd-threaded.wasm`, 'ort-wasm-simd-threaded.wasm'],
  [`https://cdn.jsdelivr.net/npm/onnxruntime-web@${ORT}/dist/ort.wasm.bundle.min.mjs`, 'ort.wasm.bundle.min.mjs'],
];

function get(url, dest, redirects = 5) {
  return new Promise((resolve, reject) => {
    https.get(url, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects > 0) {
        res.resume(); return resolve(get(new URL(res.headers.location, url).href, dest, redirects - 1));
      }
      if (res.statusCode !== 200) { res.resume(); return reject(new Error(url + ' -> HTTP ' + res.statusCode)); }
      const tmp = dest + '.part';
      const f = fs.createWriteStream(tmp);
      res.pipe(f);
      f.on('finish', () => f.close(() => { fs.renameSync(tmp, dest); resolve(); }));
      f.on('error', reject);
    }).on('error', reject);
  });
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  for (const [url, name] of FILES) {
    const dest = path.join(OUT, name);
    if (fs.existsSync(dest) && fs.statSync(dest).size > 1000) { console.log('have', name); continue; }
    await get(url, dest);
    console.log('fetched', name, fs.statSync(dest).size, 'bytes');
  }
})().catch((e) => { console.error(e.message); process.exit(1); });
