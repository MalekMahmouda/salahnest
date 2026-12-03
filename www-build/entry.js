// esbuild entry: adhan lib + shared contract + mobile scheduler bridge.
import {
  Coordinates, CalculationMethod, PrayerTimes, SunnahTimes, Madhab, Prayer,
} from 'adhan';
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { LocalNotifications } from '@capacitor/local-notifications';
import { StatusBar, Style } from '@capacitor/status-bar';
import tzLookup from 'tz-lookup';
import './mobile-scheduler.js';

// Deps for js/platform.js offline computation (same lib + SAME contract file
// the desktop scheduler uses).
window.__ptAdhan = { Coordinates, CalculationMethod, PrayerTimes, SunnahTimes, Madhab, Prayer };

// Offline coordinate→IANA-timezone lookup — the same package the desktop
// uses, so GPS/manual locations resolve identically on every platform.
window.tzLookup = tzLookup;

if (Capacitor.isNativePlatform()) {
  // Reschedule notifications after resume: covers timezone/DST/date changes
  // that happened while the app was away (debounced + serialized inside the
  // scheduler). Boot rescheduling is native
  // (LocalNotificationRestoreReceiver in the plugin manifest).
  App.addListener('resume', () => { if (window.ptMobile) window.ptMobile.reschedule(); });

  // Foreground full-screen azan (v1.4.0): a prayer-time notification delivered
  // while the app is OPEN presents the SAME full-screen Azan screen the Test
  // Adhan button uses. localNotificationReceived only fires in the foreground;
  // when the app is backgrounded or the screen is locked, Android shows the
  // notification (with the channel's adhan sound) per platform rules — we do
  // not launch an activity over the lock screen. The adhan is distinguished
  // from a pre-alert by its body, never by title alone.
  const ADHAN_BODY = /It is time for|حان الآن/;
  const PRAYER_NAMES = ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];
  const prayerOf = (n) => String((n && n.title) || '').split(/[—–-]/)[0].trim();
  const showIfAdhan = (n) => {
    if (!window.ptAzanScreen || !n || !n.extra || n.extra.playAdhan !== true || !ADHAN_BODY.test(String(n.body || ''))) return;
    const p = prayerOf(n);
    if (PRAYER_NAMES.includes(p)) window.ptAzanScreen.show(p);
  };
  try {
    LocalNotifications.addListener('localNotificationReceived', showIfAdhan);
    // Tapping the notification brings the user back — present the screen too
    // (the channel already played the sound; never start a second source).
    LocalNotifications.addListener('localNotificationActionPerformed', (a) => showIfAdhan(a && a.notification));
  } catch (e) { /* older plugin / web */ }

  // v1.4.0: hardware Back closes overlays first (More sheet → location
  // modal → text-input modal), then walks page history; exiting the app is
  // the LAST resort, never the first effect of a back press.
  App.addListener('backButton', () => {
    const closers = [
      () => { const a = document.getElementById('azanOverlay'); if (a && a.classList.contains('open') && window.ptAzanScreen) { window.ptAzanScreen.hide(true); return true; } return false; },
      () => { const sh = document.getElementById('mMoreSheet'); if (sh && sh.classList.contains('open')) { sh.classList.remove('open'); return true; } return false; },
      () => { const m = document.getElementById('locOverlay'); if (m && m.classList.contains('open')) { m.classList.remove('open'); return true; } return false; },
      () => { const m = document.getElementById('txtModal'); if (m && m.classList.contains('open')) { m.classList.remove('open'); return true; } return false; },
      () => { if (window.history.length > 1) { window.history.back(); return true; } return false; },
    ];
    for (const close of closers) { try { if (close()) return; } catch (e) { /* try next */ } }
    App.exitApp();
  });

  // Status bar icon style; safe-area CSS keeps content clear of the cutout.
  window.ptStatusBar = function (dark) {
    try { StatusBar.setStyle({ style: dark ? Style.Dark : Style.Light }); } catch (e) { /* ignore */ }
  };
  // Live compass: the Android WebView exposes deviceorientation(absolute)
  // with true-north-referenced alpha (js/compass.js consumes it). A dedicated
  // native plugin can replace this later — see docs/TESTING.md.
}

