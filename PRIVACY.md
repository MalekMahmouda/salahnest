# SalahNest Privacy Policy

Last updated: December 11, 2026

SalahNest is a free, open-source prayer-times app for Android, Windows and the web, developed by Malek Mahmoud ([github.com/MalekMahmouda/salahnest](https://github.com/MalekMahmouda/salahnest)).

**No account, no analytics, no ads, and no tracking.** The app stores your settings locally. Some features connect directly to outside services, including location lookups, prayer-time fallback, content and model downloads, and update checks. If you submit the optional web contact form, its contents are sent to the developer through Formspree.

## What stays on your device

SalahNest stores your settings locally on your device only: your location coordinates, your chosen calculation method, adhan sound, reminders and display preferences. Your saved settings are not synced to the developer. Location lookups are described below.

## Location

Your location is used on your device to calculate prayer times and the Qibla direction. It is not sent to the developer.

When you search for a city, the city name you type is sent to the AlAdhan API (`api.aladhan.com`) — with OpenStreetMap Nominatim (`nominatim.openstreetmap.org`) as a fallback — to look up that city's coordinates. To label your current position with a friendly city name, your rounded coordinates are sent to Nominatim for reverse geocoding; the app works without this if it is unavailable.

In one fallback case, when the app's built-in data cannot provide prayer times for a date, the app requests them from the AlAdhan API (`api.aladhan.com`) using your coordinates. That request goes directly from your device to AlAdhan and is covered by AlAdhan's own terms and privacy notes at [aladhan.com](https://aladhan.com).

## Contact form (web version)

The contact form in the web app is optional. If you fill it in and press send, your name, email address, topic and message are sent through [Formspree](https://formspree.io) so the developer can reply to you. See [Formspree's privacy policy](https://formspree.io/legal/privacy-policy/) for how it handles submissions. Nothing is sent unless you submit the form yourself, and every other part of the app works without it.

## Third-party content

When you play the adhan, Quran recitations or live radio, audio streams and fonts load from public servers such as `cdn.aladhan.com`, `mp3quran.net`, `cdn.islamic.network`, `verses.quran.foundation` and public radio stream hosts. Like any download, those servers see your device's IP address, but they receive none of your app data.

## Recitation and app updates

The first time you use voice recitation, SalahNest downloads the Tilawa model from [tilawa.dev](https://tilawa.dev/). Your microphone audio is processed on the device and is not sent to Tilawa or the developer. Tilawa usage reporting is disabled in SalahNest.

Android and Windows check GitHub for the latest SalahNest release. If you choose to update, the installer and its checksum are downloaded from GitHub. As with other downloads, the service receives normal connection information such as your IP address.

## Android permissions and why

- **Internet** - location lookups, the prayer-time fallback, streamed and downloadable content, the Tilawa model, and update checks.
- **Microphone** - only when you start voice recitation.
- **Location (coarse and fine)** - calculate prayer times and Qibla on your device.
- **Exact alarms, foreground service, full-screen intent** - play the adhan and show prayer alerts on time, even when the app is closed.
- **Vibrate** - notification feedback.

## What SalahNest does not do

- SalahNest does not sell personal data. Direct requests to outside services and the optional contact form are described above.
- No analytics, advertising or tracking SDKs.
- No crash reporters.
- No accounts or sign-in.

## Open source

The complete source code is public at [github.com/MalekMahmouda/salahnest](https://github.com/MalekMahmouda/salahnest), so you can verify every claim in this policy.

## Changes

Any change to this policy will be committed to this file in the repository.

## Contact

Questions or concerns: open an issue at [github.com/MalekMahmouda/salahnest/issues](https://github.com/MalekMahmouda/salahnest/issues).
