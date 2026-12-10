/* Convert the versioned Tilawa event API into conservative recitation UI state. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PTTilawaFeedback = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  // Tilawa's declared-session default is 0.6. Prefer no feedback to lower
  // confidence corrections; this is a spike policy, not an accuracy claim.
  const MIN_CONFIDENCE = 0.8;
  const REVIEW = Object.freeze({ wrong_word: 'wrong', omitted_word: 'missed', skipped_passage: 'missed', added_word: 'added' });
  const key = (loc) => `${loc.surah}:${loc.ayah}:${loc.word}`;

  function create(surah, fromAyah, toAyah, wordsAt) {
    const heard = new Set();
    const issues = new Map();
    let ayah = fromAyah;
    let tracking = 'acquiring';
    const contains = (r) => r && r.surah === surah && r.ayah >= fromAyah && r.ayah <= toAyah &&
      Number.isInteger(r.word) && r.word >= 1 && r.word <= wordsAt(r.ayah).length;

    function apply(e) {
      if (e.v !== 1) return false;
      if (e.type === 'position') {
        const previous = tracking;
        const prevAyah = ayah;
        tracking = e.state;
        let changed = false;
        for (const w of e.withdrawn || []) changed = heard.delete(key(w)) || changed;
        if (e.relocated && key(e.relocated.from) !== key(e.relocated.to)) {
          // Re-evaluate the displayed hypothesis instead of carrying its color
          // forward when a similar passage turns out to be a different one.
          changed = heard.size > 0 || changed;
          heard.clear();
        }
        const best = e.observed?.[0];
        if (e.state === 'locked' && !e.hold && contains(best?.word)) {
          ayah = best.word.ayah;
          const start = best.span?.start;
          if (contains(start) && start.ayah === ayah && start.word <= best.word.word) {
            for (let i = start.word; i <= best.word.word; i++) {
              const word = key({surah, ayah, word: i});
              if (!heard.has(word)) { heard.add(word); changed = true; }
            }
          } else if (!heard.has(key(best.word))) {
            // Do not infer that intermediate verses were read on a jump.
            heard.add(key(best.word)); changed = true;
          }
        } else if (e.state === 'locked') {
          tracking = e.hold ? 'ambiguous' : 'outside';
        }
        return changed || ayah !== prevAyah || previous !== tracking;
      }
      if (e.type !== 'checker' || !contains(e.location)) return false;
      if (e.state === 'resolved' || e.state === 'uncertain') return issues.delete(e.id);
      // Even a "due" suspicion can be reversed. Never paint, vibrate or store it.
      if (e.state !== 'confirmed' || !Object.hasOwn(REVIEW, e.errorClass) || !(e.confidence >= MIN_CONFIDENCE)) return false;
      issues.set(e.id, e);
      return true;
    }

    function status(a, i) {
      const loc = key({surah, ayah: a, word: i + 1});
      if (heard.has(loc)) return 'ok';
      return '';
    }

    function results(engineMistakes) {
      // The engine's terminal list is the source of truth after the audio is
      // drained. Never persist hunches, partial readings or de-anchored items.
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

    return { apply, status, results, get ayah() { return ayah; }, get tracking() { return tracking; } };
  }
  return { create, MIN_CONFIDENCE };
}));