// Background Quran / radio audio (Android): while any non-adhan <audio> or
// <video> element plays, run the native media foreground service so Android
// keeps playback going with the screen off or the app in the background.
if (Capacitor.isNativePlatform()) {
  try {
    const Bg = Capacitor.Plugins && Capacitor.Plugins.BgAudio;
    if (Bg && typeof Bg.start === 'function') {
      const SKIP = new Set(['adhanAudio', 'beepAudio']);
      const seen = new WeakSet();
      let current = null;
      const lang = () => (document.documentElement.lang || '').slice(0, 2);
      const labels = () => (lang() === 'ar'
        ? { pauseLabel: 'إيقاف مؤقت', playLabel: 'تشغيل', stopLabel: 'إيقاف' }
        : { pauseLabel: 'Pause', playLabel: 'Play', stopLabel: 'Stop' });
      const describe = (el) => {
        const ar = lang() === 'ar';
        if (el.id === 'radioAudio') return { title: ar ? 'إذاعة القرآن' : 'Quran radio', text: 'SalahNest' };
        return { title: ar ? 'القرآن الكريم' : 'Quran', text: 'SalahNest' };
      };
      const show = (el, playing) => {
        try { Bg.start({ ...describe(el), ...labels(), playing }); } catch (e) { /* ignore */ }
      };
      const attach = (el) => {
        if (seen.has(el) || SKIP.has(el.id)) return;
        seen.add(el);
        el.addEventListener('play', () => { current = el; show(el, true); });
        el.addEventListener('playing', () => { current = el; show(el, true); });
        el.addEventListener('pause', () => {
          if (current !== el) return;
          // ended fires pause first; a finished track hands over to the next
          // one via play(), which restarts the notification.
          show(el, false);
        });
        el.addEventListener('ended', () => { if (current === el) { current = null; try { Bg.stop(); } catch (e) { /* ignore */ } } });
      };
      const origPlay = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () { attach(this); return origPlay.apply(this, arguments); };
      Bg.addListener('action', (e) => {
        const el = current;
        if (!el) { try { Bg.stop(); } catch (x) { /* ignore */ } return; }
        if (e.action === 'pause') el.pause();
        else if (e.action === 'play') el.play().catch(() => {});
        else if (e.action === 'stop') { el.pause(); current = null; try { Bg.stop(); } catch (x) { /* ignore */ } }
      });
    }
  } catch (e) { /* plugin unavailable: keep default behavior */ }
}

// Offline surahs (Android): native download of Quran audio into app storage.
// js/pages.js uses window.ptOffline when present: a download button on each
// surah row, and local playback when the file exists.
if (Capacitor.isNativePlatform()) {
  try {
    const Off = Capacitor.Plugins && Capacitor.Plugins.OfflineAudio;
    if (Off && typeof Off.download === 'function') {
      const have = new Set();
      const busy = new Map(); // key -> percent (0-100)
      let dir = '';
      const listeners = new Set();
      const changed = () => { listeners.forEach((fn) => { try { fn(); } catch (e) { /* ignore */ } }); try { window.dispatchEvent(new Event('ptoffline-change')); } catch (e) { /* ignore */ } };
      const keyOf = (n, rec) => `${String(rec).replace(/[^A-Za-z0-9._-]/g, '_')}_${n}`;
      const refresh = () => Off.list().then((r) => {
        dir = r.dir || '';
        have.clear();
        (r.keys || []).forEach((k) => have.add(k));
        changed();
      }).catch(() => {});
      Off.addListener('progress', (p) => {
        if (!p || !busy.has(p.key)) return;
        busy.set(p.key, p.total > 0 ? Math.min(99, Math.round((p.loaded / p.total) * 100)) : 0);
        changed();
      });
      window.ptOffline = {
        onChange(fn) { listeners.add(fn); },
        state(n, rec) {
          const k = keyOf(n, rec);
          if (busy.has(k)) return { s: 'busy', pct: busy.get(k) };
          return { s: have.has(k) ? 'done' : 'none' };
        },
        localUrl(n, rec) {
          const k = keyOf(n, rec);
          if (!dir || !have.has(k)) return null;
          return Capacitor.convertFileSrc(`file://${dir}/${k}.mp3`);
        },
        async download(n, rec, url) {
          const k = keyOf(n, rec);
          if (busy.has(k)) return false;
          busy.set(k, 0); changed();
          try {
            await Off.download({ url, key: k });
            have.add(k);
            return true;
          } catch (e) {
            return false;
          } finally {
            busy.delete(k); changed();
          }
        },
        cancel(n, rec) { try { Off.cancel({ key: keyOf(n, rec) }); } catch (e) { /* ignore */ } },
        async remove(n, rec) {
          const k = keyOf(n, rec);
          try { await Off.remove({ key: k }); } catch (e) { /* ignore */ }
          have.delete(k); changed();
        },
      };
      refresh();
    }
  } catch (e) { /* plugin unavailable: streaming only */ }
}
