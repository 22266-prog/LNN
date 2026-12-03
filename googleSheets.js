/* LOCKED IN – Google Sheets sync via Google Apps Script (backend/Code.gs).
   Local state (S) stays the source for the UI; every save() schedules a debounced snapshot push.
   The backend derives userId from the session token – the browser never chooses a userId. */
(() => {
  const C = globalThis.LOCKEDIN_CONFIG || {};
  Object.assign(L, {
    sy_saving: ['Saving…', 'กำลังบันทึก…'], sy_saved: ['Saved ✓', 'บันทึกสำเร็จ ✓'],
    sy_error: ['Sync error – tap to retry', 'เกิดข้อผิดพลาด แตะเพื่อลองใหม่'], sy_loading: ['Loading data…', 'กำลังโหลดข้อมูล…'],
    eNet: ['Could not reach the server', 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้'],
    eLock: ['Too many attempts. Try again in 10 minutes.', 'พยายามมากเกินไป ลองใหม่ใน 10 นาที'],
    eCode: ['Invalid or expired code', 'รหัสไม่ถูกต้องหรือหมดอายุ'], code: ['Code from email', 'รหัสจากอีเมล'],
    codeSent: ['If this email exists, a 6-digit code was sent. Enter it with a new password.', 'หากมีอีเมลนี้ในระบบ เราส่งรหัส 6 หลักให้แล้ว กรอกรหัสพร้อมรหัสผ่านใหม่'],
    showPw: ['Show password', 'แสดงรหัสผ่าน'], hidePw: ['Hide password', 'ซ่อนรหัสผ่าน']
  });

  let timer = null;
  const on = () => /^https:\/\/script\.google\.com\//.test(C.API_URL || '');
  const tok = () => { const s = getSess(); return s && s.tok; };

  function setSt(k) {
    const e = $('#sync'); if (!e) return;
    e.dataset.s = k; e.textContent = k ? t('sy_' + k) : ''; e.hidden = !k;
    if (k === 'saved') setTimeout(() => { if (e.dataset.s === 'saved') setSt(''); }, 1800);
  }

  // text/plain body => "simple" CORS request, no preflight (Apps Script cannot answer OPTIONS)
  async function call(action, data = {}, token) {
    const r = await fetch(C.API_URL, { method: 'POST', body: JSON.stringify({ action, token: token === undefined ? tok() : token, ...data }) });
    if (!r.ok) throw new Error('http ' + r.status);
    const j = await r.json();
    if (j.err === 'auth' && tok()) { clearSess(); ME = null; KEY = null; ui.auth = 'login'; ui.msg = ''; render(); }
    return j;
  }

  // Password-derived key (PBKDF2, per-email salt). The plain password never leaves the browser and is never stored.
  const authKey = (email, pw) => hashPw(pw, new TextEncoder().encode('lockedin:v1:' + email));

  const rem2row = r => ({ reminderId: r.reminderId, activityId: r.activityId, reminderTitle: r.reminderTitle, reminderMessage: r.reminderMessage,
    reminderTime: r.reminderTime, repeatType: r.repeatType, selectedDays: r.selectedDays, enabled: +r.enabled ? 1 : 0, skipIfDone: +r.skipIfDone ? 1 : 0, snoozeUntil: +r.snoozeUntil || '' });

  function snapshot() {
    const acts = S.acts.filter(x => x.active || x.del || x.name || x.target !== 1 || x.created).map(x => ({
      activityId: x.id, activityName: x.name || '', category: x.cat, icon: x.icon, createdAt: x.created || '', target: x.target, active: x.active ? 1 : 0, deleted: x.del ? 1 : 0 }));
    const chk = [];
    Object.keys(S.chk).forEach(d => Object.keys(S.chk[d]).forEach(id => S.chk[d][id].forEach((tm, i) =>
      chk.push({ checkinId: `${id}_${d}_${i + 1}`, activityId: id, checkinDate: d, checkinTime: tm, completed: 1 }))));
    const s = S.set;
    return { updatedAt: S.updatedAt || Date.now(), activities: acts, checkins: chk, reminders: (S.reminders || []).map(rem2row),
      settings: { language: s.lang, theme: s.theme, timezone: s.tz || 'Asia/Bangkok', username: s.user, startHour: s.start,
        quietOn: s.qOn ? 1 : 0, quietFrom: s.qFrom || '22:00', quietTo: s.qTo || '07:00' } };
  }

  function apply(d) {
    const n = fresh(), s = d.settings;
    n.set = { ...S.set, theme: s.theme || 'light', tz: s.timezone || 'Asia/Bangkok', user: s.username || S.set.user, start: +s.startHour || 0,
      qOn: +s.quietOn === 1, qFrom: s.quietFrom || '22:00', qTo: s.quietTo || '07:00' };
    d.activities.forEach(r => {
      let a = n.acts.find(x => x.id === r.activityId);
      if (!a) { a = { id: r.activityId, cat: r.category, icon: r.icon, target: 1, active: false, created: null }; n.acts.push(a); }
      if (r.activityName) a.name = r.activityName;
      a.target = +r.target || 1; a.active = +r.active === 1; a.del = +r.deleted === 1; a.created = r.createdAt || null;
    });
    d.checkins.slice().sort((a, b) => String(a.checkinTime).localeCompare(String(b.checkinTime))).forEach(r => {
      const day = n.chk[r.checkinDate] = n.chk[r.checkinDate] || {};
      (day[r.activityId] = day[r.activityId] || []).push(r.checkinTime);
    });
    n.reminders = d.reminders.map(r => ({ ...r, enabled: +r.enabled ? 1 : 0, skipIfDone: +r.skipIfDone ? 1 : 0, snoozeUntil: +r.snoozeUntil || 0 }));
    n.updatedAt = +s.updatedAt;
    S = n;
    try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {}
  }

  async function push() {
    const tk = tok(); if (!tk) return;
    const body = snapshot();                       // built synchronously so a later logout cannot change it
    try {
      const r = await call('push', { data: body }, tk);
      if (r.err === 'stale') { await pull(); render(); return; }   // another device saved newer data
      setSt(r.ok ? 'saved' : 'error');
    } catch (e) { setSt('error'); }
  }

  async function pull() {
    if (!tok()) return;
    setSt('loading');
    try {
      const r = await call('pull');
      if (!r.ok) return setSt('error');
      const d = r.data, st = d && d.settings;
      if (!st || !st.updatedAt) { if (S.updatedAt) await push(); else setSt(''); return; }   // first sync: upload local data
      if (+st.updatedAt > (S.updatedAt || 0)) { apply(d); setSt(''); }
      else if (+st.updatedAt < (S.updatedAt || 0)) await push();
      else setSt('');
    } catch (e) { setSt('error'); }
  }

  function dirty() {
    if (!on() || !tok()) return;
    setSt('saving'); clearTimeout(timer); timer = setTimeout(push, 800);
  }

  function logout() {
    const tk = tok(); if (!on() || !tk) return;
    const body = snapshot();
    call('push', { data: body }, tk).catch(() => {}).finally(() => call('logout', {}, tk).catch(() => {}));
  }

  window.GS = { on, call, authKey, pull, push, dirty, logout, tok };
  addEventListener('online', () => dirty());
  document.addEventListener('click', e => { if (e.target.id === 'sync' && e.target.dataset.s === 'error') dirty(); });
})();
