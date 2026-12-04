'use strict';
/**
 * Tajweed hints: Whisper 80-bin log-mel features for the tajweed-v2 acoustic model.
 * Numerically matched to faster-whisper FeatureExtractor(feature_size=80) as called
 * by Hisnlabs/tajweed-v2 inference.py (padding=0; the caller adds 0.4 s lead/trail
 * silence): same mel filterbank, same periodic Hann window, same reflect padding,
 * same log scaling. Verified against Python to <5e-6 max abs diff on real clips.
 * Pure JS, no DOM, no network. Used by js/tajweed.js and scripts/test-tajweed-mel.js.
 * SalahNest original code (MIT), algorithm per the Whisper / faster-whisper spec.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PTTajweedMel = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const N_FFT = 400, HOP = 160, SR = 16000, N_MELS = 80, N_BINS = N_FFT / 2 + 1;

  // Periodic Hann window: np.hanning(N_FFT + 1)[:-1]
  const WINDOW = new Float64Array(N_FFT);
  for (let n = 0; n < N_FFT; n++) WINDOW[n] = 0.5 - 0.5 * Math.cos(2 * Math.PI * n / N_FFT);

  // Slaney-style mel filterbank, matching faster-whisper get_mel_filters(16000, 400, 80)
  function buildMelFilters() {
    const fftfreqs = new Float64Array(N_BINS);
    for (let i = 0; i < N_BINS; i++) fftfreqs[i] = i * SR / N_FFT;
    const maxMel = 45.245640471924965;
    const mels = new Float64Array(N_MELS + 2);
    for (let i = 0; i < N_MELS + 2; i++) mels[i] = maxMel * i / (N_MELS + 1);
    const fSp = 200.0 / 3;
    const freqs = new Float64Array(N_MELS + 2);
    for (let i = 0; i < N_MELS + 2; i++) freqs[i] = fSp * mels[i];
    const minLogMel = 1000.0 / fSp;
    const logstep = Math.log(6.4) / 27.0;
    for (let i = 0; i < N_MELS + 2; i++)
      if (mels[i] >= minLogMel) freqs[i] = 1000.0 * Math.exp(logstep * (mels[i] - minLogMel));
    const fdiff = new Float64Array(N_MELS + 1);
    for (let i = 0; i < N_MELS + 1; i++) fdiff[i] = freqs[i + 1] - freqs[i];
    const weights = new Float32Array(N_MELS * N_BINS);
    for (let i = 0; i < N_MELS; i++) {
      const enorm = 2.0 / (freqs[i + 2] - freqs[i]);
      for (let j = 0; j < N_BINS; j++) {
        const lower = -(freqs[i] - fftfreqs[j]) / fdiff[i];
        const upper = (freqs[i + 2] - fftfreqs[j]) / fdiff[i + 1];
        weights[i * N_BINS + j] = Math.max(0, Math.min(lower, upper)) * enorm;
      }
    }
    return weights;
  }
  const MEL_FILTERS = buildMelFilters();

  // In-place mixed-radix complex FFT (Cooley-Tukey, decimation in time; 400 = 2^4·5^2)
  function fft(re, im) {
    const n = re.length;
    if (n === 1) return;
    let p = 2;
    while (n % p !== 0) p++;
    const m = n / p;
    const subRe = [], subIm = [];
    for (let q = 0; q < p; q++) {
      const sr = new Float64Array(m), si = new Float64Array(m);
      for (let r = 0; r < m; r++) { sr[r] = re[q + p * r]; si[r] = im[q + p * r]; }
      fft(sr, si);
      subRe.push(sr); subIm.push(si);
    }
    for (let j = 0; j < m; j++) {
      for (let l = 0; l < p; l++) {
        let accRe = 0, accIm = 0;
        for (let q = 0; q < p; q++) {
          const ang = -2 * Math.PI * q * (j + l * m) / n;
          const c = Math.cos(ang), s = Math.sin(ang);
          const er = subRe[q][j], ei = subIm[q][j];
          accRe += er * c - ei * s;
          accIm += er * s + ei * c;
        }
        re[j + l * m] = accRe;
        im[j + l * m] = accIm;
      }
    }
  }

  /**
   * Log-mel for 16 kHz mono samples (Float32Array/Float64Array/number[]).
   * Returns { mel: Float32Array, frames } with mel bin-major: mel[bin * frames + f].
   * Mirrors inference.py: caller pads 0.4 s silence both ends; crop afterwards with
   * frames = min(3000, frames & ~1) before feeding the model.
   */
  function logMel(audio) {
    const M = audio.length;
    const P = N_FFT / 2;
    const padded = new Float64Array(M + 2 * P);
    for (let i = 0; i < M; i++) padded[P + i] = audio[i];
    for (let i = 0; i < P; i++) {
      padded[i] = audio[P - i];             // reflect: x[P], x[P-1], ..., x[1]
      padded[P + M + i] = audio[M - 2 - i]; // reflect: x[M-2], x[M-3], ...
    }
    const nFrames = Math.floor(M / HOP); // 1 + M//HOP frames, last dropped (stft[..., :-1])
    const mags = new Float64Array(N_BINS * nFrames);
    const fre = new Float64Array(N_FFT), fim = new Float64Array(N_FFT);
    for (let f = 0; f < nFrames; f++) {
      const off = f * HOP;
      for (let i = 0; i < N_FFT; i++) { fre[i] = padded[off + i] * WINDOW[i]; fim[i] = 0; }
      fft(fre, fim);
      for (let b = 0; b < N_BINS; b++) mags[b * nFrames + f] = fre[b] * fre[b] + fim[b] * fim[b];
    }
    const mel = new Float64Array(N_MELS * nFrames);
    for (let i = 0; i < N_MELS; i++) {
      const woff = i * N_BINS;
      for (let f = 0; f < nFrames; f++) {
        let acc = 0;
        for (let b = 0; b < N_BINS; b++) acc += MEL_FILTERS[woff + b] * mags[b * nFrames + f];
        mel[i * nFrames + f] = acc;
      }
    }
    let maxv = -Infinity;
    const logSpec = new Float64Array(N_MELS * nFrames);
    for (let i = 0; i < logSpec.length; i++) {
      const v = Math.log10(Math.max(mel[i], 1e-10));
      logSpec[i] = v;
      if (v > maxv) maxv = v;
    }
    const out = new Float32Array(N_MELS * nFrames);
    const floor = maxv - 8.0;
    for (let i = 0; i < out.length; i++) out[i] = (Math.max(logSpec[i], floor) + 4.0) / 4.0;
    return { mel: out, frames: nFrames };
  }

  return { logMel, N_FFT, HOP, SR, N_MELS, N_BINS };
});
