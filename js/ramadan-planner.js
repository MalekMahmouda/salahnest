'use strict';

/* Offline Ramadan and year-round planning. Separate view, same prayer record.
   Juz starts: Quran.com API v4 /juzs, checked against the bundled ayah data. */
(function () {
  const JUZ = [[1,1],[2,142],[2,253],[3,93],[4,24],[4,148],[5,82],[6,111],[7,88],[8,41],[9,93],[11,6],[12,53],[15,1],[17,1],[18,75],[21,1],[23,1],[25,21],[27,56],[29,46],[33,31],[36,28],[39,32],[41,47],[46,1],[51,31],[58,1],[67,1],[78,1]];
  const LANGS = ['auto', 'ar', 'en', 'ur', 'tr', 'fa', 'bn'];
  const THEMES = ['dawn', 'garden', 'night'];
  const CHECKS = ['fast', 'taraweeh', 'morning', 'evening'];
  const MAX_LIST = 30;
  const MAX_WATER = 40; // Entries, not a health recommendation
  const record = (x) => x && typeof x === 'object' && !Array.isArray(x) ? x : {};
  const boundedInt = (x, max) => Number.isInteger(x) && x >= 0 && x <= max ? x : 0;
  const text = (x) => typeof x === 'string' ? x.trim().slice(0, 100) : '';
  const goodId = (x) => typeof x === 'string' && /^[a-z0-9-]{1,32}$/.test(x);
  function isDay(s) {
    if (typeof s !== 'string' || !/^20\d\d-\d\d-\d\d$/.test(s)) return false;
    const d = new Date(`${s}T12:00:00Z`);
    return Number.isFinite(+d) && d.toISOString().slice(0, 10) === s;
  }
  function shiftDay(key, shift) {
    if (!isDay(key) || !Number.isInteger(shift) || Math.abs(shift) > 366) return key;
    const d = new Date(`${key}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + shift);
    const next = d.toISOString().slice(0, 10);
    return isDay(next) ? next : key;
  }
  function items(value, daily) {
    const seen = new Set();
    return (Array.isArray(value) ? value : []).slice(0, MAX_LIST).flatMap((entry) => {
      const x = record(entry), title = text(x.title);
      if (!goodId(x.id) || !title || seen.has(x.id)) return [];
      seen.add(x.id);
      return [{ id:x.id, title, ...(daily ? {} : { done:x.done === true }) }];
    });
  }
  function clean(raw) {
    const r = record(raw);
    const habits = items(r.habits, true), habitIds = new Set(habits.map((x) => x.id));
    const days = {};
    for (const key of Object.keys(record(r.days)).filter(isDay).sort().slice(-400)) {
      const d = record(r.days[key]);
      const day = {};
      for (const name of CHECKS) if (d[name] === true) day[name] = true;
      for (const name of ['water', 'ramadanWater']) if (Array.isArray(d[name])) {
        const list = d[name].slice(0, MAX_WATER).filter((n) => n === 250 || n === 500);
        if (list.length) day[name] = list;
      }
      const beads = boundedInt(d.beads, 100); if (beads) day.beads = beads;
      const sleep = boundedInt(d.sleep, 1440); if (sleep) day.sleep = sleep;
      const tasks = items(d.tasks, false); if (tasks.length) day.tasks = tasks;
      const checked = (Array.isArray(d.checked) ? d.checked.slice(0, MAX_LIST) : []).filter((id) => habitIds.has(id));
      if (checked.length) day.checked = [...new Set(checked)];
      if (Object.keys(day).length) days[key] = day;
    }
    return {
      mode: r.mode === 'year' ? 'year' : 'ramadan',
      lang: LANGS.includes(r.lang) ? r.lang : 'auto',
      theme: THEMES.includes(r.theme) ? r.theme : 'dawn',
      juz: boundedInt(r.juz, 30) || 1,
      bookmark: boundedInt(r.bookmark, 30),
      glasses: boundedInt(r.glasses, 20) || 8,
      habits, goals: items(r.goals, false), days,
    };
  }
  function clockState(now, day, fajr, maghrib, nextFajr) {
    const invalid = { key:'noSchedule', at:null, waterDay:day };
    if (!Number.isFinite(now) || !Number.isFinite(fajr) || !Number.isFinite(maghrib) || fajr >= maghrib) return invalid;
    if (now < fajr) return { key:'toFajr', at:fajr, waterDay:shiftDay(day, -1) };
    if (now < maghrib) return { key:'toIftar', at:maghrib, waterDay:day };
    return { key:'toSuhoor', at:Number.isFinite(nextFajr) && nextFajr > maghrib ? nextFajr : null, waterDay:day };
  }
  if (typeof module === 'object' && module.exports) { module.exports = { clean, clockState, shiftDay, JUZ }; return; }
  window.PTPlanner = { clean, mount, refresh };

  // One ordered key per row; Arabic, Urdu and Persian switch the whole planner direction.
  const labels = {
    title:['Your planner','مخططك اليومي','آپ کا منصوبہ ساز','Planlayıcın','برنامه‌ریز شما','আপনার পরিকল্পনা'],
    ramadan:['Ramadan','رمضان','رمضان','Ramazan','رمضان','রমজান'], year:['Year-round','طوال السنة','سال بھر','Yıl boyu','در طول سال','সারা বছর'],
    ramadanLead:['Make room for worship, one day at a time.','رتّب عباداتك وعاداتك يومًا بيوم.','ایک ایک دن کی عبادت کی منصوبہ بندی کریں۔','İbadetini gün gün planla.','عبادت‌هایتان را روز به روز برنامه‌ریزی کنید.','প্রতিদিনের ইবাদতের পরিকল্পনা করুন।'],
    yearLead:['Make time for the things that matter to you.','خصّص وقتًا لما يهمّك.','اہم کاموں کے لیے وقت نکالیں۔','Önemli şeylere zaman ayır.','برای کارهای مهم وقت بگذارید.','গুরুত্বপূর্ণ কাজের জন্য সময় রাখুন।'],
    date:['Planner date','تاريخ المخطط','منصوبے کی تاریخ','Plan tarihi','تاریخ برنامه','পরিকল্পনার তারিখ'], today:['Today','اليوم','آج','Bugün','امروز','আজ'],
    theme:['Theme','المظهر','تھیم','Tema','پوسته','থিম'], language:['Planner language','لغة المخطط','منصوبے کی زبان','Planlayıcı dili','زبان برنامه‌ریز','পরিকল্পনার ভাষা'],
    auto:['Match app','لغة التطبيق','ایپ کی زبان','Uygulama dili','زبان برنامه','অ্যাপের ভাষা'],
    dawn:['Dawn','الفجر','صبح','Şafak','سپیده','ভোর'], garden:['Garden','الحديقة','باغ','Bahçe','باغ','বাগান'], night:['Night','الليل','رات','Gece','شب','রাত'],
    private:['Saved on this device. No account needed.','بياناتك محفوظة على جهازك دون حساب.','ڈیٹا اسی آلے پر محفوظ ہے، اکاؤنٹ کی ضرورت نہیں۔','Veriler bu cihazda saklanır, hesap gerekmez.','داده‌ها روی همین دستگاه می‌مانند؛ حساب لازم نیست.','এই ডিভাইসেই সংরক্ষিত। অ্যাকাউন্টের প্রয়োজন নেই।'],
    fast:['Fasting','الصيام','روزہ','Oruç','روزه','রোজা'],
    fastCheck:['Log this day as a fasting day','سجّل هذا اليوم كيوم صيام','اس دن کو روزے کے طور پر درج کریں','Günü oruç günü olarak kaydet','این روز را به‌عنوان روزه ثبت کنید','দিনটি রোজার দিন হিসেবে লিখুন'],
    toIftar:['Until iftar','متبقٍّ على الإفطار','افطار تک','İftara kalan','تا افطار','ইফতার পর্যন্ত'],
    toFajr:['Until Fajr (end of suhoor)','متبقٍّ على الفجر (نهاية السحور)','فجر تک (سحری کا اختتام)','Fecre kalan (sahur sonu)','تا اذان صبح (پایان سحری)','ফজর পর্যন্ত (সাহ্‌রির শেষ)'],
    toSuhoor:['Iftar has begun · until next Fajr','حان الإفطار · متبقٍّ على فجر الغد','افطار شروع ہو گیا · اگلی فجر تک','İftar başladı · sonraki fecre kalan','افطار آغاز شده · تا اذان صبح بعدی','ইফতার শুরু · পরের ফজর পর্যন্ত'],
    noSchedule:['Prayer timetable unavailable. Check your location and return.','المواقيت غير متاحة الآن. تحقّق من موقعك ثم عُد.','اوقات دستیاب نہیں، اپنا مقام دیکھیں۔','Vakitler yok. Konumunu denetle.','اوقات در دسترس نیست؛ موقعیت را بررسی کنید.','সময়সূচি নেই। অবস্থান পরীক্ষা করুন।'],
    currentOnly:['Live countdown is shown for today.','العدّ التنازلي المباشر لليوم فقط.','براہ راست گنتی صرف آج کے لیے ہے۔','Canlı sayaç yalnızca bugün için.','شمارش معکوس فقط برای امروز است.','লাইভ কাউন্টডাউন শুধু আজকের জন্য।'],
    prayers:['Prayer check-in','متابعة الصلاة','نماز کا ریکارڈ','Namaz takibi','ثبت نماز','নামাজের হিসাব'],
    Fajr:['Fajr','الفجر','فجر','Sabah','صبح','ফজর'], Dhuhr:['Dhuhr','الظهر','ظہر','Öğle','ظهر','যোহর'], Asr:['Asr','العصر','عصر','İkindi','عصر','আসর'], Maghrib:['Maghrib','المغرب','مغرب','Akşam','مغرب','মাগরিব'], Isha:['Isha','العشاء','عشاء','Yatsı','عشا','এশা'],
    taraweeh:['Taraweeh','التراويح','تراویح','Teravih','تراویح','তারাবি'], missed:['Missed','فائتة','قضا','Kaçırıldı','قضا','ছুটেছে'],
    quran:['Quran by juz','القرآن حسب الجزء','قرآن بہ پارہ','Cüzlere göre Kur’an','قرآن بر اساس جزء','পারা অনুযায়ী কুরআন'], juz:['Juz','الجزء','پارہ','Cüz','جزء','পারা'],
    read:['Open juz','افتح الجزء','پارہ کھولیں','Cüzü aç','باز کردن جزء','পারা খুলুন'], save:['Save','حفظ','محفوظ کریں','Kaydet','ذخیره','সংরক্ষণ'],
    bookmark:['Bookmark juz','احفظ علامة للجزء','پارے پر نشان لگائیں','Cüzü işaretle','نشان‌گذاری جزء','পারাটি বুকমার্ক করুন'],
    resume:['Open bookmarked juz','افتح الجزء المحفوظ','محفوظ پارہ کھولیں','İşaretli cüzü aç','باز کردن جزء نشان‌دار','বুকমার্ক করা পারা খুলুন'],
    adhkar:['Daily adhkar','الأذكار اليومية','روزانہ اذکار','Günlük zikirler','اذکار روزانه','দৈনিক আজকার'],
    morning:['Morning adhkar','أذكار الصباح','صبح کے اذکار','Sabah zikirleri','اذکار صبح','সকালের আজকার'], evening:['Evening adhkar','أذكار المساء','شام کے اذکار','Akşam zikirleri','اذکار شب','সন্ধ্যার আজকার'],
    open:['Open','افتح','کھولیں','Aç','باز کردن','খুলুন'],
    tasbih:['Tasbih','التسبيح','تسبیح','Tesbih','تسبیح','তাসবিহ'],
    bead:['Count a bead','عدّ تسبيحة','ایک دانہ گنیں','Bir tesbih say','یک ذکر بشمارید','একটি গুনুন'], reset:['Reset','إعادة الضبط','دوبارہ شروع','Sıfırla','بازنشانی','রিসেট'],
    finish:['Round complete','اكتملت الجولة','دور مکمل','Tur tamamlandı','دور کامل شد','পর্ব সম্পূর্ণ'],
    water:['Water log','سجلّ شرب الماء','پانی کا ریکارڈ','Su takibi','ثبت آب','পানির হিসাব'],
    nightWater:['Between iftar and Fajr','من الإفطار إلى الفجر','افطار سے فجر تک','İftar ile fecir arası','از افطار تا اذان صبح','ইফতার থেকে ফজর পর্যন্ত'],
    waterToday:['Log what you drank today.','سجّل ما شربته اليوم.','آج جو پانی پیا وہ درج کریں۔','Bugün içtiğin suyu kaydet.','آب مصرفی امروز را ثبت کنید.','আজ কত পানি পান করেছেন লিখুন।'],
    glass:['+250 mL','+٢٥٠ مل','+۲۵۰ ملی لیٹر','+250 mL','+۲۵۰ میلی‌لیتر','+২৫০ মি.লি.'], bottle:['+500 mL','+٥٠٠ مل','+۵۰۰ ملی لیٹر','+500 mL','+۵۰۰ میلی‌لیتر','+৫০০ মি.লি.'],
    undo:['Undo','تراجع','واپس','Geri al','واگردانی','পূর্বাবস্থা'],
    target:['Glass target (250 mL each)','هدف الأكواب (٢٥٠ مل للكوب)','گلاس کا ہدف (فی گلاس ۲۵۰ ملی لیٹر)','Bardak hedefi (her biri 250 mL)','هدف لیوان‌ها (هر لیوان ۲۵۰ میلی‌لیتر)','গ্লাসের লক্ষ্য (প্রতি গ্লাস ২৫০ মি.লি.)'],
    progress:['Day at a glance','يومك في لمحة','دن ایک نظر میں','Güne bakış','نگاهی به روز','এক নজরে দিন'],
    tasks:['Tasks','المهام','کام','Görevler','کارها','কাজ'], habits:['Habits','العادات','عادتیں','Alışkanlıklar','عادت‌ها','অভ্যাস'], goals:['Goals','الأهداف','اہداف','Hedefler','هدف‌ها','লক্ষ্য'],
    sleep:['Sleep log','سجلّ النوم','نیند کا ریکارڈ','Uyku takibi','ثبت خواب','ঘুমের হিসাব'],
    sleepInfo:['How long did you sleep?','كم ساعة نمت؟','آپ کتنی دیر سوئے؟','Ne kadar uyudun?','چقدر خوابیدید؟','কতক্ষণ ঘুমিয়েছেন?'],
    hours:['Hours','ساعات','گھنٹے','Saat','ساعت','ঘণ্টা'], mins:['Minutes','دقائق','منٹ','Dakika','دقیقه','মিনিট'],
    add:['Add','إضافة','شامل کریں','Ekle','افزودن','যোগ করুন'], remove:['Remove','حذف','ہٹائیں','Kaldır','حذف','সরান'],
    empty:['Nothing added yet.','لم تُضف شيئًا بعد.','ابھی کچھ شامل نہیں۔','Henüz bir şey eklenmedi.','هنوز موردی افزوده نشده.','এখনও কিছু যোগ করা হয়নি।'],
    removeQuestion:['Remove this item?','تحذف هذا البند؟','یہ آئٹم ہٹائیں؟','Bu öğe kaldırılsın mı?','این مورد حذف شود؟','এই আইটেমটি সরাবেন?'],
  };
  const LC = ['en','ar','ur','tr','fa','bn'];
  const LANG_NAMES = { ar:'العربية', en:'English', ur:'اردو', tr:'Türkçe', fa:'فارسی', bn:'বাংলা' };
  const BEAD_WORDS = ['سُبْحَانَ اللَّهِ','الْحَمْدُ لِلَّهِ','اللَّهُ أَكْبَرُ'];
  let planner, selection = null, renderedKey, seq = 0, lang, nf, msFormat;
  let seasonMemo, renderedInRamadan;
  const tx = (k) => labels[k][LC.indexOf(lang)] || labels[k][0];
  const num = (n) => nf.format(n);
  const fmtClock = (n) => msFormat.format(new Date(n));
  const el = (tag, cls, value) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (value != null) node.textContent = value;
    return node;
  };
  function prefs() { return DB3.prefs.planner ||= clean({}); }
  function dayData(p, key) { return p.days[key] ||= {}; }
  function model() {
    const p = prefs(), now = new Date(), tz = resolveTz(), today = locationDateKey(now, tz);
    // Match the existing Ramadan card's offline Umm al-Qura calendar. Use
    // the current local day, never the date selected for editing planner logs.
    if (!seasonMemo || seasonMemo.today !== today || seasonMemo.tz !== tz) {
      seasonMemo = { today, tz, inRamadan: hijriMonthDay(now, tz)?.month === 9 };
    }
    const { inRamadan } = seasonMemo;
    const mode = inRamadan ? p.mode : 'year';
    const day = selection || today, schedule = S.todaySchedule;
    const ready = !locIsDefault() && schedule?.date === today && schedule.instants && S.todayScheduleSettings ===
      scheduleSettingsKey({ ...S.cfg, lat:S.lat, lon:S.lon, tz });
    const clock = clockState(+now, today, ready ? schedule.instants.Fajr : null, ready ? schedule.instants.Maghrib : null,
      ready ? S.tomorrowFajr : null);
    return { p, now, tz, today, day, clock, ready, mode, inRamadan,
      waterDay: mode === 'ramadan' && day === today ? clock.waterDay : day,
      waterName: mode === 'ramadan' ? 'ramadanWater' : 'water' };
  }
  function makeButton(label, action, fn, cls = 'pl-button') {
    const b = el('button', cls, label); b.type = 'button';
    if (action) b.dataset.focus = action;
    b.onclick = fn; return b;
  }
  function save(fn) {
    const active = planner.contains(document.activeElement) ? document.activeElement.dataset.focus : '';
    const current = model();
    // Ignore an event queued after its seasonal screen stopped being valid.
    if (current.mode !== planner.dataset.mode) { render(current); return; }
    fn(current);
    DB3.prefs.planner = clean(prefs());
    save3(); render();
    if (active) [...planner.querySelectorAll('[data-focus]')].find((node) => node.dataset.focus === active)?.focus({ preventScroll:true });
  }
  function card(title, icon) {
    const node = el('section','pl-card'); node.dataset.panel = title;
    const head = el('h2','pl-card-head');
    const mark = el('span','pl-icon'); mark.setAttribute('aria-hidden','true'); mark.innerHTML = ICONS[icon] || ICONS.star;
    head.append(mark, document.createTextNode(tx(title))); node.append(head); return node;
  }
  function check(label, checked, fn, id, extra) {
    const row = el('label','pl-check'); const input = el('input');
    input.type = 'checkbox'; input.checked = !!checked; input.dataset.focus = id; input.onchange = () => fn(input.checked);
    row.append(input, el('span','pl-check-label',label)); if (extra) row.append(el('small','pl-caption',extra));
    return row;
  }
  function choice(label, opts, value, fn, id) {
    const f = el('label','pl-select pl-caption',label), input = el('select'); input.dataset.focus = id;
    for (const [v, name] of opts) { const opt = el('option','',name); opt.value = v; input.append(opt); }
    input.value = value; input.onchange = () => fn(input.value); f.append(input); return f;
  }
  function ring(label, done, total) {
    const d = el('div','pl-ring-item'); const ring = el('span','pl-ring');
    const p = Math.min(100, Math.max(0, total ? done / total * 100 : 0));
    ring.style.setProperty('--progress', `${p}%`);
    ring.append(el('b','',`${num(Math.round(p))}%`));
    d.append(ring, el('span','pl-ring-label',label)); return d;
  }
  function openJuz(j) {
    const ref = JUZ[j - 1]; if (!ref) return;
    gotoPage('quran'); quranOpenReader(ref[0], ref[1]);
  }
  function dateLabel(key) {
    // key already belongs to the active location; UTC is used only for display
    // of that civil date so the device's timezone cannot shift it again.
    return new Intl.DateTimeFormat(`${lang}-u-ca-gregory`, { timeZone:'UTC', weekday:'short', month:'short', day:'numeric', year:'numeric' })
      .format(new Date(`${key}T12:00:00Z`));
  }
  function mount() {
    planner ||= document.getElementById('plannerMount'); if (!planner) return;
    render();
  }
  function refresh() {
    if (!planner?.closest('.page.active')) return;
    const m = model(), key = stamp(m);
    if (key !== renderedKey) {
      // Keep unfinished inputs when updating the clock or date, but never
      // leave the Ramadan controls visible past the month boundary.
      const active = document.activeElement;
      const changedSeason = m.inRamadan !== renderedInRamadan;
      const editing = planner.contains(active) && active.matches('input[type=text], input[type=number], input[type=date]');
      if (!editing || m.mode !== planner.dataset.mode) {
        const restoreFocus = changedSeason && planner.contains(active);
        render(m);
        if (restoreFocus) planner.querySelector('#plannerTitle')?.focus({ preventScroll:true });
      } else {
        // Keep the shared year-round form mounted across the boundary.
        // Remove or restore the mode buttons while leaving its input intact.
        if (changedSeason) syncModeSwitch(planner.querySelector('.pl-hero-content'), m);
        paintClock(m);
      }
      return;
    }
    paintClock(m);
  }
  function stamp(m) { return [m.today,m.day,m.clock.key,m.clock.at,m.waterDay,m.tz,m.mode,m.inRamadan].join('|'); }
  function paintClock(m) {
    const timer = planner.querySelector('time.pl-countdown'); if (!timer) return;
    const left = Number.isFinite(m.clock.at) && m.day === m.today ? Math.ceil((m.clock.at - m.now) / 1000) : -1;
    const val = left >= 0 ? [Math.floor(left / 3600),Math.floor(left / 60) % 60,left % 60].map((x) => String(x).padStart(2,'0')).join(':') : '–:––:––';
    if (timer.textContent !== val) { timer.textContent = val; if (left >= 0) timer.dateTime = `PT${left}S`; else timer.removeAttribute('datetime'); }
  }
  function syncModeSwitch(heroContent, { mode, inRamadan }) {
    renderedInRamadan = inRamadan;
    if (!inRamadan) { heroContent.querySelector('.pl-mode')?.remove(); return; }
    if (heroContent.querySelector('.pl-mode')) return;
    const modes = el('div','pl-mode'); modes.setAttribute('role','group'); modes.setAttribute('aria-label',tx('title'));
    for (const x of ['ramadan','year']) {
      const b = makeButton(tx(x), `mode-${x}`, () => save(({p:s,inRamadan:allowed}) => { if (allowed) s.mode = x; }));
      b.setAttribute('aria-pressed',String(mode === x)); modes.append(b);
    }
    heroContent.append(modes);
  }
  function render(m = model()) {
    const { p, today, day, clock, waterDay, waterName, tz, mode } = m;
    lang = p.lang === 'auto' ? S.lang : p.lang;
    nf = new Intl.NumberFormat(lang);
    msFormat = new Intl.DateTimeFormat(lang, { ...(tz ? { timeZone:tz } : {}), hour:'numeric', minute:'2-digit', hour12:!S.cfg.h24 });
    planner.lang = lang; planner.dir = ['ar','ur','fa'].includes(lang) ? 'rtl' : 'ltr'; planner.dataset.skin = p.theme; planner.dataset.mode = mode;
    renderedKey = stamp(m);
    const row = p.days[day] || {}, night = mode === 'ramadan';
    const water = p.days[waterDay]?.[waterName] || [], waterMl = water.reduce((a,b) => a + b, 0), target = p.glasses * 250;
    const salah = Store3.historyGet(DB3, day), prayerTotal = Store3.PRAYERS.filter((x) => salah[x] === 'done').length;
    const hero = el('header','pl-hero');
    const sky = el('div','pl-sky'); sky.setAttribute('aria-hidden','true'); sky.innerHTML = '<svg viewBox="0 0 340 200" preserveAspectRatio="xMaxYMax meet"><use href="#salahnest-skyline"/></svg>';
    const heroContent = el('div','pl-hero-content'), heroEyebrow = el('p','pl-eyebrow',dateLabel(day));
    const title = el('h1','pl-title',tx('title')); title.id = 'plannerTitle'; title.tabIndex = -1;
    heroContent.append(heroEyebrow,title,el('p','pl-lead',tx(night ? 'ramadanLead' : 'yearLead')));
    syncModeSwitch(heroContent, m);
    if (night) {
      const timing = el('div','pl-hero-clock');
      const label = tx(day === today ? clock.key : 'currentOnly');
      timing.append(el('span','pl-clock-label',label));
      if (day === today && clock.at != null) {
        const timer = el('time','pl-countdown'); timing.append(timer,el('span','pl-clock-at',fmtClock(clock.at)));
      }
      heroContent.append(timing);
    }
    hero.append(sky,heroContent);
    const bar = el('div','pl-tools');
    const dayLabel = el('label','pl-select pl-caption',tx('date')), d = el('input');
    d.type = 'date'; d.min = '2000-01-01'; d.max = night ? today : '2099-12-31';
    if (night && day > today) { selection = null; return render(); }
    d.value = day; d.dataset.focus = 'date';
    d.onchange = () => { if (d.validity.valid && isDay(d.value)) save(() => { selection = d.value === today ? null : d.value; }); };
    dayLabel.append(d);
    const todayBtn = makeButton(tx('today'),'today',() => save(() => { selection = null; }));
    bar.append(dayLabel,todayBtn,
      choice(tx('language'),LANGS.map((x) => [x,LANG_NAMES[x] || tx('auto')]),p.lang,(v) => save(({p:s}) => { s.lang = v; }),'language'),
      choice(tx('theme'),THEMES.map((x) => [x,tx(x)]),p.theme,(v) => save(({p:s}) => { s.theme = v; }),'theme'));
    const grid = el('div','pl-grid');
    const progress = card('progress','chart'), rings = el('div','pl-rings');
    const habitTotal = (row.checked || []).length;
    const tasks = row.tasks || [];
    if (night) rings.append(ring(tx('prayers'),prayerTotal,5),ring(tx('fast'),row.fast ? 1 : 0,1));
    else rings.append(ring(tx('tasks'),tasks.filter((x) => x.done).length,tasks.length),ring(tx('habits'),habitTotal,p.habits.length));
    rings.append(ring(tx('water'),waterMl,target)); progress.append(rings); grid.append(progress);
    if (night) {
      const fasting = card('fast','moon');
      fasting.append(check(tx('fastCheck'),row.fast,(v) => flag('fast',v),'fast'));
      const log = card('prayers','mosque');
      for (const x of Store3.PRAYERS) {
        const knownAt = m.ready ? S.todaySchedule.instants[x] : null;
        const c = check(tx(x),salah[x] === 'done',(v) => {
          save(({day:k}) => setPrayerState(null,x,v ? 'done' : '',k));
        },`prayer-${x}`,salah[x] === 'missed' ? tx('missed') : knownAt != null && day === today ? fmtClock(knownAt) : '');
        log.append(c);
      }
      log.append(check(tx('taraweeh'),row.taraweeh,(v) => flag('taraweeh',v),'taraweeh'));
      const q = card('quran','book');
      const info = el('p','pl-caption');
      const ref = JUZ[p.juz - 1], sur = SURAHS[ref[0]-1];
      info.append(el('span','',lang === 'ar' ? sur.ar : sur.en),' · ',el('bdi','',`${num(ref[0])}:${num(ref[1])}`));
      const opts = JUZ.map((_, i) => [i + 1, `${tx('juz')} ${num(i + 1)}`]);
      const qs = choice(tx('juz'),opts,p.juz,(v) => save(({p:s}) => { s.juz = +v; }),'juz');
      const qr = el('div','pl-actions');
      qr.append(makeButton(tx('read'),'open-juz',() => openJuz(p.juz),'pl-button pl-primary'),
        makeButton(tx('bookmark'),'bookmark-juz',() => save(({p:s}) => { s.bookmark = s.juz; })));
      q.append(qs,info,qr);
      if (p.bookmark) q.append(makeButton(`${tx('resume')} · ${num(p.bookmark)}`,'resume-juz',() => openJuz(p.bookmark)));
      const adh = card('adhkar','book');
      for (const name of ['morning','evening']) {
        const wrap = el('div','pl-inline');
        const open = makeButton(tx('open'),`adhkar-${name}`,() => {
          dhikrLibCat = name; gotoPage('dhikr');
          // Move focus after animated page activation, not while its panel is hidden.
          const until = Date.now() + 1000;
          const settle = () => {
            if (document.getElementById('page-dhikr')?.classList.contains('active')) {
              document.getElementById('dhikrLibChips')?.querySelector(`[data-cat="${name}"]`)?.focus();
            } else if (Date.now() < until) requestAnimationFrame(settle);
          };
          requestAnimationFrame(settle);
        });
        open.setAttribute('aria-label',`${tx('open')} ${tx(name)}`);
        wrap.append(check(tx(name),row[name],(v) => flag(name,v),name),open); adh.append(wrap);
      }
      const beads = card('tasbih','beads'), count = row.beads || 0;
      const word = el('p','pl-bead-word',count >= 100 ? tx('finish') : BEAD_WORDS[count < 33 ? 0 : count < 66 ? 1 : 2]);
      if (count < 100) { word.dir = 'rtl'; word.lang = 'ar'; }
      const ba = el('div','pl-actions');
      const add = makeButton(`${tx('bead')} · ${num(count)} / ${num(100)}`,'bead',() => save(({p:s,day:k}) => {
        const a = dayData(s,k); a.beads = Math.min(100,(a.beads || 0) + 1);
      }),'pl-button pl-primary');
      add.disabled = count >= 100;
      ba.append(add,makeButton(tx('reset'),'reset-bead',() => save(({p:s,day:k}) => { delete dayData(s,k).beads; })));
      beads.append(word,ba); grid.append(fasting,log,q,adh,beads);
    } else {
      grid.append(listCard('tasks','calendar',tasks,row.checked || []),listCard('habits','chart',p.habits,row.checked || []),
        listCard('goals','star',p.goals,row.checked || []),sleepCard(row.sleep || 0));
    }
    const hydration = card('water','sunrise');
    hydration.append(el('p','pl-caption',`${tx(night ? 'nightWater' : 'waterToday')}${waterDay === day ? '' : ` · ${dateLabel(waterDay)}`}`));
    const meter = el('progress','pl-water-meter'); meter.max = target; meter.value = Math.min(waterMl,target); meter.setAttribute('aria-label',tx('water'));
    const liters = new Intl.NumberFormat(lang,{ style:'unit',unit:'liter',maximumFractionDigits:2 });
    hydration.append(el('p','pl-metric',`${liters.format(waterMl / 1000)} / ${liters.format(target / 1000)}`),meter);
    const wa = el('div','pl-actions');
    for (const n of [250,500]) {
      const b = makeButton(tx(n === 250 ? 'glass' : 'bottle'),`water-${n}`,() => save(({p:s,waterDay:k,waterName:w}) => {
        const a = dayData(s,k); const entries = a[w] ||= []; if (entries.length < MAX_WATER) entries.push(n);
      }),'pl-button pl-primary'); b.disabled = water.length >= MAX_WATER; wa.append(b);
    }
    const undo = makeButton(tx('undo'),'undo-water',() => save(({p:s,waterDay:k,waterName:w}) => { dayData(s,k)[w]?.pop(); }));
    undo.disabled = !water.length; wa.append(undo);
    hydration.append(wa,choice(tx('target'),Array.from({length:20},(_,i) => [i+1,num(i+1)]),p.glasses,
      (v) => save(({p:s}) => { s.glasses = +v; }),'glasses'));
    grid.append(hydration);
    planner.replaceChildren(hero,bar,grid,el('p','pl-privacy',tx('private')));
    paintClock(m);
  }
  function flag(name,v) { save(({p,day}) => { dayData(p,day)[name] = v; }); }
  function listRef(kind,p,day) { return kind === 'tasks' ? (dayData(p,day).tasks ||= []) : p[kind]; }
  function listCard(kind, icon, data, checked) {
    const c = card(kind,icon), itemsBox = el('div','pl-list');
    for (const x of data) {
      const wrap = el('div','pl-inline');
      const item = check(x.title,kind === 'habits' ? checked.includes(x.id) : x.done,(v) => save(({p,day}) => {
        if (kind === 'habits') {
          const d = dayData(p,day); d.checked = [...(d.checked || []).filter((id) => id !== x.id),...(v ? [x.id] : [])];
        } else {
          const found = listRef(kind,p,day).find((a) => a.id === x.id); if (found) found.done = v;
        }
      }),`${kind}-${x.id}`);
      item.querySelector('.pl-check-label').dir = 'auto';
      const remove = makeButton(tx('remove'),null,() => {
        if (!window.confirm(tx('removeQuestion'))) return;
        save(({p,day}) => { const list = listRef(kind,p,day), i = list.findIndex((a) => a.id === x.id); if (i !== -1) list.splice(i,1); });
        planner.querySelector(`[data-focus="add-${kind}"]`)?.focus({preventScroll:true});
      });
      remove.setAttribute('aria-label',`${tx('remove')}: ${x.title}`);
      wrap.append(item,remove); itemsBox.append(wrap);
    }
    if (!data.length) itemsBox.append(el('p','pl-caption',tx('empty')));
    const form = el('form','pl-actions pl-editor'), input = el('input');
    input.type = 'text'; input.dir = 'auto'; input.autocomplete = 'off'; input.maxLength = 100; input.required = true;
    input.placeholder = tx(kind); input.dataset.focus = `add-${kind}`; input.setAttribute('aria-label',tx(kind));
    const button = el('button','pl-button pl-primary',tx('add')); button.type = 'submit';
    input.disabled = button.disabled = data.length >= MAX_LIST;
    form.onsubmit = (e) => {
      e.preventDefault();
      const val = text(input.value); if (!val) return;
      save(({p,day}) => {
        const list = listRef(kind,p,day); if (list.length < MAX_LIST) {
          let id; do { id = `${Date.now().toString(36)}-${(++seq).toString(36)}`; } while (list.some((x) => x.id === id));
          list.push({id,title:val,done:false});
        }
      });
      planner.querySelector(`[data-focus="add-${kind}"]`)?.focus({preventScroll:true});
    };
    form.append(input,button); c.append(itemsBox,form); return c;
  }
  function sleepCard(minutes) {
    const c = card('sleep','moon'), f = el('form','pl-actions pl-editor');
    c.append(el('p','pl-caption',tx('sleepInfo')));
    const field = (name,val,max) => {
      const lab = el('label','pl-select pl-caption',tx(name)), a = el('input');
      a.type = 'number'; a.min = '0'; a.max = max; a.step = '1'; a.value = val; a.inputMode = 'numeric'; a.required = true; a.dataset.focus = name;
      lab.append(a); f.append(lab); return a;
    };
    const h = field('hours',Math.floor(minutes / 60),24), m = field('mins',minutes % 60,59);
    const b = el('button','pl-button pl-primary',tx('save')); b.type = 'submit'; f.append(b);
    f.onsubmit = (e) => {
      e.preventDefault();
      const sum = h.valueAsNumber * 60 + m.valueAsNumber;
      if (!Number.isInteger(sum) || sum < 0 || sum > 1440) { m.focus(); return; }
      save(({p,day}) => { dayData(p,day).sleep = sum; });
      planner.querySelector('[data-focus="hours"]')?.focus({preventScroll:true});
    };
    c.append(f); return c;
  }
  setInterval(refresh,1000);
})();
