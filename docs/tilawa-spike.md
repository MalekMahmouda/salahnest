# Tilawa recitation trial

This is a test branch, not a release. The home screen and Quran tab both have a **Quran recitation / تسميع القرآن بالصوت** shortcut. Normal mushaf reading and the separate optional Tajweed implementation are unchanged.

## Run the trial locally

Node 22.12 or newer: `npm ci`, then `npm run web`. From `dist-web`, run `python -m http.server 8911`, then open `http://localhost:8911/` in Chrome. Use localhost rather than a LAN IP so the browser can grant microphone permission. To run the desktop app, use `npm start`. Android developers with a configured Android SDK can use `npm run apk:debug`; the debug APK is signed differently from the production APK and will not update it in place.

1. On Home, tap **تسميع القرآن بالصوت**. Select a surah and starting ayah, then tap **ابدأ التسميع** and allow microphone access. The first session downloads the approximately 25 MB Lite model. No speech or telemetry leaves the device. The WASM runtime and matching Quran reference ship with the app.
2. Read Al-Fatiha normally, then repeat with a breath or a brief hesitation. Follow mode should advance and the review should show no clear mistakes. A hesitation, unreliably heard audio or simply stopping early shouldn't be stored as a mistake.
3. Try a longer passage in from-memory mode. Reveal one word, then intentionally skip a word or an ayah and continue. It should track forward when it has enough context; finish the session to see any high-confidence flags. Pause, correct yourself and continue in a separate session. Repeat in a quieter room if the model can't lock. Report any false flag with the surah, ayah, device, and what you remember reading. An unflagged mistake is preferable to a false warning.
4. After the first successful use, reopen the same app in airplane mode. On the web, allow the installed service worker to finish caching the app during the first online session. Repeat a short passage and check you can start and close another session.

This is word-level memorization feedback for Hafs, not a Tajweed grade. There is no 100% accuracy promise. The upstream model card reports false warnings even on clean audio and does not validate this app on your voice or on children's voices. Mistakes from this spike use a separate local history; the old history is neither displayed here nor erased.

## Credits and license

- [Tilawa (tilawa.dev)](https://tilawa.dev/) supplies the MIT-licensed engine and unmodified [v3 Lite weights](https://github.com/yazinsai/tilawa/blob/main/docs/model-card.md#v3-models) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- The unmodified packaged reference is derived from [Tanzil](https://tanzil.net/). Tilawa's MIT license and source notices are packaged beside its runtime.
