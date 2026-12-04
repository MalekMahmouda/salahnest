// Manual end-to-end test (needs network, google-chrome, playwright-core): serve dist-web on :8911, then
//   node scripts/e2e-recitation.js <fake-mic.wav> <label> <screenshot.png>
// The wav is played by headless Chrome as the microphone (silence + one ayah recitation).
const { chromium } = require('playwright-core');
const wav = process.argv[2], label = process.argv[3], shot = process.argv[4];
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox','--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--use-file-for-fake-audio-capture='+wav] });
  const ctx = await browser.newContext({ viewport: { width: 900, height: 900 }, permissions: ['microphone'] });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('PAGEERROR:', e.message));
  page.on('console', (m) => { if (m.type()==='error') console.log('CONSOLE.ERR:', m.text().slice(0,200)); });
  await page.addInitScript(() => { window.__PT_TEST = true; });
  await page.goto('http://127.0.0.1:8911/index.html', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.QURAN_DATA !== undefined || document.getElementById('page-quran'), null, {timeout: 20000});
  await page.waitForTimeout(2500);
  await page.evaluate(() => { gotoPage('quran'); window.quranOpenReader(1, 2); });
  await page.waitForSelector('#mshRecite', { timeout: 10000 });
  await page.click('#mshRecite');
  await page.waitForSelector('#recGo');
  await page.selectOption('#recA', {}).catch(()=>{});
  await page.fill('#recA', '2');
  await page.selectOption('#recM','memorize');
  await page.click('#recGo');
  await page.waitForSelector('#recText .rec-w.hide',{timeout:100000});
  console.log(' hidden words before reciting:', await page.$$eval('#recText .rec-w.hide', e=>e.length));
  const t0 = Date.now();
  // wait for result message
  await page.waitForFunction(() => { const m = document.getElementById('recMsg'); return m && /(✓|word|كلمة|failed|خطأ|Could not|مش موجودة|not part)/.test(m.textContent) && !/Listening|بسمعك|Recite now|اقرأ دلوقتي|Downloading|بنحمّل/.test(m.textContent); }, null, { timeout: 110000 });
  console.log(label, 'result after', Math.round((Date.now()-t0)/1000)+'s:', (await page.textContent('#recMsg')).trim());
  console.log(' heard:', await page.getAttribute('#recMsg','title'), ' words:', await page.$$eval('#recText .rec-w', els => els.map(e => e.title).join('|')));
  console.log(' statuses:', await page.$$eval('#recText .rec-w', els => els.map(e => e.className.replace('rec-w ','')).join(',')));
  await page.screenshot({ path: shot });
  const dump = await page.evaluate(() => { const r = window.__lastRec; const x = r.samples; const lead = []; for (let i=0;i<10;i++){ let e=0; for(let j=i*4800;j<(i+1)*4800&&j<x.length;j++) e+=x[j]*x[j]; lead.push(Math.sqrt(e/4800).toFixed(3)); } return { len: x.length/16000, speech: r.speechSec, lead }; });
  console.log(' captured:', JSON.stringify(dump));
  console.log(' mistakes log:', await page.evaluate(()=>localStorage.getItem('ptrec-mistakes')));
  await browser.close();
})().catch(e => { console.log('FAIL', e.message); process.exit(1); });
