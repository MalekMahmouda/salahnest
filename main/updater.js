'use strict';

/**
 * SalahNest desktop updater (free, no extra packages).
 *
 * Reads the latest non-pre-release GitHub release, finds the Windows installer
 * (SalahNest-Setup-<version>.exe) and its SHA256SUMS-windows.txt, downloads it
 * to the temp folder, checks the SHA-256 and then opens the installer. Windows
 * shows its normal permission prompt; the installer closes this app, replaces
 * it and starts it again. Nothing is installed without the user pressing
 * "Update now".
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { app, net, shell } = require('electron');

const API = 'https://api.github.com/repos/MalekMahmouda/salahnest/releases/latest';
const DL_PREFIX = 'https://github.com/MalekMahmouda/salahnest/releases/download/';
const EXE_RE = /^SalahNest-Setup-(\d+\.\d+\.\d+)\.exe$/;
const SUMS = 'SHA256SUMS-windows.txt';

function parse(v) {
  const p = String(v).split('.');
  return [0, 1, 2].map((i) => parseInt(String(p[i] || '0').replace(/[^0-9]/g, ''), 10) || 0);
}
function isNewer(a, b) {
  const x = parse(a), y = parse(b);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

let found = null;      // last check result with URLs
let busy = false;

async function check() {
  const current = app.getVersion();
  const base = { available: false, current, latest: current };
  const res = await net.fetch(API, { headers: { 'User-Agent': 'SalahNest-Desktop-Updater', Accept: 'application/vnd.github+json' } });
  if (!res.ok) throw new Error('GitHub answered ' + res.status);
  const rel = await res.json();
  if (rel.prerelease || rel.draft) return base;
  let exe = null, sums = null, ver = null;
  for (const a of rel.assets || []) {
    const m = EXE_RE.exec(a.name || '');
    if (m && String(a.browser_download_url).startsWith(DL_PREFIX)) { exe = a; ver = m[1]; }
    else if (a.name === SUMS && String(a.browser_download_url).startsWith(DL_PREFIX)) sums = a;
  }
  if (!exe || !sums) return base;
  found = { exe, sums, ver };
  return {
    available: isNewer(ver, current), current, latest: ver, tag: rel.tag_name,
    size: exe.size, notes: String(rel.body || '').slice(0, 2000),
  };
}

async function download(onProgress) {
  if (busy) throw new Error('BUSY');
  if (!found) await check();
  if (!found || !isNewer(found.ver, app.getVersion())) throw new Error('NO_UPDATE');
  busy = true;
  try {
    const sumsRes = await net.fetch(found.sums.browser_download_url, { headers: { 'User-Agent': 'SalahNest-Desktop-Updater' } });
    if (!sumsRes.ok) throw new Error('NO_CHECKSUM');
    const sumsText = await sumsRes.text();
    const line = sumsText.split(/\r?\n/).find((l) => l.includes(found.exe.name));
    const want = line && (/^([0-9a-fA-F]{64})/.exec(line.trim()) || [])[1];
    if (!want) throw new Error('NO_CHECKSUM');

    const dir = path.join(app.getPath('temp'), 'SalahNest-Update');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, found.exe.name);
    try { fs.unlinkSync(file); } catch (e) { /* none yet */ }

    const res = await net.fetch(found.exe.browser_download_url, { headers: { 'User-Agent': 'SalahNest-Desktop-Updater' } });
    if (!res.ok || !res.body) throw new Error('download failed: ' + res.status);
    const total = Number(res.headers.get('content-length')) || found.exe.size || 0;
    const hash = crypto.createHash('sha256');
    const out = fs.createWriteStream(file);
    let done = 0, last = 0;
    const reader = res.body.getReader();
    for (;;) {
      const { value, done: end } = await reader.read();
      if (end) break;
      hash.update(value);
      if (!out.write(value)) await new Promise((r) => out.once('drain', r));
      done += value.length;
      const now = Date.now();
      if (onProgress && now - last > 250) { last = now; onProgress({ done, total }); }
    }
    await new Promise((r, j) => { out.end(); out.on('finish', r); out.on('error', j); });
    if (hash.digest('hex') !== want.toLowerCase()) { try { fs.unlinkSync(file); } catch (e) { /* ignore */ } throw new Error('CHECKSUM_MISMATCH'); }
    return file;
  } finally { busy = false; }
}

/** Opens the verified installer (Windows asks for permission) and lets the app close. */
async function installAndQuit(file, beforeQuit) {
  const err = await shell.openPath(file);
  if (err) throw new Error(err);
  if (beforeQuit) beforeQuit();
  setTimeout(() => app.quit(), 1500);
}

module.exports = { check, download, installAndQuit, isNewer };
