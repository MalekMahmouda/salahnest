/* Convert Tilawa events into separate position, confirmed warnings, and retry guidance. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PTTilawaFeedback = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const MIN_CONFIDENCE = 0.8;
  const RETRY_CONFIDENCE = 0.6;
  const RETRY_STABILITY_MS = 600;
  const UNTRACKED_VOICE_MS = 3500;
  const REVIEW = Object.freeze({ wrong_word: 'wrong', omitted_word: 'missed', skipped_passage: 'missed', added_word: 'added' });
  const key = (loc) => `${loc.surah}:${loc.ayah}:${loc.word}`;

  function create(surah, fromAyah, toAyah, wordsAt) {
    const heard = new Set();
    const issues = new Map();
    const candidates = new Map();
    let ayah = fromAyah;
    let tracking = 'acquiring';
    let locked = false, partial = false, epoch = 0;
    let lastAdvanced = 0, voicedAt = -Infinity, voicedMs = 0;
    let position = null;
    const contains = (r) => r && r.surah === surah && r.ayah >= fromAyah && r.ayah <= toAyah &&
      Number.isInteger(r.word) && r.word >= 1 && r.word <= wordsAt(r.ayah).length;
    const near = (r) => position && r.surah === position.surah && Math.abs(r.ayah - position.ayah) <= 1;
    const invalidateHints = () => { epoch += 1; candidates.clear(); };

    // The meter yields short frames. Use session audio time, not wall clock, and
    // do not infer an unchecked passage from a quiet pause or an early stop.
    function observeAudio(ms, db) {
      if (!Number.isFinite(ms) || !Number.isFinite(db) || !locked || ms <= lastAdvanced || ms <= voicedAt) return;
      if (db < -40) { voicedAt = -Infinity; voicedMs = 0; return; }
      voicedMs = Number.isFinite(voicedAt) && ms - voicedAt <= 120 ? voicedMs + ms - voicedAt : 0;
      voicedAt = ms;
      if (voicedMs >= UNTRACKED_VOICE_MS) partial = true;
    }

    function apply(e) {
      if (e.v !== 1) return false;
      if (e.type === 'position') {
        const previous = tracking;
        const prevAyah = ayah;
        let changed = false;
        for (const w of e.withdrawn || []) {
          changed = heard.delete(key(w)) || changed;
          for (const [id, c] of candidates) if (key(c.location) === key(w)) candidates.delete(id);
        }
        if (e.relocated && key(e.relocated.from) !== key(e.relocated.to)) {
          changed = heard.size > 0 || changed;
          heard.clear();
          position = null;
          invalidateHints();
        }
        const best = e.observed?.[0];
        tracking = e.state;
        if (e.state === 'locked' && !e.hold && contains(best?.word)) {
          locked = true;
          if (!position || key(best.word) !== key(position)) {
            position = best.word;
            if (Number.isFinite(e.timeMs)) lastAdvanced = e.timeMs;
            voicedAt = -Infinity; voicedMs = 0;
          }
          ayah = best.word.ayah;
          const start = best.span?.start;
          if (contains(start) && start.ayah === ayah && start.word <= best.word.word) {
            for (let i = start.word; i <= best.word.word; i++) {
              const word = key({surah, ayah, word: i});
              if (!heard.has(word)) { heard.add(word); changed = true; }
            }
          } else if (!heard.has(key(best.word))) {
            heard.add(key(best.word)); changed = true;
          }
        } else {
          if (e.state === 'locked') tracking = e.hold ? 'ambiguous' : 'outside';
          if (previous === 'locked' || previous !== tracking) invalidateHints();
          // A real loss after earlier speech is independent of a word verdict.
          if (locked && (tracking === 'lost' || tracking === 'outside')) partial = true;
        }
        return changed || ayah !== prevAyah || previous !== tracking;
      }
      if (e.type !== 'checker' || !contains(e.location) || !Object.hasOwn(REVIEW, e.errorClass)) return false;
      if (e.state === 'resolved') { candidates.delete(e.id); return issues.delete(e.id); }
      if (e.state === 'confirmed') {
        candidates.delete(e.id);
        if (!(e.confidence >= MIN_CONFIDENCE)) return false;
        issues.set(e.id, e);
        return true;
      }
      const before = candidates.get(e.id);
      const stable = tracking === 'locked' && near(e.location) && Number.isFinite(e.timeMs);
      if (e.state === 'suspected' && stable && (e.errorClass === 'wrong_word' || e.errorClass === 'omitted_word') && e.confidence >= RETRY_CONFIDENCE) {
        const same = before && before.epoch === epoch && before.errorClass === e.errorClass && key(before.location) === key(e.location);
        candidates.set(e.id, { ...e, epoch, since: same ? before.since : e.timeMs });
      } else if (e.state === 'uncertain') {
        if (stable && before?.state === 'suspected' && before.epoch === epoch && before.errorClass === e.errorClass &&
            key(before.location) === key(e.location) && e.timeMs - before.since >= RETRY_STABILITY_MS && e.confidence >= RETRY_CONFIDENCE) {
          candidates.set(e.id, { ...e, epoch });
        } else { candidates.delete(e.id); }
        return issues.delete(e.id);
      } else { candidates.delete(e.id); }
      return false;
    }

    function status(a, i) {
      return heard.has(key({surah, ayah: a, word: i + 1})) ? 'followed' : '';
    }

    function results(engineMistakes) {
      const valid = new Map();
      for (const e of Array.isArray(engineMistakes) ? engineMistakes : []) {
        if (!issues.has(e.id)) continue;
        const w = e.location.word - 1;
        const a = e.location.ayah;
        const k = `${a}:${w}:${REVIEW[e.errorClass]}`;
        valid.set(k, { a, i: w, word: wordsAt(a)[w], status: REVIEW[e.errorClass], heard: e.observed || '' });
      }
      return [...valid.values()];
    }

    function review(mistakes, showHints) {
      const warned = new Set(mistakes.map((m) => m.a));
      const unresolved = [...candidates.values()].filter((c) => c.state === 'uncertain' && c.epoch === epoch && !warned.has(c.location.ayah));
      const incomplete = partial || unresolved.length > 0;
      return { locked, incomplete, retry: !locked || incomplete || mistakes.length === 0,
        ayahs: showHints && !partial && tracking === 'locked'
          ? [...new Set(unresolved.map((c) => c.location.ayah))].sort((a, b) => a - b).slice(0, 3) : [] };
    }

    return { apply, observeAudio, status, results, review, get ayah() { return ayah; }, get tracking() { return tracking; } };
  }
  return { create, MIN_CONFIDENCE };
}));
