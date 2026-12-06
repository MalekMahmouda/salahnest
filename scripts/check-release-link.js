#!/usr/bin/env node
'use strict';
/* Keeps the website's Android download in step with the release.
 *
 *   node scripts/check-release-link.js          offline: js/extras.js, prayer-times.html
 *                                               and android/app/build.gradle must name
 *                                               the same version and APK file.
 *   node scripts/check-release-link.js --live   also compares with the latest GitHub
 *                                               release (tag and APK asset must match).
 * Exit code 1 on any mismatch.
 */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const errors = [];
const fail = (m) => errors.push(m);

const extras = read('js/extras.js');
const html = read('prayer-times.html');
const gradle = read('android/app/build.gradle');
const V = (extras.match(/version: '([^']+)'/) || [])[1];
const apk = (extras.match(/apk: '([^']+)'/) || [])[1];
const gradleV = (gradle.match(/versionName "([^"]+)"/) || [])[1];
if (!V || !apk) fail('js/extras.js: PT_RELEASE version or apk not found');
if (V && apk && apk !== `SalahNest-Android-${V}-production-signed.apk`) fail(`extras.js apk (${apk}) does not match version ${V}`);
if (V && gradleV !== V) fail(`build.gradle versionName (${gradleV}) differs from extras.js version (${V})`);
const btn = (html.match(/id="dlAndroidBtn" href="([^"]+)"/) || [])[1];
const want = `https://github.com/MalekMahmouda/salahnest/releases/download/v${V}/${apk}`;
if (btn !== want) fail(`prayer-times.html dlAndroidBtn href (${btn}) should be ${want}`);
if (!html.includes(`id="dlAndroidMeta">Version ${V} `)) fail(`prayer-times.html dlAndroidMeta does not say Version ${V}`);
if (!html.includes(`id="dlRelTag">Latest: v${V}<`)) fail(`prayer-times.html dlRelTag does not say Latest: v${V}`);
const win = (html.match(/id="dlWindowsBtn" href="([^"]+)"/) || [])[1] || '';
if (!/\/download\/v\d+\.\d+\.\d+\/SalahNest-Setup-[\d.]+\.exe$/.test(win)) fail(`prayer-times.html dlWindowsBtn href (${win}) is not a versioned release installer link`);

async function live() {
  const res = await fetch('https://api.github.com/repos/MalekMahmouda/salahnest/releases/latest', {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'salahnest-release-check' },
  });
  if (!res.ok) { fail(`GitHub API answered ${res.status}`); return; }
  const rel = await res.json();
  if (rel.tag_name !== `v${V}`) fail(`latest release is ${rel.tag_name} but the site points to v${V}`);
  if (!(rel.assets || []).some((a) => a.name === apk)) fail(`latest release has no asset named ${apk}`);
  console.log(`latest release: ${rel.tag_name}`);
}

(async () => {
  if (process.argv.includes('--live')) await live();
  if (errors.length) { console.error('Release link check FAILED:\n- ' + errors.join('\n- ')); process.exit(1); }
  console.log(`Release link check OK (site, build.gradle and extras.js all say ${V})`);
})().catch((e) => { console.error(e); process.exit(1); });
