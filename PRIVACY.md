# SalahNest Privacy Policy

Last updated: November 30, 2026

SalahNest is a free, open-source prayer-times app for Android, Windows and the web, developed by Malek Mahmoud ([github.com/MalekMahmouda/salahnest](https://github.com/MalekMahmouda/salahnest)).

**The short version: SalahNest collects nothing. No account, no analytics, no ads, no tracking. Everything the app saves stays on your device.**

## What stays on your device

SalahNest stores your settings locally on your device only: your location coordinates, your chosen calculation method, adhan sound, reminders and display preferences. This data never leaves your device and is deleted when you uninstall the app.

## Location

Your location is used on your device to calculate prayer times and the Qibla direction. It is not sent to the developer.

In one fallback case, when the app's built-in data cannot provide prayer times for a date, the app requests them from the AlAdhan API (`api.aladhan.com`) using your coordinates. That request goes directly from your device to AlAdhan and is covered by AlAdhan's own terms and privacy notes at [aladhan.com](https://aladhan.com).

## Third-party content

When you play the adhan, Quran recitations or live radio, audio streams and fonts load from public servers such as `cdn.aladhan.com`, `mp3quran.net`, `cdn.islamic.network`, `verses.quran.foundation` and public radio stream hosts. Like any download, those servers see your device's IP address, but they receive none of your app data.

## Android permissions and why

- **Internet** - stream audio and fetch prayer times in the fallback case above.
- **Location (coarse and fine)** - calculate prayer times and Qibla on your device.
- **Exact alarms, foreground service, full-screen intent** - play the adhan and show prayer alerts on time, even when the app is closed.
- **Vibrate** - notification feedback.

## What SalahNest does not do

- No personal data collected, sold or shared.
- No analytics, advertising or tracking SDKs.
- No crash reporters.
- No accounts or sign-in.

## Open source

The complete source code is public at [github.com/MalekMahmouda/salahnest](https://github.com/MalekMahmouda/salahnest), so you can verify every claim in this policy.

## Changes

Any change to this policy will be committed to this file in the repository.

## Contact

Questions or concerns: open an issue at [github.com/MalekMahmouda/salahnest/issues](https://github.com/MalekMahmouda/salahnest/issues).
