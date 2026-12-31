'use strict';

/* ══════════════════════════════════════════════════════════════════════
   north.js — the "Calm home" mode (v1.16)

   An optional home screen, switched on from Settings › Appearance. When it is
   off, nothing below runs and the original dashboard is untouched: the classic
   markup stays in the document and this layer only mirrors it.

   What it adds when on:
     · a sky that follows the day's prayers (data-sky on .nh)
     · a dot-matrix countdown that mirrors the app's own countdown element
     · the prayer dayline, week grid, Quran and Qibla cards
     · the existing tracker and today's-times list, moved into the new grid

   Everything reads the app's existing state (S, DB3, nextPrayerInfo), so the
   numbers stay the single source of truth: app.js keeps writing #heroCd /
   #mCd / #heroName, and this file only mirrors them.
   ══════════════════════════════════════════════════════════════════════ */

(function () {
  const $ = (id) => document.getElementById(id);
  const ar = () => (typeof S !== 'undefined' && S && S.lang === 'ar');

  const COPY = {
    en: {
      morning: 'Good morning.',
      afternoon: 'Good afternoon.',
      evening: 'Good evening.',
      line: 'Your day, <em>around the prayers.</em>',
      lineSub: 'One calm screen for salah, Quran and dhikr.',
      quran: 'Quran',
      week: 'This week',
      times: "Today's times",
      qibla: 'Qibla',
      streak: (n) => `${n}-day streak`,
      weekFoot: (n, m) => `<b>${n}</b> of ${m} prayers logged this week`,
      noRecord: 'Nothing logged yet this week',
      reading: (s, a) => `${s} · ayah ${a}`,
      startReading: 'Start reading',
      readStreak: (n) => `${n}-day reading streak`,
      openQuran: 'Open Quran',
      recite: 'Recite',
      face: (d) => `${d}° from north`,
      toKaaba: (km) => `${km.toLocaleString('en')} km to the Kaaba`,
    },
    ar: {
      morning: 'صباح الخير.',
      afternoon: 'مساء الخير.',
      evening: 'مساء الخير.',
      line: 'يومك، <em>حول الصلوات.</em>',
      lineSub: 'شاشة واحدة هادئة للصلاة والقرآن والذكر.',
      quran: 'القرآن',
      week: 'هذا الأسبوع',
      times: 'مواقيت اليوم',
      qibla: 'القبلة',
      streak: (n) => `${n} يوم متتالي`,
      weekFoot: (n, m) => `<b>${n}</b> من ${m} صلاة مسجلة هذا الأسبوع`,
      noRecord: 'لا يوجد تسجيل بعد هذا الأسبوع',
      reading: (s, a) => `${s} · الآية ${a}`,
      startReading: 'ابدأ القراءة',
      readStreak: (n) => `${n} يوم متتالٍ من القراءة`,
      openQuran: 'افتح المصحف',
      recite: 'تسميع',
      face: (d) => `${d}° من الشمال`,
      toKaaba: (km) => `${km.toLocaleString('ar-EG')} كم إلى الكعبة`,
    },
  };
  const C = () => COPY[ar() ? 'ar' : 'en'];

  /* ── mode on/off ──────────────────────────────────────────────── */
  const cfg = () => (typeof S !== 'undefined' && S && S.cfg) ? S.cfg : null;
  function enabled() {
    const c = cfg();
    if (c && typeof c.nhHome === 'boolean') return c.nhHome;
    try { return localStorage.getItem('nhMode') === '1'; } catch (e) { return false; }
  }
  function isOn() { return document.body.classList.contains('nh-on'); }

  /* The classic dashboard keeps owning the data; in calm mode its tracker and
     today's-times list are moved into the new grid and put back on exit. */
  let moved = null;
  function adopt() {
    if (moved) return;
    const times = $('prayerCards');
    const timesSlot = $('nhTimesSlot');
    const tracker = document.querySelector('#page-prayers .prayer-top .prayer-checkin');
    const trackerSlot = $('nhTrackerSlot');
    const mobileTracker = document.querySelector('#page-mhome .prayer-checkin');
    moved = { items: [] };
    const take = (el, into) => {
      if (!el || !into) return;
      moved.items.push({ el, parent: el.parentNode, next: el.nextSibling });
      into.appendChild(el);
    };
    take(times, timesSlot);
    take(tracker, trackerSlot);
    if (mobileTracker) mobileTracker.classList.add('nh-card');
    if (tracker) tracker.classList.add('nh-card-flush');
  }
  function restore() {
    if (!moved) return;
    for (const it of moved.items) {
      if (it.parent) it.parent.insertBefore(it.el, it.next && it.next.parentNode === it.parent ? it.next : null);
    }
    document.querySelectorAll('.nh-card-flush').forEach((el) => el.classList.remove('nh-card-flush'));
    const mt = document.querySelector('#page-mhome .prayer-checkin');
    if (mt) mt.classList.remove('nh-card');
    moved = null;
  }

  /* ── time helpers ─────────────────────────────────────────────── */
  function instantMap() {
    if (typeof S === 'undefined' || !S) return null;
    const I = S.todaySchedule && S.todaySchedule.instants;
    if (I && Number.isFinite(I.Fajr) && Number.isFinite(I.Isha)) return I;
    if (!S.times || typeof adjTime !== 'function') return null;
    const out = {};
    for (const k of ['Fajr', 'Sunrise', 'Dhuhr', 'Asr', 'Maghrib', 'Isha']) {
      if (S.times[k]) { const d = adjTime(k === 'Sunrise' ? 'Fajr' : k, S.times[k]); if (d) out[k] = +d; }
    }
    return Number.isFinite(out.Fajr) && Number.isFinite(out.Isha) ? out : null;
  }

  function hourNow() {
    try {
      if (typeof zonedNowHM === 'function') { const hm = zonedNowHM(); if (hm && Number.isFinite(hm.h)) return hm.h; }
    } catch (e) { /* fall through */ }
    return new Date().getHours();
  }

  function clock(ms) {
    if (!Number.isFinite(ms)) return '—';
    try { if (typeof fmtAtLoc === 'function') return fmtAtLoc(new Date(ms)); } catch (e) { /* fall through */ }
    return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  /* ── the sky ──────────────────────────────────────────────────── */
  function skyOf(now, I) {
    if (!I) return hourNow() >= 6 && hourNow() < 18 ? 'midday' : 'night';
    const { Fajr, Sunrise, Dhuhr, Asr, Maghrib, Isha } = I;
    if (now < Fajr) return 'night';
    if (Sunrise && now < Sunrise) return 'dawn';
    if (now < Dhuhr) return 'morning';
    if (now < Asr) return 'midday';
    if (now < Maghrib) return 'golden';
    if (now < Isha) return 'dusk';
    return 'night';
  }
  function paintSky() {
    const I = instantMap();
    const phase = skyOf(Date.now(), I);
    document.querySelectorAll('.nh').forEach((el) => {
      if (el.dataset.sky !== phase) el.dataset.sky = phase;
    });
    blendSky(I);
    paintOrb(I);
  }

  /* ── the sky, between the phases ─────────────────────────────────
     The six phases above are the moods; a mood that snaps every ninety
     minutes is not the sky moving with the prayer times. So the palettes
     are read once from the CSS phase rules (the CSS stays the source of
     truth, and each look keeps its own ink and accent) and then blended between
     anchors taken from the city's own times: Fajr, sunrise, Dhuhr,
     Maghrib and Isha. Every slow tick repaints the hero with the colour
     of the minute it is, not the colour of the block it is in. */
  const VARIANTS = ['noir', 'oasis', 'plum'];
  const PHASES = ['night', 'dawn', 'morning', 'midday', 'golden', 'dusk'];
  let PAL = null;

  function parseColor(str) {
    const v = String(str || '').trim();
    if (!v) return null;
    const m = v.match(/^rgba?\(([^)]+)\)$/);
    if (m) {
      const n = m[1].split(/[\s,\/]+/).filter(Boolean).map(Number);
      if (n.length >= 3) return [n[0], n[1], n[2], n.length > 3 ? n[3] : 1];
    }
    const h = v.match(/^#([0-9a-f]{3,8})$/i);
    if (h) {
      const x = h[1];
      const g = x.length <= 4 ? x.split('').map((c) => c + c) : [x.slice(0, 2), x.slice(2, 4), x.slice(4, 6), x.slice(6, 8) || 'ff'];
      return [parseInt(g[0], 16), parseInt(g[1], 16), parseInt(g[2], 16), g[3] ? parseInt(g[3], 16) / 255 : 1];
    }
    return null;
  }

  function readPalettes() {
    const host = document.querySelector('.nh');
    if (!host) return null;
    const probe = document.createElement('div');
    probe.className = 'nh';
    probe.setAttribute('aria-hidden', 'true');
    probe.style.cssText = 'position:absolute;left:-9999px;top:0;width:0;height:0;overflow:hidden;pointer-events:none';
    document.body.appendChild(probe);
    const out = {};
    for (const v of VARIANTS) {
      probe.dataset.variant = v;
      out[v] = {};
      for (const p of PHASES) {
        probe.dataset.sky = p;
        const cs = getComputedStyle(probe);
        out[v][p] = {
          s1: parseColor(cs.getPropertyValue('--sky-1')),
          s2: parseColor(cs.getPropertyValue('--sky-2')),
          s3: parseColor(cs.getPropertyValue('--sky-3')),
          glow: parseColor(cs.getPropertyValue('--sky-glow')),
          stars: parseFloat(cs.getPropertyValue('--sky-stars')) || 0,
        };
      }
    }
    probe.remove();
    return out;
  }

  const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const rgb = (c) => `rgb(${Math.round(c[0])} ${Math.round(c[1])} ${Math.round(c[2])})`;
  const rgba = (c, a) => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${a.toFixed(3)})`;
  const smooth = (t) => t * t * (3 - 2 * t);

  /* Anchors, in milliseconds, for the day around now. Each one names the
     phase the sky is at that moment; between two of them we blend. */
  function skyAnchors(I, now) {
    const day = new Date(now);
    day.setHours(0, 0, 0, 0);
    const t0 = +day;
    const t1 = t0 + 864e5;
    const min = 60e3;
    const A = [{ t: t0, k: 'night' }];
    if (I) {
      const sunrise = Number.isFinite(I.Sunrise) ? I.Sunrise : I.Fajr + 75 * min;
      const isha = Number.isFinite(I.Isha) ? I.Isha : I.Maghrib + 80 * min;
      A.push({ t: I.Fajr - 35 * min, k: 'night' });
      A.push({ t: I.Fajr + 4 * min, k: 'dawn' });
      A.push({ t: sunrise + 12 * min, k: 'morning' });
      A.push({ t: I.Dhuhr, k: 'midday' });
      A.push({ t: I.Maghrib - 55 * min, k: 'golden' });
      A.push({ t: I.Maghrib + 10 * min, k: 'dusk' });
      A.push({ t: isha + 30 * min, k: 'night' });
    }
    A.push({ t: t1, k: 'night' });
    A.sort((a, b) => a.t - b.t);
    return A;
  }

  function paletteAt(variant, I, now) {
    if (!PAL) PAL = readPalettes();
    if (!PAL || !PAL[variant]) return null;
    const A = skyAnchors(I, now);
    let i = 0;
    while (i < A.length - 1 && now > A[i + 1].t) i++;
    const a = A[i], b = A[Math.min(i + 1, A.length - 1)];
    const span = b.t - a.t;
    const t = span > 0 ? smooth(Math.max(0, Math.min(1, (now - a.t) / span))) : 0;
    const pa = PAL[variant][a.k], pb = PAL[variant][b.k];
    if (!pa || !pb) return null;
    const out = {};
    for (const key of ['s1', 's2', 's3']) {
      if (!pa[key] || !pb[key]) continue;
      out[key] = rgb(mixc(pa[key], pb[key], t));
    }
    if (pa.glow && pb.glow) out.glow = rgba(mixc(pa.glow, pb.glow, t), pa.glow[3] + (pb.glow[3] - pa.glow[3]) * t);
    out.stars = (pa.stars + (pb.stars - pa.stars) * t).toFixed(2);
    return out;
  }

  function blendSky(I) {
    if (!I) return;              // no timetable yet: keep the CSS phase
    const now = Date.now();
    document.querySelectorAll('.nh').forEach((el) => {
      const v = el.dataset.variant && VARIANTS.includes(el.dataset.variant) ? el.dataset.variant : 'noir';
      const pal = paletteAt(v, I, now);
      if (!pal) return;
      if (pal.s1) el.style.setProperty('--sky-1', pal.s1);
      if (pal.s2) el.style.setProperty('--sky-2', pal.s2);
      if (pal.s3) el.style.setProperty('--sky-3', pal.s3);
      if (pal.glow) el.style.setProperty('--sky-glow', pal.glow);
      el.style.setProperty('--sky-stars', pal.stars);
    });
  }

  /* ── the sun and the moon ────────────────────────────────────────
     One disc that walks the arc of the day: the sun from sunrise to
     Maghrib, the moon from Isha round to Fajr. It sits behind the type,
     so the hero reads the way the reference does without covering a word. */
  function orbPhase(I, now) {
    if (!I) return null;
    const sunrise = Number.isFinite(I.Sunrise) ? I.Sunrise : I.Fajr + 75 * 60e3;
    const isha = Number.isFinite(I.Isha) ? I.Isha : I.Maghrib + 80 * 60e3;
    const clamp01 = (v) => Math.max(0, Math.min(1, v));
    if (now >= sunrise && now < I.Maghrib) return { kind: 'sun', p: clamp01((now - sunrise) / (I.Maghrib - sunrise)) };
    // The night arc runs Isha -> next Fajr; before dawn it is the same length,
    // measured back from today's Fajr, so the moon keeps a steady pace.
    const nightLen = Math.max(1, (I.Fajr + 864e5) - isha);
    if (now >= I.Maghrib) return { kind: 'moon', p: clamp01((now - isha) / nightLen) };
    if (now < I.Fajr) return { kind: 'moon', p: clamp01(1 - (I.Fajr - now) / nightLen) };
    return { kind: 'moon', p: 1 };   // Fajr -> sunrise: the moon is setting
  }

  function paintOrb(I) {
    const now = Date.now();
    const ph = orbPhase(I, now);
    document.querySelectorAll('.nh-hero').forEach((hero) => {
      let orb = hero.querySelector('.nh-orb');
      let arc = hero.querySelector('.nh-orb-arc');
      if (!arc) {
        arc = document.createElement('div');
        arc.className = 'nh-orb-arc';
        arc.setAttribute('aria-hidden', 'true');
        hero.insertBefore(arc, hero.firstChild);
      }
      if (!orb) {
        orb = document.createElement('div');
        orb.className = 'nh-orb';
        orb.setAttribute('aria-hidden', 'true');
        hero.insertBefore(orb, hero.firstChild);
      }
      if (!ph) { orb.hidden = true; arc.hidden = true; return; }
      orb.hidden = false;
      arc.hidden = false;
      const p = Math.max(0, Math.min(1, ph.p));
      const rtl = document.documentElement.dir === 'rtl' || document.body.dir === 'rtl';
      // The disc keeps to the upper band: it reads as sky above the type,
      // and it never lands on the countdown or the prayer name.
      const x = rtl ? 90 - 80 * p : 10 + 80 * p;
      // A pixel band, not a percentage: the hero grows with the greeting, and
      // the disc has to stay in the sky strip above the type either way.
      const y = 78 - 46 * Math.sin(Math.PI * p);
      orb.style.top = y.toFixed(1) + 'px';
      orb.style.left = x.toFixed(2) + '%';
      orb.classList.toggle('sun', ph.kind === 'sun');
      orb.classList.toggle('moon', ph.kind === 'moon');
    });
  }

  /* ── dot-matrix digits ────────────────────────────────────────── */
  const GLYPH = {
    0: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
    1: ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
    2: ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
    3: ['11111', '00010', '00100', '00010', '00001', '10001', '01110'],
    4: ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
    5: ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
    6: ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
    7: ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
    8: ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
    9: ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
    '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  };
  function ledMarkup(text) {
    return [...text].map((ch) => {
      if (ch === ':') return '<span class="nh-led-sep"><i></i><i></i></span>';
      const g = GLYPH[ch];
      if (!g) return '';
      return '<span class="nh-led-ch">' + g.join('').split('')
        .map((b) => `<i class="${b === '1' ? 'on' : ''}"></i>`).join('') + '</span>';
    }).join('');
  }
  /* The dot grid is built from a fixed --u, so on a narrow phone the row used
     to run past the hero and the last digit was cut off. Measure what the row
     needs in --u units and shrink the dots to whatever width is available. */
  function baseUnit(el) {
    const inline = el.style.getPropertyValue('--u');
    if (inline) el.style.removeProperty('--u');
    const v = parseFloat(getComputedStyle(el).getPropertyValue('--u'));
    return Number.isFinite(v) && v > 0 ? v : 6;
  }
  function fitLed(el) {
    if (!el || !el.children.length) return;
    const n = el.children.length;
    let digits = 0, seps = 0;
    for (const ch of el.children) { if (ch.classList.contains('nh-led-sep')) seps++; else digits++; }
    // one glyph = 5 columns + 4 inner gaps of .62u; a separator is .5u; outer gap 2.2u
    const units = digits * (5 + 4 * 0.62) + seps * 0.5 + Math.max(0, n - 1) * 2.2;
    const avail = el.clientWidth || (el.parentElement ? el.parentElement.clientWidth : 0);
    if (!units || !avail) return;
    const key = avail + ':' + units;      // same box, same digits: nothing to do
    if (el.dataset.fit === key) return;
    el.dataset.fit = key;
    const u = Math.min(baseUnit(el), avail / units);
    el.style.setProperty('--u', Math.max(2.4, u).toFixed(2) + 'px');
  }
  function mirrorLed(srcId, dstId) {
    const src = $(srcId), dst = $(dstId);
    if (!src || !dst) return;
    const txt = (src.textContent || '').trim();
    if (!/^[\d:]{4,8}$/.test(txt) || txt === dst.dataset.v) return;
    dst.dataset.v = txt;
    dst.innerHTML = ledMarkup(txt);
    fitLed(dst);
  }
  function mirrorText(srcId, dstId) {
    const src = $(srcId), dst = $(dstId);
    if (!src || !dst) return;
    const txt = (src.textContent || '').trim();
    if (txt && txt !== '—' && dst.textContent !== txt) dst.textContent = txt;
  }

  /* ── the interval line under the countdown ────────────────────── */
  const DAY_PRAYERS = ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];
  const pName = (p) => (ar() && typeof AR_PRAYER !== 'undefined' && AR_PRAYER[p]) ? AR_PRAYER[p] : p;

  function paintInterval() {
    const I = instantMap();
    const now = Date.now();
    const pts = DAY_PRAYERS.filter((p) => I && Number.isFinite(I[p])).map((p) => ({ p, at: I[p] }));
    if (!pts.length) return;
    let from = null, to = null;
    for (const pt of pts) { if (pt.at <= now) from = pt; else { to = pt; break; } }
    if (!to) { from = pts[pts.length - 1]; to = { p: 'Fajr', at: pts[0].at + 864e5 }; }
    if (!from) { from = { p: 'Isha', at: pts[pts.length - 1].at - 864e5 }; to = pts[0]; }
    const span = to.at - from.at;
    const pct = span > 0 ? Math.max(0, Math.min(100, ((now - from.at) / span) * 100)) : 0;
    for (const id of ['nhProg', 'nhMProg']) { const el = $(id); if (el) el.style.width = pct.toFixed(2) + '%'; }
    const label = `${pName(from.p)} → ${pName(to.p)}`;
    for (const id of ['nhIntLbl', 'nhMIntLbl']) { const el = $(id); if (el && el.textContent !== label) el.textContent = label; }
  }

  /* ── the dayline ──────────────────────────────────────────────── */
  function paintDayline(host) {
    if (!host) return;
    const I = instantMap();
    if (!I) return;
    const start = I.Fajr, end = I.Isha;
    if (!(end > start)) return;
    const pct = (ms) => Math.max(0, Math.min(100, ((ms - start) / (end - start)) * 100));
    const now = Date.now();
    const info = typeof nextPrayerInfo === 'function' ? nextPrayerInfo() : null;
    const nextName = info && info.next ? info.next.prayer : '';
    const marks = DAY_PRAYERS.map((p) => {
      const at = I[p];
      if (!Number.isFinite(at)) return '';
      const cls = at < now ? 'past' : (p === nextName ? 'next' : '');
      return `<span class="m ${cls}" style="left:${pct(at).toFixed(2)}%"></span>`;
    }).join('');
    const nowPct = pct(now);
    // Every marker stays; labels are printed for every prayer and then thinned
    // out by their real measured width, so Arabic and English both fit a phone.
    const rows = DAY_PRAYERS.filter((p) => Number.isFinite(I[p])).map((p) => ({ p, left: pct(I[p]) }));
    const labels = rows.map((row) => {
      const left = row.left;
      const anchor = left < 8 ? 'left:0;transform:none' : left > 92 ? 'right:0;left:auto;transform:none' : `left:${left.toFixed(2)}%`;
      const isNext = row.p === nextName ? ' data-next="1"' : '';
      return `<span${isNext} style="${anchor}"><b>${pName(row.p)}</b><i>${clock(I[row.p])}</i></span>`;
    }).join('');
    host.innerHTML = `<div class="nh-line">${marks}<span class="now" style="left:${nowPct.toFixed(2)}%"></span></div>
      <div class="nh-labels">${labels}</div>`;
    thinLabels(host.querySelector('.nh-labels'));
  }

  /* Prayer names under the dayline. The five of them do not fit one row on a
     phone, so the row keeps its two ends and the next prayer, then adds any
     middle name that still has room by its real measured width. */
  function thinLabels(box) {
    if (!box || !box.clientWidth) return;   // hidden page: nothing to measure
    const spans = [...box.children];
    if (!spans.length) return;
    spans.forEach((s) => { s.style.visibility = ''; });
    const origin = box.getBoundingClientRect().left;
    const gap = 6;
    const edges = spans.map((s) => {
      const r = s.getBoundingClientRect();
      return { l: r.left - origin, r: r.right - origin };
    });
    const hits = (a, b) => !(edges[b].l - edges[a].r >= gap || edges[a].l - edges[b].r >= gap);
    const keep = new Set();
    const fits = (i) => [...keep].every((k) => !hits(i, k));
    const last = spans.length - 1;
    const add = (i) => { if (i >= 0 && fits(i)) keep.add(i); };
    add(0); add(last);
    const nextIdx = spans.findIndex((s) => s.dataset.next === '1');
    if (nextIdx > 0) add(nextIdx);
    for (let i = 1; i < last; i++) add(i);
    spans.forEach((s, i) => { s.style.visibility = keep.has(i) ? '' : 'hidden'; });
  }

  /* ── week grid (real prayer record) ───────────────────────────── */
  const i0 = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  function paintWeek() {
    const host = $('nhWeek');
    if (!host || typeof DB3 === 'undefined' || typeof Store3 === 'undefined') return;
    const dow = ar() ? ['ح', 'ن', 'ث', 'ر', 'خ', 'ج', 'س'] : ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
    const prayers = ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];
    const key = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const days = [];
    for (let i = 6; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); days.push(d); }
    let done = 0, total = 0;
    const cols = days.map((d) => {
      const rec = Store3.historyGet(DB3, key(d)) || {};
      const cells = prayers.map((p) => {
        const s = rec[p] || '';
        if (s === 'done') done++;
        if (s) total++;
        return `<i data-s="${s}"></i>`;
      }).join('');
      const today = i0(d) === i0(new Date()) ? ' today' : '';
      return `<div class="nh-wd${today}"><div class="dow">${dow[d.getDay()]}</div><div class="col">${cells}</div></div>`;
    }).join('');
    host.innerHTML = `<div class="nh-week">${cols}</div>
      <div class="nh-week-foot"><span>${total ? C().weekFoot(done, 35) : C().noRecord}</span><span>${C().streak(Store3.fullPrayerStreak(DB3, key(new Date())))}</span></div>`;
  }

  /* ── Quran card ───────────────────────────────────────────────── */
  function paintQuran() {
    const host = $('nhQuran');
    if (!host || typeof DB3 === 'undefined') return;
    const p = DB3.prefs || {};
    const s = p.lastSurah ? (typeof SURAHS !== 'undefined' ? SURAHS[p.lastSurah - 1] : null) : null;
    const ayah = p.lastAyah || 1;
    const readDays = Array.isArray(p.readDays) ? p.readDays : [];
    const key = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const last7 = [];
    for (let i = 6; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); last7.push(readDays.includes(key(d))); }
    const pct = Math.round((last7.filter(Boolean).length / 7) * 100);
    let streak = 0;
    { const d = new Date(); if (!readDays.includes(key(d))) d.setDate(d.getDate() - 1);
      while (readDays.includes(key(d))) { streak++; d.setDate(d.getDate() - 1); } }
    host.innerHTML = `
      <div class="nh-q">
        <div class="nh-q-surah">
          <span class="n">${s ? (ar() ? s.ar : s.en) : (ar() ? 'المصحف' : 'The Quran')}</span>
          ${s ? `<span class="a">${s.ar}</span>` : ''}
        </div>
        <div class="nh-q-meta">${s ? C().reading(ar() ? s.ar : s.en, ayah) : C().startReading}${streak ? ' · ' + C().readStreak(streak) : ''}</div>
        <div class="nh-q-bar" aria-hidden="true"><i style="width:${pct}%"></i></div>
        <div class="nh-q-actions">
          <button class="nh-btn primary" type="button" id="nhQOpen">${C().openQuran}</button>
          <button class="nh-btn" type="button" id="nhQRecite">${C().recite}</button>
        </div>
      </div>`;
    const open = $('nhQOpen');
    if (open) open.onclick = () => {
      if (typeof gotoPage === 'function') gotoPage('quran');
      if (typeof window.quranOpenReader === 'function') window.quranOpenReader(p.lastSurah || 1, ayah);
    };
    const rec = $('nhQRecite');
    if (rec) rec.onclick = () => {
      const b = document.querySelector('[data-recitation-open]');
      if (b) b.click(); else if (typeof gotoPage === 'function') gotoPage('quran');
    };
  }

  /* ── Qibla card ───────────────────────────────────────────────── */
  function paintQibla() {
    const host = $('nhQibla');
    if (!host || typeof qiblaBearing !== 'function') return;
    const deg = Math.round(qiblaBearing());
    const km = typeof distToKaaba === 'function' ? Math.round(distToKaaba()) : null;
    host.innerHTML = `
      <div class="nh-qibla">
        <div class="nh-compass" aria-hidden="true">
          <span class="n">N</span>
          <span class="kaaba"></span>
          <span class="needle" style="transform:translate(-50%,-100%) rotate(${deg}deg)"></span>
        </div>
        <div class="nh-qibla-txt">
          <div class="deg">${deg}°</div>
          <div class="sub">${C().face(deg)}${km != null ? '<br>' + C().toKaaba(km) : ''}</div>
        </div>
      </div>`;
  }

  /* ── greeting + card labels ───────────────────────────────────── */
  function paintGreeting() {
    const h = hourNow();
    const c = C();
    const greet = h < 12 ? c.morning : h < 17 ? c.afternoon : c.evening;
    const lang = (typeof S !== 'undefined' && S) ? S.lang : 'en';
    const g = $('nhGreet');
    if (g && g.dataset.k !== lang + h) {
      g.dataset.k = lang + h;
      g.innerHTML = `${greet}<br>${c.line}<small>${c.lineSub}</small>`;
    }
    const gm = $('nhGreetM');
    if (gm && gm.dataset.k !== lang + h) {
      gm.dataset.k = lang + h;
      gm.innerHTML = `${greet}<br>${c.line}`;
    }
    document.querySelectorAll('[data-nh-label]').forEach((el) => {
      const v = c[el.dataset.nhLabel];
      if (v && el.textContent !== v) el.textContent = v;
    });
    const tags = ar()
      ? { reading: 'قراءة', direction: 'اتجاه', record: 'سجل الصلوات' }
      : { reading: 'READING', direction: 'DIRECTION', record: 'PRAYER RECORD' };
    document.querySelectorAll('[data-nh-tag]').forEach((el) => {
      const v = tags[el.dataset.nhTag];
      if (v && el.textContent !== v) el.textContent = v;
    });
    const home = !!document.querySelector('#page-prayers.active, #page-mhome.active');
    if (document.body.classList.contains('nh-home') !== home) document.body.classList.toggle('nh-home', home);
  }

  /* ── look variants ────────────────────────────────────────────── */
  function variant() {
    const c = cfg();
    if (c && VARIANTS.includes(c.nhVariant)) return c.nhVariant;
    try { const v = localStorage.getItem('nhv'); if (VARIANTS.includes(v)) return v; } catch (e) { /* private mode */ }
    return 'noir';
  }
  function setVariant(v) {
    const pick = VARIANTS.includes(v) ? v : 'noir';
    const c = cfg();
    if (c) { c.nhVariant = pick; try { if (typeof saveCfg === 'function') saveCfg(); } catch (e) { /* ignore */ } }
    try { localStorage.setItem('nhv', pick); } catch (e) { /* private mode */ }
    applyVariant(pick);
  }
  function applyVariant(v) {
    const pick = VARIANTS.includes(v) ? v : 'noir';
    document.querySelectorAll('.nh').forEach((el) => { el.dataset.variant = pick; });
    document.querySelectorAll('.nh-v').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.nhVariant === pick)));
    const sel = $('setNhLook');
    if (sel && sel.value !== pick) sel.value = pick;
  }
  function wireVariants() {
    applyVariant(variant());
    document.querySelectorAll('.nh-v').forEach((b) => { b.onclick = () => setVariant(b.dataset.nhVariant); });
    const sel = $('setNhLook');
    if (sel) sel.onchange = () => setVariant(sel.value);
  }

  /* ── apply / sync ─────────────────────────────────────────────── */
  function syncSwitch() {
    const tg = $('tgNhHome');
    if (!tg) return;
    const on = isOn();
    tg.classList.toggle('on', on);
    tg.setAttribute('aria-checked', String(on));
  }
  function apply(on) {
    const want = on === undefined ? enabled() : !!on;
    if (want) adopt(); else restore();
    document.body.classList.toggle('nh-on', want);
    if (want) {
      paintSky();
      paintDayline($('nhDayline'));
      paintDayline($('nhMDayline'));
      paintInterval();
      paintWeek(); paintQuran(); paintQibla(); paintGreeting();
    }
    syncSwitch();
  }
  function setEnabled(on) {
    const c = cfg();
    if (c) { c.nhHome = !!on; try { if (typeof saveCfg === 'function') saveCfg(); } catch (e) { /* ignore */ } }
    try { localStorage.setItem('nhMode', on ? '1' : '0'); } catch (e) { /* private mode */ }
    apply(!!on);
  }

  /* ── clock ────────────────────────────────────────────────────── */
  function frame() {
    if (!isOn()) return;
    // the home can become visible after the digits were built (page switch,
    // rotation, font swap): refit whenever the row is wider than its box.
    const fitIfNeeded = (id) => {
      const el = $(id);
      if (el && el.children.length && el.clientWidth && el.scrollWidth > el.clientWidth + 1) fitLed(el);
    };
    fitIfNeeded('nhLed'); fitIfNeeded('nhMLed');
    mirrorLed('heroCd', 'nhLed');
    mirrorLed('mCd', 'nhMLed');
    mirrorText('heroNextLbl', 'nhNextLbl');
    mirrorText('heroTime', 'nhTime');
    mirrorText('heroName', 'nhName');
    mirrorText('heroLocName', 'nhLocName');
    mirrorText('heroGreg', 'nhGreg');
    mirrorText('heroHijri', 'nhHijri');
    mirrorText('mNextLbl', 'nhMNextLbl');
    mirrorText('mTime', 'nhMTime');
    mirrorText('mName', 'nhMName');
    mirrorText('mLocName', 'nhMLocName');
    mirrorText('mHijri', 'nhMHijri');
    const iq = $('heroIqama'), nhIq = $('nhIqama');
    if (iq && nhIq) { nhIq.hidden = iq.hidden; if (!iq.hidden && nhIq.textContent !== iq.textContent) nhIq.textContent = iq.textContent; }
    const miq = $('mIqama'), nhMiq = $('nhMIqama');
    if (miq && nhMiq) { nhMiq.hidden = miq.hidden; if (!miq.hidden && nhMiq.textContent !== miq.textContent) nhMiq.textContent = miq.textContent; }
    paintInterval();
  }
  let slowN = 0;
  function slow() {
    if (!isOn()) return;
    paintSky();
    paintDayline($('nhDayline'));
    paintDayline($('nhMDayline'));
    paintGreeting();
    if (slowN++ % 3 === 0) { paintWeek(); paintQuran(); paintQibla(); }
  }

  function boot() {
    wireVariants();
    apply();
    const loc = $('nhLoc'), mLoc = $('nhMLoc');
    if (loc) loc.onclick = () => { const b = $('heroLoc'); if (b) b.click(); };
    if (mLoc) mLoc.onclick = () => { const b = $('mLocChip'); if (b) b.click(); };
    frame(); slow();
    setInterval(frame, 500);
    setInterval(slow, 15000);
    let refitT = 0;
    const refit = () => {
      clearTimeout(refitT);
      refitT = setTimeout(() => {
        if (!isOn()) return;
        fitLed($('nhLed')); fitLed($('nhMLed'));
        paintDayline($('nhDayline')); paintDayline($('nhMDayline'));
      }, 120);
    };
    window.addEventListener('resize', refit);
    window.addEventListener('orientationchange', refit);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { frame(); slow(); } });
    // The app repaints the dashboard on its own schedule; keep the derived
    // cards in step when the location or the timetable changes.
    if (typeof window.renderAll === 'function' && !window.renderAll.__nhWrapped) {
      const original = window.renderAll;
      const wrapped = function () { const r = original.apply(this, arguments); setTimeout(slow, 60); return r; };
      wrapped.__nhWrapped = true;
      window.renderAll = wrapped;
    }
  }

  window.PTNorth = { apply, setEnabled, isOn, variant, setVariant };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
