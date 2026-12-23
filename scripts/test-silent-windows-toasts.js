'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const source = read('main/main.js');
const pick = (name) => {
  const match = source.match(new RegExp(`^  function ${name}\\([\\s\\S]*?^  }`, 'm'));
  assert.ok(match, name);
  return match[0];
};
let prefs = false;
const calls = [];
class Notification {
  static isSupported() { return true; }
  constructor(opts) { this.opts = opts; }
  on(_, fn) { this.click = fn; }
  show() { calls.push(this); }
}
const ctx = vm.createContext({Notification, store: { get: () => prefs }, APP_ICON: 'icon', PRAYER_AR: {}, showMainWindow(){}, azlog(){}});
vm.runInContext(['notify','firePreAlert','fireIqama','firePrayerTime'].map(pick).join('\n'), ctx);
const event = {prayer:'Fajr', minutes:10, lang:'en', time:'05:30'};
for (const value of [false, true, 'true', undefined]) {
  prefs = value;
  for (const name of ['firePreAlert','fireIqama','firePrayerTime']) {
    ctx[name](event);
    const n = calls.pop();
    assert.equal(n.opts.silent, value === true, `${name} / ${String(value)}`);
    assert.equal(typeof n.click,'function');
  }
  ctx.notify('Tray hint','Still running',()=>{});
  assert.equal(calls.pop().opts.silent,false,'general tray hint unchanged');
}
// Test the real preload bridge; it only forwards explicitly allowed settings.
let desktopBridge;
const invocations = [];
vm.runInNewContext(read('preload.js'), {
  require(name) {
    assert.equal(name, 'electron');
    return {
      contextBridge: { exposeInMainWorld(key, api) { assert.equal(key, 'ptDesktop'); desktopBridge = api; } },
      ipcRenderer: { invoke(channel, payload) { invocations.push({channel, payload}); return Promise.resolve({ok:true}); } },
    };
  },
});
for (const value of [true, false, 'true', null]) {
  desktopBridge.updateConfig({silentPrayerToasts:value});
  const {channel, payload} = invocations.pop();
  assert.equal(channel, 'pt:update-config');
  assert.equal(payload.silentPrayerToasts, value === true);
}
assert.match(source,/e\.sender === win\.webContents && typeof cfg\?\.silentPrayerToasts === 'boolean'/);
assert.doesNotMatch(pick('fireAdhanEvent'),/silentPrayerToasts|notify\(/);
assert.match(read('prayer-times.html'),/class="row only-desktop" data-windows-toast-setting/);
console.log('PASS: all three native prayer notification modes, unchanged tray hint and adhan, desktop-only setting and strict boolean');
