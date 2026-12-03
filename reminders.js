/* LOCKED IN – reminders + Web Notifications (page open) + Web Push registration (page closed, via FCM).
   Reminder objects use the same field names as the Google Sheets "Reminders" columns. */
(() => {
  const C = globalThis.LOCKEDIN_CONFIG || {};
  Object.assign(L, {
    rTitle: ['Reminders', 'การแจ้งเตือน'], rPerm: ['Notification permission', 'สิทธิ์การแจ้งเตือน'],
    pm_granted: ['Allowed', 'อนุญาตแล้ว'], pm_denied: ['Blocked (change in browser settings)', 'ถูกปิดกั้น (แก้ในตั้งค่าเบราว์เซอร์)'],
    pm_default: ['Not asked yet', 'ยังไม่ได้ขออนุญาต'], pm_unsupported: ['Not supported on this browser', 'เบราว์เซอร์นี้ไม่รองรับ'],
    rEnable: ['Enable Notifications', 'เปิดใช้งานการแจ้งเตือน'], rTest: ['Test Notification', 'ทดสอบการแจ้งเตือน'],
    rTestB: ['Notifications are working 🎉', 'การแจ้งเตือนทำงานปกติ 🎉'],
    rPush: ['Alerts when the site is closed', 'แจ้งเตือนเมื่อปิดเว็บ'], pushOn: ['Enabled on this device', 'เปิดใช้งานบนอุปกรณ์นี้แล้ว'],
    pushIdle: ['Not enabled yet', 'ยังไม่ได้เปิดใช้งาน'], pushOff: ['Not set up', 'ยังไม่ได้ตั้งค่า'],
    pushHint: ['Needs the Google Sheets backend and Firebase Cloud Messaging – see README, section Push.', 'ต้องตั้งค่า Backend Google Sheets และ Firebase Cloud Messaging ก่อน ดู README หัวข้อ Push'],
    rPushBtn: ['Enable closed-site alerts', 'เปิดแจ้งเตือนขณะปิดเว็บ'], pushNeed: ['Allow notifications first', 'ต้องอนุญาตการแจ้งเตือนก่อน'],
    rQuiet: ['Quiet hours', 'ช่วงเวลาห้ามรบกวน'], rFrom: ['From', 'ตั้งแต่'], rTo: ['To', 'ถึง'], rTz: ['Timezone', 'เขตเวลา'],
    rAdd: ['Add Reminder', 'เพิ่มการแจ้งเตือน'], rEdit: ['Edit Reminder', 'แก้ไขการแจ้งเตือน'], rActivity: ['Activity', 'กิจกรรม'],
    rName: ['Reminder title', 'ชื่อการแจ้งเตือน'], rMsg: ['Message', 'ข้อความแจ้งเตือน'], rTime: ['Time', 'เวลา'], rRepeat: ['Repeat', 'ความถี่'],
    rDate: ['Date', 'วันที่'], rDays: ['Days', 'วัน'], rEnabled: ['Enabled', 'เปิดใช้งาน'],
    rSkip: ['Skip if already checked in today', 'ข้ามถ้าเช็กอินวันนี้แล้ว'], rSave: ['Save Reminder', 'บันทึกการแจ้งเตือน'],
    rp_once: ['Once', 'ครั้งเดียว'], rp_daily: ['Every day', 'ทุกวัน'], rp_weekdays: ['Weekdays', 'จันทร์–ศุกร์'],
    rp_weekends: ['Weekends', 'เสาร์–อาทิตย์'], rp_custom: ['Custom', 'เลือกวันเอง'],
    rNone: ['No reminders yet', 'ยังไม่มีการแจ้งเตือน'], rDue: ['Time to check in!', 'ถึงเวลาแล้ว เช็กอินกันเลย!'],
    rSnooze: ['Snooze', 'เลื่อนเตือน'], rMin: ['min', 'นาที'], rSnoozed: ['Snoozed', 'เลื่อนการแจ้งเตือนแล้ว'],
    rDelQ: ['Delete this reminder?', 'ลบการแจ้งเตือนนี้?']
  });

  const TZ = () => (S.set && S.set.tz) || C.TIMEZONE || 'Asia/Bangkok';
  const rl = () => (S.reminders = S.reminders || []);
  const perm = () => ('Notification' in window ? Notification.permission : 'unsupported');
  const pushCfg = () => !!(GS.on() && C.VAPID_KEY && C.FIREBASE && C.FIREBASE.apiKey && !/PASTE/.test(C.VAPID_KEY + C.FIREBASE.apiKey));
  const close = () => { $('#modal').hidden = true; };
  const open = h => { const m = $('#modal'); m.innerHTML = `<div class="mbox">${h}</div>`; m.hidden = false; lic(); };

  function now() {
    const p = new Intl.DateTimeFormat('en-CA', { timeZone: TZ(), year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
    const g = k => p.find(x => x.type === k).value, date = `${g('year')}-${g('month')}-${g('day')}`;
    return { date, hm: `${g('hour')}:${g('minute')}`, min: +g('hour') * 60 + +g('minute'), dow: new Date(date + 'T00:00:00Z').getUTCDay() };
  }
  const mins = s => +String(s).slice(0, 2) * 60 + +String(s).slice(3, 5);
  const dayOk = (r, n) => { const k = r.repeatType;
    return k === 'once' ? r.selectedDays === n.date : k === 'daily' ? true : k === 'weekdays' ? n.dow > 0 && n.dow < 6
      : k === 'weekends' ? n.dow === 0 || n.dow === 6 : String(r.selectedDays).split(',').includes(String(n.dow)); };
  const quiet = n => { const s = S.set; if (!s.qOn) return false; const f = s.qFrom || '22:00', e = s.qTo || '07:00';
    return f <= e ? n.hm >= f && n.hm < e : n.hm >= f || n.hm < e; };

  // de-duplication memory (non-sensitive): which reminder instances were already shown on this device
  const fk = () => 'lockedin.fired.' + (ME && ME.id);
  const fired = () => { try { return JSON.parse(localStorage.getItem(fk())) || {}; } catch (e) { return {}; } };
  const mark = k => { const f = fired(), cut = Date.now() - 2 * 864e5; Object.keys(f).forEach(x => { if (f[x] < cut) delete f[x]; }); f[k] = Date.now(); try { localStorage.setItem(fk(), JSON.stringify(f)); } catch (e) {} };

  async function show(title, body, tag, rid) {
    if (perm() !== 'granted') return;
    const o = { body, icon: 'assets/logo.webp', badge: 'assets/logo.webp', tag, data: { url: './?go=chk' + (rid ? '&rid=' + rid : '') } };
    try {
      const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration();
      if (reg) await reg.showNotification(title, o); else new Notification(title, o);
    } catch (e) {}
  }

  function alertFor(id) {
    const r = rl().find(x => x.reminderId === id); if (!r) return;
    const a = AM(r.activityId);
    open(`<h2>${esc(r.reminderTitle || (a ? nm(a) : 'LOCKED IN'))}</h2><p>${esc(r.reminderMessage || t('rDue'))}</p>
      <div class="row">${[5, 10, 30].map(m => `<button class="btn2" data-r="sn" data-id="${id}" data-m="${m}">${t('rSnooze')} ${m} ${t('rMin')}</button>`).join('')}</div>
      <div class="mact"><button class="btn2" data-r="close">${t('close')}</button><button class="btn" data-r="gochk">${t('go')}</button></div>`);
  }

  function tick() {
    if (!ME || !S.reminders) return;
    const n = now(), f = fired(); let ch = false;
    rl().forEach(r => {
      if (!+r.enabled) return;
      let key;
      if (+r.snoozeUntil && Date.now() >= +r.snoozeUntil) { key = 'S' + r.snoozeUntil; r.snoozeUntil = 0; ch = true; if (f[key]) return; }
      else { const d = n.min - mins(r.reminderTime); if (d < 0 || d >= 3 || !dayOk(r, n)) return; key = r.reminderId + '|' + n.date + '|' + r.reminderTime; if (f[key]) return; }
      mark(key);
      if (quiet(n)) return;
      const a = AM(r.activityId);
      if (+r.skipIfDone && a && done(today(), a)) return;       // already checked in today: stay silent
      const tag = r.reminderId + '|' + n.date + '|' + r.reminderTime;   // same tag as the server push => one notification only
      show(r.reminderTitle || (a ? nm(a) : 'LOCKED IN'), r.reminderMessage || t('rDue'), tag, r.reminderId);
      if (!document.hidden) alertFor(r.reminderId);
    });
    if (ch) save();
  }

  function form(id) {
    const A = act(); if (!A.length) return toast(t('noAct'), 1);
    const r = id ? rl().find(x => x.reminderId === id) : null;
    const v = r || { activityId: A[0].id, reminderTitle: '', reminderMessage: '', reminderTime: '09:00', repeatType: 'daily', selectedDays: '', enabled: 1, skipIfDone: 1 };
    const sel = String(v.selectedDays).split(',');
    open(`<h2>${t(r ? 'rEdit' : 'rAdd')}</h2>
      <label class="f">${t('rActivity')}<select id="ra">${A.map(a => `<option value="${a.id}" ${a.id === v.activityId ? 'selected' : ''}>${esc(nm(a))}</option>`).join('')}</select></label>
      <label class="f">${t('rName')}<input id="rt" maxlength="60" value="${esc(v.reminderTitle)}"></label>
      <label class="f">${t('rMsg')}<input id="rg" maxlength="120" value="${esc(v.reminderMessage)}"></label>
      <label class="f">${t('rTime')}<input id="rh" type="time" value="${v.reminderTime}"></label>
      <label class="f">${t('rRepeat')}<select id="rr">${['once', 'daily', 'weekdays', 'weekends', 'custom'].map(k => `<option value="${k}" ${k === v.repeatType ? 'selected' : ''}>${t('rp_' + k)}</option>`).join('')}</select></label>
      <label class="f" id="rdw">${t('rDate')}<input id="rd" type="date" value="${v.repeatType === 'once' ? v.selectedDays : now().date}"></label>
      <div class="f" id="rcw"><div>${t('rDays')}</div><div class="dchk">${dow().map((d, i) => `<label><input type="checkbox" data-d="${i}" ${v.repeatType === 'custom' && sel.includes(String(i)) ? 'checked' : ''}>${d}</label>`).join('')}</div></div>
      <label class="row"><input id="re" class="sw" type="checkbox" ${+v.enabled ? 'checked' : ''}> ${t('rEnabled')}</label>
      <label class="row" style="margin-top:8px"><input id="rk" class="sw" type="checkbox" ${+v.skipIfDone ? 'checked' : ''}> ${t('rSkip')}</label>
      <div class="mact"><button class="btn2" data-r="close">${t('cancel')}</button><button class="btn" data-r="save" data-id="${id || ''}">${t('rSave')}</button></div>`);
    vis();
  }
  function vis() { const k = $('#rr') && $('#rr').value; if (!k) return; $('#rdw').hidden = k !== 'once'; $('#rcw').hidden = k !== 'custom'; }

  function saveForm(id) {
    const g = i => $('#' + i).value, rep = g('rr'), a = AM(g('ra'));
    let days = '';
    if (rep === 'once') days = g('rd'); else if (rep === 'custom') days = [...document.querySelectorAll('#rcw [data-d]:checked')].map(x => x.dataset.d).join(',');
    if (!a || !/^\d\d:\d\d$/.test(g('rh')) || (rep === 'once' && !days) || (rep === 'custom' && !days)) return toast(t('eReq'), 1);   // modal stays open
    const o = { reminderId: id || 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), activityId: a.id,
      reminderTitle: g('rt').trim() || nm(a), reminderMessage: g('rg').trim(), reminderTime: g('rh'), repeatType: rep, selectedDays: days,
      enabled: $('#re').checked ? 1 : 0, skipIfDone: $('#rk').checked ? 1 : 0, snoozeUntil: 0 };
    const i = rl().findIndex(x => x.reminderId === o.reminderId);
    if (i >= 0) rl()[i] = o; else rl().push(o);
    save(); close(); render(); toast(t('saved'));
  }

  async function enable() {
    if (perm() === 'unsupported') return toast(t('pm_unsupported'), 1);
    try { await Notification.requestPermission(); } catch (e) {}
    render();
  }
  async function test() {
    if (perm() === 'default') { try { await Notification.requestPermission(); } catch (e) {} }
    if (perm() !== 'granted') { toast(t('pm_' + perm()), 1); return render(); }
    show('LOCKED IN', t('rTestB'), 'test' + Date.now());
  }

  const ld = u => new Promise((ok, no) => { const s = document.createElement('script'); s.src = u; s.onload = ok; s.onerror = no; document.head.appendChild(s); });
  async function enablePush() {
    if (!pushCfg()) return toast(t('pushHint'), 1);
    if (perm() === 'default') { try { await Notification.requestPermission(); } catch (e) {} }
    if (perm() !== 'granted') return toast(t('pushNeed'), 1);
    try {
      await ld('https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js');
      await ld('https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js');
      firebase.initializeApp(C.FIREBASE);
      const reg = await navigator.serviceWorker.register('sw.js'); await navigator.serviceWorker.ready;
      const fcm = await firebase.messaging().getToken({ vapidKey: C.VAPID_KEY, serviceWorkerRegistration: reg });
      const r = await GS.call('pushSub', { fcm });
      if (!r.ok) throw new Error('sub');
      S.set.pushOn = true; save(); render(); toast(t('pushOn'));       // only marked "on" after the backend stored the subscription
    } catch (e) { S.set.pushOn = false; toast(t('eNet'), 1); render(); }
  }

  function card() {
    const p = perm(), s = S.set, rs = rl().slice().sort((a, b) => String(a.reminderTime).localeCompare(String(b.reminderTime)));
    const ps = !pushCfg() ? t('pushOff') : (s.pushOn && p === 'granted' ? t('pushOn') : t('pushIdle'));
    const sum = r => r.repeatType === 'once' ? r.selectedDays : r.repeatType === 'custom' ? String(r.selectedDays).split(',').map(i => dow()[+i]).join(' ') : t('rp_' + r.repeatType);
    return `<div class="card"><h2><i class="fa-solid fa-bell cat-ico" aria-hidden="true"></i> ${t('rTitle')}</h2>
      <p style="margin:0 0 8px"><small>${t('rPerm')}: <b>${t('pm_' + p)}</b></small></p>
      <div class="row"><button class="btn2" data-r="enable">${t('rEnable')}</button><button class="btn2" data-r="test">${t('rTest')}</button></div>
      <p style="margin:12px 0 8px"><small>${t('rPush')}: <b>${ps}</b></small></p>
      <div class="row"><button class="btn2" data-r="push">${t('rPushBtn')}</button></div>${pushCfg() ? '' : `<p><small>${t('pushHint')}</small></p>`}
      <div class="row" style="margin-top:12px"><span class="sp">${t('rQuiet')}</span><input class="sw" type="checkbox" data-rc="qOn" ${s.qOn ? 'checked' : ''}></div>
      ${s.qOn ? `<div class="row" style="margin-top:8px"><small>${t('rFrom')}</small><input type="time" data-rc="qFrom" value="${s.qFrom || '22:00'}"><small>${t('rTo')}</small><input type="time" data-rc="qTo" value="${s.qTo || '07:00'}"></div>` : ''}
      <div class="row" style="margin-top:8px"><span class="sp">${t('rTz')}</span><select data-rc="tz">${['Asia/Bangkok', 'Asia/Tokyo', 'Asia/Singapore', 'UTC', 'Europe/London', 'America/New_York'].map(z => `<option ${z === TZ() ? 'selected' : ''}>${z}</option>`).join('')}</select></div>
      <div class="row" style="margin:14px 0 6px"><b class="sp">${t('rTitle')} (${rs.length})</b><button class="btn" data-r="add"><i class="fa-solid fa-plus" aria-hidden="true"></i> ${t('rAdd')}</button></div>
      ${rs.map(r => { const a = AM(r.activityId); return `<div class="rmi"><div><b>${esc(r.reminderTitle)}</b><small>${esc(a ? nm(a) : '')} · ${r.reminderTime} · ${esc(sum(r))}</small></div>
        <input class="sw" type="checkbox" data-rc="tog" data-id="${r.reminderId}" ${+r.enabled ? 'checked' : ''} aria-label="${t('rEnabled')}">
        <button data-r="edit" data-id="${r.reminderId}" aria-label="${t('edit')}"><i class="fa-solid fa-pen-to-square" aria-hidden="true"></i></button>
        <button data-r="del" data-id="${r.reminderId}" aria-label="delete"><i class="fa-solid fa-trash" aria-hidden="true"></i></button></div>`; }).join('') || `<small>${t('rNone')}</small>`}</div>`;
  }

  document.addEventListener('click', e => {
    const b = e.target.closest('[data-r]'); if (!b) return;
    const a = b.dataset.r, id = b.dataset.id;
    if (a === 'add') form(); else if (a === 'edit') form(id);
    else if (a === 'del') modal(`<p>${t('rDelQ')}</p>`, () => { S.reminders = rl().filter(r => r.reminderId !== id); save(); render(); });
    else if (a === 'close') close(); else if (a === 'save') saveForm(id);
    else if (a === 'enable') enable(); else if (a === 'test') test(); else if (a === 'push') enablePush();
    else if (a === 'gochk') { close(); go('chk'); }
    else if (a === 'sn') { const r = rl().find(x => x.reminderId === id); if (r) { r.snoozeUntil = Date.now() + +b.dataset.m * 6e4; save(); } close(); toast(t('rSnoozed')); }
  });
  document.addEventListener('change', e => {
    if (e.target.id === 'rr') return vis();
    const k = e.target.dataset.rc; if (!k) return;
    const v = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    if (k === 'tog') { const r = rl().find(x => x.reminderId === e.target.dataset.id); if (r) { r.enabled = v ? 1 : 0; save(); } }
    else { S.set[k] = v; save(); render(); }
  });

  function start() {
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
    setInterval(tick, 15000); setTimeout(tick, 2000);          // foreground only; closed-site alerts come from the backend push
    document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
  }

  window.RM = { card, start, alertFor, tick };
})();
