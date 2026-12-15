/* Nazeer's Motor Spares — attendance & pay screens.
   Mount into any element:  NMSAttendance.mount(document.getElementById('x'), { storage, onChange })
   Needs attendance-core.js loaded first. Everything it draws lives inside the element (class .nms-att). */
(function (root) {
  'use strict';
  const C = root.NMSAttendanceCore;
  if (!C) throw new Error('Load attendance-core.js before attendance-ui.js');
  const { STATUS, STATUS_ORDER, num, round2, fmtDate, addDays } = C;

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* default storage: this browser's localStorage */
  function localStore(key) {
    return {
      load() { try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : null; } catch (e) { return null; } },
      save(data) { localStorage.setItem(key, JSON.stringify(data)); },
    };
  }

  function mount(el, opts) {
    opts = opts || {};
    const storage = opts.storage || localStore(opts.storageKey || 'nms-attendance-v1');
    let data = C.normalise(storage.load());
    if (opts.business && !storage.load()) data.settings.business = opts.business;
    const ui = { tab: opts.startTab || 'today', day: C.localToday(), month: C.localToday().slice(0, 7), payOffset: 0 };

    el.classList.add('nms-att');
    try { localStorage.removeItem((opts.storageKey || 'nms-attendance-v1') + '-text'); } catch (e) { /* the old text-size choice is no longer used */ }
    const cloud = opts.cloud || null;
    function cloudLine() {
      if (!cloud) return 'Staff attendance &amp; pay';
      const s = cloud.status();
      return `<span class="na-dot ${s.signedIn && s.ok ? 'ok' : s.signedIn ? 'bad' : ''}"></span>${esc(s.signedIn ? s.text : 'This phone only')}`;
    }
    function passwordCard() {
      const s = cloud.status();
      if (!s.signedIn) return `<section class="na-card na-pad" id="na-cloud"><h3 class="na-h3">Share between phones</h3>
        <p class="na-hint">Sign in with the username and password you were given. Every phone signed in with it sees the same register and pay, and changes arrive on the other phones within about a minute. Without signal the app keeps working and catches up later.</p>
        <div class="na-form g2"><label class="na-fld"><span>Username</span><input id="na-email" type="text" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="e.g. nazeer"></label>
        <label class="na-fld"><span>Password</span><input id="na-pass" type="password" autocomplete="current-password"></label></div>
        <div class="na-actions" style="margin-top:12px"><button type="button" class="na-btn primary" data-a="cloud-in">Sign in</button></div></section>`;
      return `<section class="na-card na-pad" id="na-cloud"><h3 class="na-h3">Share between phones</h3>
        <p class="na-sync"><span class="na-dot ${s.ok ? 'ok' : 'bad'}"></span>${esc(s.text)}</p>
        <p class="na-hint">Signed in as <b>${esc(s.login || s.email)}</b>${s.role ? ` (${esc(s.role)})` : ''}. Every change is shared with the other phones.</p>
        <div class="na-actions"><button type="button" class="na-btn" data-a="cloud-sync">Sync now</button><button type="button" class="na-btn" data-a="cloud-pass">Change password</button><button type="button" class="na-btn ghost" data-a="cloud-out">Sign out</button></div></section>`;
    }

    function cloudCard() { return pinMode() ? phoneCard() : passwordCard(); }

    /* ---------- PIN lock (requireSignIn): each phone is set up once with its setup link, then opened with a 4-digit PIN ---------- */
    const pinMode = () => !!(cloud && opts.requireSignIn);
    const PIN_KEY = (opts.storageKey || 'nms-attendance-v1') + '-pin';
    const pinStore = () => { try { return JSON.parse(localStorage.getItem(PIN_KEY) || 'null'); } catch (e) { return null; } };
    const pinSet = () => !!(pinStore() || {}).hash;
    const clearPin = () => localStorage.removeItem(PIN_KEY);
    let locked = pinSet(), pinEntry = '', pinFirst = '', pinMsg = '', joining = '', joinError = '', hiddenAt = 0, pinBusy = false;
    async function pinHash(pin, salt) {
      const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
      const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 150000 }, key, 256);
      return btoa(String.fromCharCode(...new Uint8Array(bits)));
    }
    async function savePin(pin) {
      const salt = C.uid() + C.uid();
      localStorage.setItem(PIN_KEY, JSON.stringify({ salt, hash: await pinHash(pin, salt), fails: 0, until: 0 }));
    }
    /* true, false, or 'wait' after too many wrong tries (30 s, then doubling) */
    async function checkPin(pin) {
      const p = pinStore();
      if (!p) return true;
      if (Date.now() < (p.until || 0)) return 'wait';
      if (await pinHash(pin, p.salt) === p.hash) { p.fails = 0; p.until = 0; localStorage.setItem(PIN_KEY, JSON.stringify(p)); return true; }
      p.fails = (p.fails || 0) + 1;
      if (p.fails >= 5) p.until = Date.now() + 30000 * 2 ** Math.min(p.fails - 5, 6);
      localStorage.setItem(PIN_KEY, JSON.stringify(p));
      return false;
    }
    const gated = () => pinMode() && (!!joining || !cloud.status().signedIn || !pinSet() || locked);
    let wasGated = gated();
    function gateScreen() {
      const s = cloud.status();
      let body;
      if (joining) body = '<p class="na-gate-step">Setting up this phone…</p>';
      else if (!s.signedIn) body = (cloud.isRemoved()
          ? '<p class="na-gate-step"><b>This phone was signed out</b> because a new setup link was made. Ask Nazeer for the new link and tap it on this phone.</p>'
          : '<p>Staff attendance &amp; pay</p>')
        + `<form class="na-join" data-form="join">
            <p class="na-gate-step"><b>Set up this phone</b> — copy the setup link from WhatsApp (press and hold it → <i>Copy</i>) and paste it here:</p>
            <div class="na-join-row"><input name="link" type="text" inputmode="url" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="Paste the setup link" aria-label="Setup link">
            ${navigator.clipboard && navigator.clipboard.readText ? '<button type="button" class="na-btn sm" data-a="join-paste">Paste</button>' : ''}</div>
            <button class="na-btn primary na-gate-go">Set up this phone</button>
          </form>`
        + (joinError ? `<p class="na-pin-msg">${esc(joinError)}</p>` : '');
      else {
        const title = !pinSet() ? (pinFirst ? 'Type the same PIN again' : 'Choose a 4-digit PIN for this phone') : 'Enter your PIN';
        body = `${!pinSet() && !pinFirst ? '<p>This phone is connected. Choose a PIN — you will type it each time you open the app.</p>' : ''}
          <p class="na-pin-title">${title}</p>
          <div class="na-pin-dots" aria-hidden="true">${[0, 1, 2, 3].map((i) => `<span class="${i < pinEntry.length ? 'on' : ''}"></span>`).join('')}</div>
          <p class="na-pin-msg" role="status">${esc(pinMsg)}</p>
          <div class="na-pin-pad">${['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map((k) => (k ? `<button type="button" data-a="pin-key" data-k="${k}" aria-label="${k === '⌫' ? 'Delete' : k}">${k}</button>` : '<span></span>')).join('')}</div>
          ${pinSet() ? '<button type="button" class="na-gate-link" data-a="pin-forgot">Forgot PIN?</button>' : ''}`;
      }
      el.innerHTML = `<div class="na-gate"><div class="na-gate-box">
        <div class="na-gate-mark">NMS</div>
        <h1>${esc(data.settings.business || "Nazeer's Motor Spares")}</h1>
        ${body}</div></div>`;
      const jf = el.querySelector('[data-form="join"]');
      if (jf) jf.addEventListener('submit', (ev) => { ev.preventDefault(); joinFromText(jf.link.value); });
    }
    /* a setup link was opened: https://…/#join=<login>.<secret> */
    /* the link (or just its #join=… part) pasted into the set-up box */
    function joinFromText(text) {
      const m = /#?join=([a-z0-9_-]+\.[A-Za-z0-9_-]{24,})/i.exec(String(text || '').trim());
      const j = m && cloud.parseLink('#join=' + m[1]);
      if (!j) { joinError = 'That does not look like the setup link. Copy the whole link from WhatsApp and paste it again.'; render(); return; }
      handleJoin(j);
    }
    async function handleJoin(given) {
      const j = given && given.login ? given : cloud && cloud.parseLink && cloud.parseLink(location.hash);
      if (!j) return;
      if (!given || !given.login) history.replaceState(null, '', location.href.split('#')[0]);
      joining = j.login; joinError = ''; closeModal(); render();
      try {
        await cloud.signInWithLink(j.login, j.secret);
        clearPin(); locked = false; pinEntry = ''; pinFirst = ''; pinMsg = '';
      } catch (e) {
        joinError = e instanceof TypeError ? 'No internet connection — connect and tap the link again.'
          : /wrong (username|email)|invalid/i.test(e.message) ? 'This setup link no longer works. Ask Nazeer for a new one.' : e.message;
      }
      joining = ''; data = C.normalise(storage.load()); ui.tab = 'today'; render();
    }
    function onVisible() {
      if (!pinMode() || !pinSet()) return;
      if (document.hidden) hiddenAt = Date.now();
      else if (hiddenAt && Date.now() - hiddenAt > 120000 && !locked) { locked = true; pinEntry = ''; pinMsg = ''; render(); }
    }
    function shareLink(link, who) {
      share(`${data.settings.business} — staff attendance app${who ? ` for ${who}` : ''}.\n\nTap this link on your phone to set it up, then choose your own 4-digit PIN:\n${link}\n\nKeep this message private — anyone with the link can open the app.`);
    }
    function phoneCard() {
      const s = cloud.status();
      return `<section class="na-card na-pad" id="na-cloud"><h3 class="na-h3">This phone</h3>
        <p class="na-sync"><span class="na-dot ${s.ok ? 'ok' : 'bad'}"></span>${esc(s.text)}</p>
        <p class="na-hint">Locked with this phone's own PIN. The app locks itself after two minutes in the background.</p>
        <div class="na-actions"><button type="button" class="na-btn" data-a="cloud-sync">Sync now</button><button type="button" class="na-btn" data-a="pin-lock">Lock now</button><button type="button" class="na-btn" data-a="pin-change">Change PIN</button></div>
      </section>
      <section class="na-card na-pad"><h3 class="na-h3">Family phones</h3>
        <p class="na-hint">Everyone uses the same login, so every phone shows the same register and pay — whoever updates it, the others see it within a minute. To add a son's phone, send him the setup link: he taps it and chooses his own PIN.</p>
        <div class="na-actions"><button type="button" class="na-btn primary" data-a="my-link">Send the setup link</button></div>
        <p class="na-hint" style="margin-top:16px"><b>Phone lost or stolen?</b> Make a new link. Every other phone is signed out at once; send the new link to the phones that should keep using the app.</p>
        <div class="na-actions"><button type="button" class="na-btn danger-outline" data-a="new-link">Make a new link</button><button type="button" class="na-btn ghost" data-a="cloud-out">Remove this phone</button></div>
      </section>`;
    }
    if (cloud && cloud.onStatus) cloud.onStatus(() => {
      if (gated() !== wasGated) { wasGated = gated(); if (!el.querySelector('.na-modal.forced')) render(); return; }
      const b = el.querySelector('.na-brand i'); if (b) b.innerHTML = cloudLine();
      const line = el.querySelector('#na-cloud .na-sync');
      if (line) { const s = cloud.status(); line.innerHTML = `<span class="na-dot ${s.ok ? 'ok' : 'bad'}"></span>${esc(s.text)}`; }
    });

    /* ---------- saving ---------- */
    function save() {
      try { storage.save(data); }
      catch (e) { alert('Could not save — the browser storage is full. Download a backup under Settings.'); return; }
      if (typeof opts.onChange === 'function') opts.onChange(data);
    }

    const money = (n) => {
      const cur = data.settings.currency || '';
      const s = Math.abs(round2(n)).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      return (n < -0.004 ? '−' : '') + cur + (cur.length > 1 ? ' ' : '') + s;
    };
    const activeStaff = () => data.employees.filter((e) => e.active !== false).sort((a, b) => a.name.localeCompare(b.name));
    const empById = (id) => data.employees.find((e) => e.id === id);

    /* ---------- toast & modal ---------- */
    let toastTimer;
    /* a short message at the bottom; with undo, it carries an Undo button and stays a little longer */
    function toast(msg, undo) {
      let t = el.querySelector('.na-toast');
      if (!t) { t = document.createElement('div'); t.className = 'na-toast'; t.setAttribute('role', 'status'); el.appendChild(t); }
      t.innerHTML = esc(msg) + (undo ? ' <button type="button" class="na-undo">Undo</button>' : '');
      t.classList.toggle('has-undo', !!undo);
      if (undo) t.querySelector('.na-undo').onclick = () => { t.classList.remove('on'); undo(); };
      t.classList.add('on');
      clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), undo ? 7000 : 3500);
    }
    function closeModal() { const m = el.querySelector('.na-modal-back'); if (m) m.remove(); }
    function modal(title, body, onSubmit, submit) {
      closeModal();
      el.insertAdjacentHTML('beforeend', `<div class="na-modal-back"><form class="na-modal" autocomplete="off">
        <header><h2>${esc(title)}</h2><button type="button" class="na-x" data-a="close" aria-label="Close">×</button></header>
        <div class="na-modal-body">${body}</div>
        ${onSubmit ? `<footer><button type="button" class="na-btn ghost" data-a="close">Cancel</button><button class="na-btn primary">${esc(submit || 'Save')}</button></footer>` : ''}
      </form></div>`);
      const form = el.querySelector('.na-modal');
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(form), out = {};
        for (const [k, v] of fd.entries()) { if (k in out) out[k] = [].concat(out[k], v); else out[k] = v; }
        if (onSubmit(out, form) !== false) closeModal();
      });
      const first = form.querySelector('input:not([type=hidden]):not([type=checkbox]),select,textarea');
      if (first) first.focus();
    }
    function field(label, name, value, o) {
      o = o || {};
      let input;
      if (o.options) input = `<select name="${name}">${o.options.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(value) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
      else if (o.area) input = `<textarea name="${name}" rows="${o.area}" placeholder="${esc(o.ph || '')}">${esc(value)}</textarea>`;
      else input = `<input name="${name}" type="${o.type || 'text'}" ${o.type === 'number' ? 'step="any" min="0" inputmode="decimal"' : ''} value="${esc(value)}" placeholder="${esc(o.ph || '')}" ${o.req ? 'required' : ''}>`;
      return `<label class="na-fld ${o.cls || ''}"><span>${esc(label)}</span>${input}${o.hint ? `<i>${esc(o.hint)}</i>` : ''}</label>`;
    }

    /* ---------- sharing ---------- */
    function share(text) {
      if (navigator.share && /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent)) { navigator.share({ text }).catch(() => {}); return; }
      window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener');
    }
    function copy(text) {
      if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => toast('Copied — paste it into WhatsApp'), () => toast('Could not copy'));
    }

    /* ---------- layout ---------- */
    const TABS = [['today', 'Today', 'Today'], ['month', 'Month', 'Month'], ['pay', 'Pay', 'Pay'], ['staff', 'Staff', 'Staff'], ['invoices', 'Invoices', 'Invoices'], ['settings', 'Settings', 'Settings']];
    const TAB_ICON = {
      invoices: '<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4M9 11h7M9 15h7M9 19h4"/>',
      today: '<path d="M8 3v3M16 3v3"/><rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="m8.5 13 2.5 2.5 4.5-5"/>',
      month: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v3M16 3v3M8 14h.01M12 14h.01M16 14h.01M8 17.5h.01M12 17.5h.01"/>',
      pay: '<rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 10.5h18M7 15h3"/>',
      staff: '<circle cx="9" cy="8.5" r="3.2"/><path d="M3.5 19.5c.4-3.3 2.600-5 5.500-5s5.100 1.700 5.500 5"/><path d="M16 5.600a3 3 0 0 1 0 5.800M17.800 14.800c1.600.700 2.500 2.200 2.700 4.700"/>',
      settings: '<circle cx="12" cy="12" r="3"/><path d="M12 3v2.500M12 18.500V21M3 12h2.500M18.500 12H21M5.600 5.600l1.800 1.800M16.600 16.600l1.800 1.800M5.600 18.400l1.800-1.800M16.600 7.400l1.800-1.800"/>',
    };
    const tabIcon = (k) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.800" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${TAB_ICON[k]}</svg>`;
    function render() {
      wasGated = gated();
      if (wasGated) { closeModal(); gateScreen(); return; }
      el.innerHTML = `
        <header class="na-top">
          <div class="na-brand"><span class="na-logo">NMS</span><span><b>${esc(data.settings.business)}</b><i>${cloudLine()}</i></span></div>

        </header>
        <main class="na-main"></main>
          <nav class="na-tabs" aria-label="Sections">${TABS.map(([k, l, sh]) => `<button type="button" data-a="tab" data-k="${k}" class="${ui.tab === k ? 'on' : ''}" ${ui.tab === k ? 'aria-current="page"' : ''}>${tabIcon(k)}<span class="na-long">${l}</span><span class="na-short">${sh}</span></button>`).join('')}</nav>`;
      const main = el.querySelector('.na-main');
      if (!data.employees.length && !['settings', 'staff', 'invoices'].includes(ui.tab)) ui.tab = 'staff';
      ({ today: viewToday, month: viewMonth, pay: viewPay, staff: viewStaff, invoices: viewInvoices, settings: viewSettings })[ui.tab](main);
      if (ui.tab === 'month') { const sc = main.querySelector('.na-scroll'), td = main.querySelector('.na-grid th.td'); if (sc && td) sc.scrollLeft = Math.max(0, td.offsetLeft - sc.clientWidth / 2); }
      el.querySelectorAll('.na-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.k === ui.tab));
    }
    /* first sign-in with a temporary password: choose your own before anything else */
    function forcePassword() {
      if (!cloud || gated() || !cloud.status().mustChange || el.querySelector('.na-modal.forced')) return;
      modal('Choose your own password', `<p>You signed in with a temporary password. Choose your own now — only you will know it.</p>
        <div class="na-form">${field('New password (at least 8 characters)', 'pw', '', { type: 'password', req: true })}${field('Type it again', 'pw2', '', { type: 'password', req: true })}</div>`, (f, form) => {
        if (f.pw.length < 8) { toast('Use at least 8 characters'); return false; }
        if (f.pw !== f.pw2) { toast('The two passwords are not the same'); return false; }
        const btn = form.querySelector('footer .primary'); btn.disabled = true; btn.textContent = 'Saving…';
        cloud.setPassword(f.pw).then(() => { closeModal(); toast('Password saved'); render(); }, (e) => { btn.disabled = false; btn.textContent = 'Save password'; toast(e.message); });
        return false;
      }, 'Save password');
      const m = el.querySelector('.na-modal');
      m.classList.add('forced');
      m.querySelectorAll('[data-a="close"]').forEach((b) => b.remove());
      m.querySelector('input[type=password]').setAttribute('autocomplete', 'new-password');
    }

    /* ---------- daily register ---------- */
    const MAIN_MARKS = ['P', 'L', 'H', 'A'];
    const FULL_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    /* who is due to be paid today or soon, or is still owed from an earlier pay day */
    function payReminders() {
      const now = C.localToday(), out = [];
      for (const e of activeStaff()) {
        const a = C.account(data, e, now);
        const last = a.periods[a.periods.length - 1];
        if (a.owed > 0.004) out.push({ e, amt: a.owed, why: last && last.end === now ? 'pay day today' : 'still owed from an earlier pay day', urgent: true });
        else if (a.current && a.current.daysToPay <= 1) out.push({ e, amt: a.nextPay, why: a.current.daysToPay === 0 ? 'pay day today' : 'pay day tomorrow', urgent: a.current.daysToPay === 0 });
      }
      return out;
    }
    const SHORT = { P: 'Present', L: 'Late', H: 'Half day', A: 'Absent', S: 'Sick', V: 'Leave', O: 'Day off' };
    function viewToday(main) {
      const d = ui.day, isToday = d === C.localToday();
      const sum = C.daySummary(data, d);
      const closed = data.closed[d];
      const staff = activeStaff();
      main.innerHTML = `
        <div class="na-dayhead">
          <button type="button" class="na-round" data-a="day" data-n="-1" aria-label="Previous day">‹</button>
          <label class="na-daytitle"><span>${isToday ? 'Today · ' : ''}${C.DAY_NAMES[C.dow(d)]}</span><b>${+d.slice(8)} ${FULL_MONTHS[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}</b><input type="date" value="${d}" data-a-change="day-pick" aria-label="Pick a date"></label>
          <button type="button" class="na-round" data-a="day" data-n="1" aria-label="Next day">›</button>
        </div>
        ${isToday ? '' : '<div class="na-center"><button type="button" class="na-btn sm" data-a="day-today">← Back to today</button></div>'}
        ${isToday && staff.length ? (() => {
          const rem = payReminders(), due = rem.filter((x) => x.urgent), total = round2(due.reduce((t, x) => t + x.amt, 0));
          return rem.length ? `<section class="na-card na-remind">
            <div class="na-remind-head"><span><b>💰 Pay to do</b>${due.length ? `<i>${due.length} to pay now · <strong>${money(total)}</strong></i>` : '<i>Nothing due yet</i>'}</span><button type="button" class="na-btn sm ghost" data-a="tab" data-k="pay">Open Pay ›</button></div>
            ${rem.slice(0, 6).map((x) => `<button type="button" class="na-remind-row ${x.urgent ? 'urgent' : ''}" data-a="pay" data-e="${x.e.id}"><span><b>${esc(x.e.name)}</b><i>${x.why}</i></span><strong>${money(x.amt)}</strong></button>`).join('')}
            ${rem.length > 6 ? `<p class="na-hint na-pad-x">…and ${rem.length - 6} more under Pay.</p>` : ''}
            ${due.length ? `<div class="na-remind-foot"><button type="button" class="na-btn primary" data-a="pay-all">✓ Paid everyone (${money(total)})</button><button type="button" class="na-btn" data-a="pay-list">Share list</button></div>` : ''}
          </section>` : '';
        })() : ''}
        ${isToday && I && invList().length ? (() => {
          const a = I.summary(invList(), 'in', C.localToday()), b = I.summary(invList(), 'out', C.localToday());
          const rows = [];
          if (a.overdue > 0) rows.push(`<button type="button" class="na-remind-row urgent" data-a="inv-goto" data-k="in"><span><b>Customers owe — overdue</b><i>${a.overdueCount} invoice${a.overdueCount === 1 ? '' : 's'} to chase</i></span><strong>${money(a.overdue)}</strong></button>`);
          const due = round2(b.overdue + b.dueSoon);
          if (due > 0) rows.push(`<button type="button" class="na-remind-row ${b.overdue ? 'urgent' : ''}" data-a="inv-goto" data-k="out"><span><b>Suppliers to pay</b><i>${b.overdue ? 'overdue or ' : ''}due within 7 days</i></span><strong>${money(due)}</strong></button>`);
          return rows.length ? `<section class="na-card na-remind"><div class="na-remind-head"><span><b>📄 Invoices</b></span><button type="button" class="na-btn sm ghost" data-a="tab" data-k="invoices">Open ›</button></div>${rows.join('')}</section>` : '';
        })() : ''}
        ${closed ? `<div class="na-card na-pad na-closed"><b>Shop closed — ${esc(closed)}</b><p>Nobody is expected. Salaries are not reduced; daily-rate staff are not paid for the day. Anyone who still came in can be marked below and is paid an extra day.</p></div>` : `
        <div class="na-tally">${STATUS_ORDER.filter((k) => sum.counts[k]).map((k) => `<span class="na-s s-${k}">${SHORT[k]} <b>${sum.counts[k]}</b></span>`).join('')}${sum.missing ? `<span class="na-s s-none">To mark <b>${sum.missing}</b></span>` : sum.auto ? `<span class="na-s s-done">${sum.auto} present automatically</span>` : staff.length ? '<span class="na-s s-done">Everyone marked ✓</span>' : ''}</div>`}
        <div class="na-quick">
          ${closed ? '' : sum.missing ? `<button type="button" class="na-btn primary" data-a="all-present">✓ Mark everyone else present (${sum.missing})</button>` : sum.auto ? '<div class="na-done">✓ Everyone counts as present — tap only who was absent, late or off</div>' : staff.length ? '<div class="na-done">✓ Everyone is marked for this day</div>' : ''}
          <button type="button" class="na-btn wa" data-a="share-day">WhatsApp</button>
          <button type="button" class="na-btn" data-a="closed">${closed ? 'Shop open after all' : 'Shop closed'}</button>
        </div>
        <section class="na-list">
          ${staff.length ? staff.map((e) => {
            const auto = C.autoPresent(data, e, d);
            const m = auto ? { ...(C.getMark(data, d, e.id) || {}), s: 'P', auto: true } : C.getMark(data, d, e.id) || {};
            const exp = C.expected(data, e, d);
            const extra = [num(m.ot) ? `+${num(m.ot)} h overtime` : '', m.note].filter(Boolean).map(esc).join(' · ');
            const moreOn = m.s && !MAIN_MARKS.includes(m.s);
            return `<div class="na-card na-row ${!exp && !m.s ? 'na-off' : ''}">
              <div class="na-who"><b>${esc(e.name)}${C.isWage(e) ? ' <span class="na-wage">Wage</span>' : ''}</b><i>${esc(e.role || '')}${auto ? `${e.role ? ' · ' : ''}<span class="na-autotag">present automatically</span>` : ''}${C.isWage(e) && exp && !m.s && d <= C.localToday() ? `${e.role ? ' · ' : ''}<span class="na-wagetag">tap Present if they came in</span>` : ''}${exp ? '' : `${e.role ? ' · ' : ''}${closed ? 'shop closed' : e.startDate > d ? 'not started yet' : 'day off'}`}${extra ? `${e.role || !exp ? ' · ' : ''}<em>${extra}</em>` : ''}</i></div>
              <div class="na-seg" role="group" aria-label="Attendance for ${esc(e.name)}">
                ${MAIN_MARKS.map((k) => `<button type="button" class="s-${k} ${m.s === k ? 'on' : ''} ${m.s === k && m.auto ? 'auto' : ''}" data-a="mark" data-e="${e.id}" data-s="${k}" aria-pressed="${m.s === k}" title="${STATUS[k].label}">${k === 'H' ? 'Half' : SHORT[k]}</button>`).join('')}
                <button type="button" class="na-more ${moreOn ? `on s-${m.s}` : ''}" data-a="mark-sheet" data-e="${e.id}" aria-label="More for ${esc(e.name)}">${moreOn ? SHORT[m.s] : 'More'}</button>
              </div>
            </div>`;
          }).join('') : '<div class="na-card"><div class="na-empty"><b>No staff yet.</b><p>Add your workers under Staff first.</p><button type="button" class="na-btn primary" data-a="tab" data-k="staff">Go to Staff</button></div></div>'}
        </section>
        <p class="na-hint na-center">Tap to mark, tap again to clear. <b>More</b> has sick, leave, day off, overtime and a note. Everything saves by itself.</p>`;
    }
    function markSheet(empId) {
      const e = empById(empId), m = C.getMark(data, ui.day, empId) || {};
      modal(`${e.name} — ${fmtDate(ui.day, true)}`, `
        <div class="na-moregrid">${['S', 'V', 'O'].map((k) => `<button type="button" class="na-morebtn s-${k} ${m.s === k ? 'on' : ''}" data-a="mark-more" data-e="${empId}" data-s="${k}">${STATUS[k].label}</button>`).join('')}
          <button type="button" class="na-morebtn" data-a="mark-more" data-e="${empId}" data-s="">Clear</button></div>
        <p class="na-hint">${C.isWage(e) ? 'Wage worker: sick days, leave and days off are not paid.' : 'Permanent: sick days and leave are paid; a day off is not deducted.'}</p>
        <div class="na-form g2" style="margin-top:14px">
          ${field('Overtime (hours)', 'ot', num(m.ot) || '', { type: 'number', ph: '0' })}
          ${field('Note', 'note', m.note || '', { ph: 'e.g. taxi late, doctor' })}
        </div>`, (f) => {
        C.setMark(data, ui.day, empId, { ot: round2(num(f.ot)), note: (f.note || '').trim() });
        save(); render();
      }, 'Save');
    }

    /* ---------- month sheet ---------- */
    function viewMonth(main) {
      const [y, m] = ui.month.split('-').map(Number);
      const n = C.daysInMonth(y, m - 1);
      const days = Array.from({ length: n }, (_, i) => `${ui.month}-${String(i + 1).padStart(2, '0')}`);
      const staff = activeStaff();
      const now = C.localToday();
      main.innerHTML = `
        <div class="na-head">
          <div class="na-daynav">
            <button type="button" class="na-btn sm" data-a="month" data-n="-1" aria-label="Previous month">‹</button>
            <input type="month" class="na-date" value="${ui.month}" data-a-change="month-pick">
            <button type="button" class="na-btn sm" data-a="month" data-n="1" aria-label="Next month">›</button>
          </div>
          <div class="na-actions"><button type="button" class="na-btn" data-a="print-month">Print</button></div>
        </div>
        <h1 class="na-h1">${C.MONTHS[m - 1]} ${y}</h1>
        <section class="na-card na-scroll">
          <table class="na-grid">
            <thead><tr><th class="na-sticky">Employee</th>${days.map((d) => `<th class="${data.closed[d] ? 'cl' : ''} ${d === now ? 'td' : ''}" title="${data.closed[d] ? esc(data.closed[d]) : ''}"><i>${C.DAY_NAMES[C.dow(d)][0]}</i>${+d.slice(8)}</th>`).join('')}<th>Present</th><th>Late</th><th>Half</th><th>Absent</th><th>Sick/leave</th><th>OT h</th></tr></thead>
            <tbody>${staff.map((e) => {
              const t = { P: 0, L: 0, H: 0, A: 0, SV: 0, ot: 0 };
              const cells = days.map((d) => {
                const autoP = C.autoPresent(data, e, d, now);
                const mk = autoP ? { ...(C.getMark(data, d, e.id) || {}), s: 'P', auto: true } : C.getMark(data, d, e.id);
                const exp = C.expected(data, e, d);
                if (mk) { t.ot += num(mk.ot); if (mk.s === 'S' || mk.s === 'V') t.SV++; else if (t[mk.s] !== undefined) t[mk.s]++; }
                const s = mk && mk.s;
                const missing = !s && exp && d <= now && d >= (data.settings.since || '');
                return `<td class="c ${s ? 's-' + s : ''} ${autoP ? 'auto' : ''} ${!exp && !s ? 'off' : ''} ${missing ? 'miss' : ''}" data-a="cell" data-e="${e.id}" data-d="${d}" title="${esc(fmtDate(d, true))}: ${autoP ? 'Present (automatic)' : s ? STATUS[s].label : missing ? 'not marked' : exp ? '' : 'not expected'}${mk && mk.note ? ' — ' + esc(mk.note) : ''}">${s || (missing ? '·' : '')}</td>`;
              }).join('');
              return `<tr><th class="na-sticky">${esc(e.name)}</th>${cells}<td class="t">${t.P + t.L}</td><td class="t">${t.L}</td><td class="t">${t.H}</td><td class="t ${t.A ? 'bad' : ''}">${t.A}</td><td class="t">${t.SV}</td><td class="t">${round2(t.ot) || ''}</td></tr>`;
            }).join('')}</tbody>
          </table>
        </section>
        <p class="na-hint">Tap a square to change it: Present → Late → Half day → Absent → Sick → Leave → Day off → back to start. Light green = present automatically. A dot means a working day nobody has marked yet. Grey columns are days the shop was closed.</p>
        <div class="na-legend">${STATUS_ORDER.map((k) => `<span><b class="c s-${k}">${k}</b>${STATUS[k].label}</span>`).join('')}</div>`;
    }

    /* ---------- pay ---------- */
    /* ---------- pay: a running account per person — pay any amount, any day ---------- */
    function scheduleText(e) {
      const fixed = e.schedule === 'monthdays' && e.payType !== 'daily' && C.payDaysOf(e).every((d) => C.payAmountsOf(e)[d]);
      if (fixed) return `${C.payDaysOf(e).map((d) => `${money(C.payAmountsOf(e)[d])} on the ${d >= 31 ? 'last day' : ordinal(d)}`).join(' · ')} (${money(C.monthlyOf(e))} a month)`;
      const amt = e.payType === 'daily' ? `${money(num(e.rate))} a day` : e.schedule === 'monthdays' || e.schedule === 'monthly' ? `${money(num(e.rate))} a month`
        : e.schedule === 'weekly' ? `${money(num(e.rate))} a week` : `${money(num(e.rate))} every two weeks`;
      return `${amt} · paid ${payDayText(e)}`;
    }
    /* whole rands without the cents, so the at-a-glance table fits on a phone */
    const moneyC = (n) => (Math.abs(n - Math.round(n)) < 0.005 ? money(Math.round(n)).replace(/\.00$/, '') : money(n));
    const owedText = (a) => (a.owed > 0.004 ? moneyC(a.owed) : a.owed < -0.004 ? `${moneyC(-a.owed)} ahead` : 'Paid up ✓');
    function viewPay(main) {
      const now = C.localToday();
      const rows = activeStaff().map((e) => ({ e, a: C.account(data, e, now) }));
      const t = rows.reduce((x, { a }) => ({ earned: x.earned + a.earned, paid: x.paid + a.paid, owed: x.owed + Math.max(0, a.owed), month: x.month + a.paidThisMonth }), { earned: 0, paid: 0, owed: 0, month: 0 });
      const next = rows.filter(({ a }) => a.current).sort((x, y) => x.a.current.end.localeCompare(y.a.current.end))[0];
      main.innerHTML = `
        <h1 class="na-h1">Pay</h1>
        ${rows.length ? `<section class="na-card na-totals">
          <div class="na-card-head"><h3 class="na-h3">Everyone at a glance</h3><span class="na-hint">Tap a name for details</span></div>
          <div class="na-scroll"><table class="na-sum"><thead><tr><th>Name</th><th class="r">Earned</th><th class="r">Paid</th><th class="r">To pay</th></tr></thead><tbody>
          ${rows.map(({ e, a }) => {
            const pct = a.earned > 0 ? Math.min(100, Math.round((a.paid / a.earned) * 100)) : a.paid > 0 ? 100 : 0;
            return `<tr data-a="pay-jump" data-e="${e.id}"><td><b>${esc(e.name)}</b><span class="na-bar" title="${pct}% paid"><i style="width:${pct}%"></i></span></td>
              <td class="r">${moneyC(a.earned)}</td><td class="r">${moneyC(a.paid)}</td><td class="r ${a.owed > 0.004 ? 'owe' : 'ok'}"><b>${owedText(a)}</b></td></tr>`;
          }).join('')}</tbody>
          <tfoot><tr><td>Total</td><td class="r">${moneyC(t.earned)}</td><td class="r">${moneyC(t.paid)}</td><td class="r owe">${moneyC(t.owed)}</td></tr></tfoot></table></div>
          <p class="na-hint na-pad-x">Earned = every pay day so far${data.settings.since ? `, since ${fmtDate(data.settings.since)}` : ''}. Paid = everything handed over, on pay day or in between.</p>
        </section>
        <div class="na-stats na-stats-pay">
          <div class="na-stat hero"><span>Still to pay now</span><b>${money(t.owed)}</b><i>${rows.filter(({ a }) => a.owed > 0.004).length} of ${rows.length} people owed money</i></div>
          <div class="na-stat"><span>Paid this month</span><b>${money(t.month)}</b><i>${C.MONTHS[+now.slice(5, 7) - 1]} ${now.slice(0, 4)}</i></div>
          ${next ? `<div class="na-stat"><span>Next pay day</span><b>${fmtDate(next.a.current.end).replace(/ \d{4}$/, '')}</b><i>${esc(next.e.name)} · ${money(next.a.nextPay)}</i></div>` : ''}
        </div>
        ${rows.map(({ e, a }) => payCard(e, a)).join('')}` : '<section class="na-card"><div class="na-empty"><b>No staff yet.</b><p>Add your workers under Staff.</p></div></section>'}
        <p class="na-hint">Pay any amount on any day — on pay day, part of it, or in between. It all comes off what they have earned, and paying early simply lowers the next pay. Permanent staff: an absent day comes off at (monthly salary × 12 ÷ 52) ÷ 6 — e.g. R192.31 a day on R5,000 a month; a half day is half of that. Wage / part-time workers: only the days they worked are paid (Present or Late; a half day pays half) — no formula, and sick days or leave are not paid.</p>`;
    }
    function payCard(e, a) {
      const r = a.current;
      const pct = a.earned > 0 ? Math.min(100, Math.round((a.paid / a.earned) * 100)) : a.paid > 0 ? 100 : 0;
      const c = r ? r.counts : null;
      const pill = a.owed > 0.004 ? `<span class="na-pill bad">To pay ${money(a.owed)}</span>` : a.owed < -0.004 ? `<span class="na-pill">${money(-a.owed)} ahead</span>` : '<span class="na-pill ok">Paid up ✓</span>';
      return `<section class="na-card na-pay" id="pay-${e.id}">
        <div class="na-pay-head"><div><b>${esc(e.name)}</b><i>${esc(e.role ? e.role + ' · ' : '')}${scheduleText(e)}</i></div>${pill}</div>
        <div class="na-acct">
          <div><span>Earned</span><b>${money(a.earned)}</b></div>
          <div><span>Paid</span><b>${money(a.paid)}</b></div>
          <div class="${a.owed > 0.004 ? 'owe' : 'ok'}"><span>${a.owed < -0.004 ? 'Paid ahead' : 'To pay now'}</span><b>${money(Math.abs(a.owed))}</b></div>
        </div>
        <div class="na-pad-x"><span class="na-bar big" title="${pct}% of earnings paid"><i style="width:${pct}%"></i></span></div>
        ${r ? `<p class="na-next na-pad-x">Next pay day <b>${fmtDate(r.end, true)}</b>${r.daysToPay === 0 ? ' (today)' : r.daysToPay === 1 ? ' (tomorrow)' : ` (in ${r.daysToPay} days)`}: <b>${money(a.nextPay)}</b>
          <span class="na-hint">${a.owed > 0.004 ? `${money(a.owed)} still owed + ` : a.owed < -0.004 ? `${money(r.earned)} this period − ${money(-a.owed)} paid ahead` : ''}${a.owed > 0.004 || Math.abs(a.owed) <= 0.004 ? `${money(r.earned)} this period${c.upcoming ? (e.payType === 'daily' ? ' so far' : ', if there are no more absences') : ''}` : ''}</span></p>` : ''}
        ${r ? `<details class="na-more-info na-pad-x"><summary>This period: ${fmtDate(r.start)} – ${fmtDate(r.end)}</summary>
          <div class="na-counts"><span class="s-P">Present <b>${c.P + c.L}</b></span>${c.L ? `<span class="s-L">Late <b>${c.L}</b></span>` : ''}<span class="s-H">Half <b>${c.H}</b></span><span class="s-A">Absent <b>${c.A}</b></span>${c.S ? `<span class="s-S">Sick <b>${c.S}</b></span>` : ''}${c.V ? `<span class="s-V">Leave <b>${c.V}</b></span>` : ''}${c.extra ? `<span>Extra days <b>${c.extra}</b></span>` : ''}${c.otHours ? `<span>Overtime <b>${round2(c.otHours)} h</b></span>` : ''}</div>
          ${c.unrecorded ? `<p class="na-warn">${c.unrecorded} working day(s) not marked yet: ${r.unrecordedDates.slice(0, 6).map((d) => `<a href="#" data-a="goto-day" data-d="${d}">${fmtDate(d, true)}</a>`).join(', ')}${r.unrecordedDates.length > 6 ? '…' : ''}</p>` : ''}
          <table class="na-lines">${r.lines.filter((l) => l.kind !== 'adv').map((l) => `<tr><td>${esc(l.label)}</td><td class="${l.amount < 0 ? 'neg' : ''}">${money(l.amount)}</td></tr>`).join('')}
            <tr class="tot"><td>Earned this period</td><td>${money(r.earned)}</td></tr></table></details>` : ''}
        <details class="na-more-info na-pad-x"><summary>Payments (${a.payments.length})${a.payments.length ? ` · last ${fmtDate(a.payments[0].date)}` : ''}</summary>
          ${a.payments.length ? `<table class="na-lines">${a.payments.slice(0, 40).map((x) => `<tr><td>${fmtDate(x.date, true)}<span class="na-hint"> · ${esc(x.method || 'Paid')}${x.note ? ' · ' + esc(x.note) : ''}</span></td><td>${money(x.amount)}</td><td class="na-del"><button type="button" class="na-x sm" data-a="del-pay" data-id="${x.id}" data-k="${x.kind}" aria-label="Remove this payment">×</button></td></tr>`).join('')}</table>` : '<p class="na-hint">Nothing paid yet.</p>'}
        </details>
        <div class="na-pay-foot">
          <button type="button" class="na-btn sm wa" data-a="slip-pdf" data-e="${e.id}">Send pay slip</button>
          <button type="button" class="na-btn sm" data-a="slip" data-e="${e.id}">Print</button>
          <button type="button" class="na-btn primary" data-a="pay" data-e="${e.id}">Pay ${esc(e.name.split(' ')[0])}</button>
        </div>
      </section>`;
    }
    /* the period a pay slip is for: the last one whose pay day has come, else the current one */
    function slipFor(empId) {
      const e = empById(empId), a = C.account(data, e, C.localToday());
      return { e, a, r: a.periods[a.periods.length - 1] || a.current };
    }
    function payModal(empId) {
      const e = empById(empId), a = C.account(data, e, C.localToday());
      const sugg = [];
      if (a.owed > 0.004) sugg.push(['Still owed', a.owed]);
      if (a.current && a.nextPay > 0.004 && Math.abs(a.nextPay - a.owed) > 0.004) sugg.push([`Up to ${fmtDate(a.current.end).replace(/ \d{4}$/, '')}`, a.nextPay]);
      modal(`Pay ${e.name}`, `
        <div class="na-acct small"><div><span>Earned</span><b>${money(a.earned)}</b></div><div><span>Paid</span><b>${money(a.paid)}</b></div><div class="${a.owed > 0.004 ? 'owe' : 'ok'}"><span>${a.owed < -0.004 ? 'Paid ahead' : 'To pay now'}</span><b>${money(Math.abs(a.owed))}</b></div></div>
        ${sugg.length ? `<div class="na-chips">${sugg.map(([l, v]) => `<button type="button" class="na-btn sm" data-a="pay-fill" data-v="${round2(v)}">${l}: ${money(v)}</button>`).join('')}</div>` : ''}
        <div class="na-form g2" style="margin-top:12px">
          ${field('Amount', 'net', a.owed > 0.004 ? round2(a.owed) : '', { type: 'number', req: true, ph: '0.00' })}
          ${field('Date', 'paidOn', C.localToday(), { type: 'date' })}
          ${field('How', 'method', 'Cash', { options: [['Cash', 'Cash'], ['Bank transfer', 'Bank transfer'], ['EFT', 'EFT'], ['Other', 'Other']] })}
          ${field('Note (optional)', 'note', '', { ph: 'e.g. part of wages, advance' })}
        </div>
        <p class="na-hint">Any amount, any day: part of the wages, the full amount, or money in between pay days. It comes off what is owed; paying more than is owed now lowers the next pay.</p>`, (f) => {
        if (num(f.net) <= 0) { toast('Enter an amount'); return false; }
        data.payments.push({ id: C.uid(), empId: e.id, paidOn: f.paidOn || C.localToday(), method: f.method, note: (f.note || '').trim(), net: round2(num(f.net)) });
        save(); toast(`${money(num(f.net))} paid to ${e.name}`); render();
        const card = el.querySelector('#pay-' + e.id); if (card) card.scrollIntoView({ block: 'nearest' });
      }, 'Record payment');
    }

    /* pay slip, printed on its own page */
    function printSlip(empId) {
      const { e, a, r } = slipFor(empId);
      if (!r) { toast('No pay period yet'); return; }
      const c = r.counts, s = data.settings;
      const paidIn = a.payments.filter((x) => x.date >= r.start && x.date <= C.addDays(r.end, 6)).slice().reverse();
      printHTML(`<div class="nap-slip">
        <header><div><h1>${esc(s.business)}</h1>${s.phone ? `<p>${esc(s.phone)}</p>` : ''}</div><div class="r"><h2>Pay slip</h2><p>${fmtDate(r.start)} – ${fmtDate(r.end)}</p></div></header>
        <table class="kv"><tr><th>Employee</th><td>${esc(e.name)}</td><th>Role</th><td>${esc(e.role || '—')}</td></tr>
          <tr><th>ID no</th><td>${esc(e.idNo || '—')}</td><th>Paid</th><td>${esc(payDayText(e))}</td></tr></table>
        <h3>Attendance</h3>
        <table class="kv"><tr><th>Working days</th><td>${c.expected}</td><th>Present</th><td>${c.P + c.L}${c.L ? ` (late ${c.L})` : ''}</td></tr>
          <tr><th>Half days</th><td>${c.H}</td><th>Absent</th><td>${c.A}</td></tr>
          <tr><th>Sick / leave</th><td>${c.S} / ${c.V}</td><th>Overtime</th><td>${round2(c.otHours)} h</td></tr></table>
        <h3>Earned</h3>
        <table class="lines">${r.lines.filter((l) => l.kind !== 'adv').map((l) => `<tr><td>${esc(l.label)}</td><td>${money(l.amount)}</td></tr>`).join('')}
          <tr class="tot"><td>Earned this period</td><td>${money(round2(r.gross - r.latePen))}</td></tr></table>
        <h3>Paid</h3>
        <table class="lines">${paidIn.map((x) => `<tr><td>${fmtDate(x.date)} · ${esc(x.method || 'Paid')}${x.note ? ' — ' + esc(x.note) : ''}</td><td>${money(x.amount)}</td></tr>`).join('') || '<tr><td>Nothing paid in this period</td><td></td></tr>'}</table>
        <h3>Account</h3>
        <table class="lines"><tr><td>Earned in total</td><td>${money(a.earned)}</td></tr><tr><td>Paid in total</td><td>${money(a.paid)}</td></tr>
          <tr class="tot"><td>${a.owed < -0.004 ? 'Paid ahead' : 'Still to pay'}</td><td>${money(Math.abs(a.owed))}</td></tr></table>
        <div class="sign"><div>Employer</div><div>Employee — received</div></div>
      </div>`, `Pay slip ${e.name} ${r.end}`);
    }
    /* pay slip as a PDF file, made on the phone (no internet needed) */
    function slipPdf(empId) {
      const { e, a, r } = slipFor(empId);
      if (!r || !root.NMSPdf) return null;
      const P = root.NMSPdf.create(), s = data.settings, c = r.counts, today = C.localToday();
      const L = 40, R = 555, CW = R - L;
      const NAVY = '#111a3a', INK = '#0f172a', MUTED = '#5b6577', FAINT = '#94a3b8', LINE = '#dfe4ee', SOFT = '#f3f5fb';
      const ACC = '#4058ff', VIO = '#7b4dff', RED = '#e11d48', GREEN = '#16a34a';
      const COL = { P: '#16a34a', L: '#d97706', H: '#7c3aed', A: '#e11d48', S: '#0284c7', V: '#0d9488', O: '#64748b' };
      const daily = e.payType === 'daily';
      const earned = round2(r.gross - r.latePen);
      const initials = e.name.split(/\s+/).filter(Boolean).map((w) => w[0]).join('').toUpperCase().slice(0, 3) || 'EMP';
      const slipNo = `NMS-${initials}-${r.end.replace(/-/g, '')}`;

      // ---- the money for this slip: brought forward + earned − paid = balance ----
      const winEnd = C.addDays(r.end, 3); // payments made up to three days after pay day count for this slip
      const before = a.periods.filter((p) => p.end < r.start).reduce((t, p) => t + p.earned, 0);
      const paidBefore = a.payments.filter((x) => x.date < r.start).reduce((t, x) => t + x.amount, 0);
      const bf = round2(a.opening + before - paidBefore);
      const paidIn = a.payments.filter((x) => x.date >= r.start && x.date <= winEnd).slice().reverse();
      const paidSum = round2(paidIn.reduce((t, x) => t + x.amount, 0));
      const bal = round2(bf + earned - paidSum);
      const year = r.end.slice(0, 4);
      const ytdEarned = round2([...a.periods, ...(a.current ? [a.current] : [])].filter((p) => p.end.startsWith(year) && p.end <= r.end).reduce((t, p) => t + (p.earned ?? round2(p.gross - p.latePen)), 0));
      const ytdPaid = round2(a.payments.filter((x) => x.date.startsWith(year) && x.date <= winEnd).reduce((t, x) => t + x.amount, 0));

      // ---- header ----
      P.rect(0, 0, 595, 96, NAVY);
      P.rect(0, 96, 397, 5, ACC); P.rect(397, 96, 198, 5, VIO);
      P.rect(L, 24, 46, 46, ACC, 12);
      P.text(L + 23, 52, 'NMS', { size: 13, bold: true, color: '#ffffff', align: 'center' });
      P.text(L + 60, 44, P.fit(s.business, 19, true, 280), { size: 19, bold: true, color: '#ffffff' });
      P.text(L + 60, 62, [s.phone, 'Staff attendance & pay'].filter(Boolean).join('  ·  '), { size: 9.5, color: '#b9c3ea' });
      P.text(R, 44, 'PAY SLIP', { size: 21, bold: true, color: '#ffffff', align: 'right', spacing: 1.5 });
      P.text(R, 62, slipNo, { size: 9.5, color: '#b9c3ea', align: 'right' });

      // ---- slip facts ----
      let y = 114;
      P.rect(L, y, CW, 42, SOFT, 8);
      const facts = [['PAY PERIOD', `${fmtDate(r.start)} – ${fmtDate(r.end)}`], ['PAY DATE', fmtDate(r.end, true)], ['ISSUED', fmtDate(today)], ['PAID', payDayText(e).replace(/^on /, '')]];
      const fw = [168, 122, 92, 133];
      let fx = L + 12;
      facts.forEach(([t, v], i) => {
        P.text(fx, y + 17, t, { size: 7.5, bold: true, color: MUTED, spacing: 0.6 });
        P.text(fx, y + 32, P.fit(v, 10, true, fw[i] - 14), { size: 10, bold: true, color: INK });
        fx += fw[i];
      });
      y += 58;

      // ---- employee ----
      const sectionTitle = (t, right) => {
        P.text(L, y, t, { size: 8.5, bold: true, color: ACC, spacing: 0.8 });
        if (right) P.text(R, y, right, { size: 8.5, color: MUTED, align: 'right' });
        P.line(L, y + 6, R, y + 6, LINE, 0.8); y += 22;
      };
      sectionTitle('EMPLOYEE');
      const perPay = daily ? 0 : (r.lines[0] ? r.lines[0].amount : num(e.rate));
      const rateText = daily ? `${money(num(e.rate))} per day`
        : e.schedule === 'monthdays' ? `${money(C.monthlyOf(e))}/month · ${money(perPay)} this pay`
        : e.schedule === 'monthly' ? `${money(num(e.rate))} a month` : e.schedule === 'weekly' ? `${money(num(e.rate))} a week` : `${money(num(e.rate))} every two weeks`;
      const emp = [['Name', e.name], ['Job', e.role || '—'], ['ID number', e.idNo || '—'],
        ['Worker', daily ? 'Wage / part-time' : 'Permanent'], ['Rate', rateText], ['Day rate', r.dayRate ? money(r.dayRate) : '—'],
        ['Phone', e.phone || '—'], ['Started', e.startDate ? fmtDate(e.startDate) : '—'], ['Working days', (e.workDays || []).slice().sort().map((d) => C.DAY_NAMES[d].slice(0, 3)).join(' ') || '—']];
      const ew = CW / 3;
      emp.forEach(([t, v], i) => {
        const ex = L + (i % 3) * ew, ey = y + Math.floor(i / 3) * 27;
        P.text(ex, ey, t, { size: 8, color: MUTED });
        P.text(ex, ey + 13, P.fit(v, 10, true, ew - 12), { size: 10, bold: true, color: INK });
      });
      y += 3 * 27 + 4;

      // ---- attendance: one square per day ----
      sectionTitle('ATTENDANCE', `${fmtDate(r.start)} – ${fmtDate(r.end)}`);
      const days = [];
      C.eachDay(r.start, r.end, (d) => days.push(d));
      const gap = 3, cw = Math.min(40, (CW - gap * (days.length - 1)) / days.length);
      days.forEach((d, i) => {
        const autoP = C.autoPresent(data, e, d, today);
        const m = autoP ? { s: 'P' } : C.getMark(data, d, e.id), st = m && m.s, exp = C.expected(data, e, d), closed = data.closed[d];
        const cx = L + i * (cw + gap);
        P.text(cx + cw / 2, y, C.DAY_NAMES[C.dow(d)][0], { size: 6.5, color: FAINT, align: 'center' });
        let bg = '#ffffff', fg = FAINT, letter = '·';
        if (autoP) { bg = '#bbf7d0'; fg = '#166534'; letter = 'P'; }
        else if (st) { bg = COL[st] || MUTED; fg = '#ffffff'; letter = st; }
        else if (closed) { bg = '#e2e8f0'; fg = MUTED; letter = 'C'; }
        else if (!exp) { bg = '#f1f5f9'; fg = '#cbd5e1'; letter = '–'; }
        else if (d <= today) { bg = '#fff7e6'; fg = '#d97706'; letter = '?'; }
        P.rect(cx, y + 5, cw, 26, bg, 4);
        if (!st && exp && !closed) P.frame(cx + 0.4, y + 5.4, cw - 0.8, 25.2, d <= today ? '#f5c46b' : LINE, 0.6);
        P.text(cx + cw / 2, y + 16, String(+d.slice(8)), { size: cw < 16 ? 6 : 7, color: autoP ? '#166534' : st ? '#ffffff' : MUTED, align: 'center' });
        P.text(cx + cw / 2, y + 27, letter, { size: cw < 16 ? 7.5 : 8.5, bold: true, color: fg, align: 'center' });
      });
      y += 44;
      const tally = [['Working days', c.expected], ['Present', c.P + c.L], ['Late', c.L], ['Half', c.H], ['Absent', c.A], ['Sick', c.S], ['Leave', c.V], ['Overtime', `${round2(c.otHours)} h`]];
      const tw = CW / tally.length;
      tally.forEach(([t, v], i) => {
        P.text(L + i * tw, y, t, { size: 7.5, color: MUTED });
        P.text(L + i * tw, y + 14, String(v), { size: 11, bold: true, color: t === 'Absent' && c.A ? RED : INK });
      });
      y += 24;
      P.text(L, y, 'P present (light green: automatic) · L late · H half day · A absent · S sick · V leave · O day off · C shop closed · – not a working day · ? not marked', { size: 6.8, color: FAINT });
      y += 20;

      // ---- earnings and deductions ----
      sectionTitle('EARNINGS AND DEDUCTIONS');
      const X1 = L + 300, X2 = L + 405, X3 = R;
      P.rect(L, y - 12, CW, 18, SOFT, 4);
      P.text(L + 8, y, 'Description', { size: 8, bold: true, color: MUTED });
      P.text(X1, y, 'Days / hours', { size: 8, bold: true, color: MUTED, align: 'right' });
      P.text(X2, y, 'Rate', { size: 8, bold: true, color: MUTED, align: 'right' });
      P.text(X3 - 8, y, 'Amount', { size: 8, bold: true, color: MUTED, align: 'right' });
      y += 20;
      const q = (n) => String(round2(n)).replace(/\.0+$/, '');
      // the day rate exactly as the pay was worked out (not rounded), so every line adds up to the total
      const dr = r.dayRateExact;
      const rows = [];
      if (daily) {
        const paidDays = c.P + c.L + 0.5 * c.H;
        rows.push(['Days worked (half days count ½)', q(paidDays), money(dr), round2(paidDays * dr)]);
      } else {
        rows.push([perPay && e.schedule === 'monthdays' ? `Basic salary (${payDayText(e).replace(/^on /, '')})` : 'Basic salary for the period', '', '', perPay]);
        if (c.A) rows.push(['Less: absent (salary × 12 ÷ 52 ÷ 6 per day)', q(c.A), money(dr), -round2(c.A * dr)]);
        if (c.H) rows.push(['Less: half days (½ day each)', q(c.H), money(dr / 2), -round2(0.5 * c.H * dr)]);
        if (c.beforeStart) rows.push(['Less: working days before start date', q(c.beforeStart), money(dr), -round2(c.beforeStart * dr)]);
      }
      if (c.extra) rows.push(['Extra days worked on days off', q(c.extra), money(dr), round2(c.extra * dr)]);
      if (r.overtime) rows.push(['Overtime', `${q(c.otHours)} h`, money(num(e.otRate)), r.overtime]);
      if (r.latePen) rows.push(['Less: late arrivals', q(c.L), money(num(e.lateDeduct)), -r.latePen]);
      rows.forEach(([d, qty, rate, amt]) => {
        P.text(L + 8, y, P.fit(d, 9.5, false, 250), { size: 9.5, color: INK });
        if (qty !== '') P.text(X1, y, qty, { size: 9.5, color: INK, align: 'right' });
        if (rate) P.text(X2, y, rate, { size: 9.5, color: MUTED, align: 'right' });
        P.text(X3 - 8, y, money(round2(amt)), { size: 9.5, color: amt < 0 ? RED : INK, align: 'right' });
        P.line(L, y + 6, R, y + 6, LINE, 0.5, '1.5 2'); y += 16;
      });
      const grossE = round2(rows.filter((x) => x[3] > 0).reduce((t, x) => t + x[3], 0));
      const deduct = round2(-rows.filter((x) => x[3] < 0).reduce((t, x) => t + x[3], 0));
      y += 2;
      P.text(X2, y, 'Gross earnings', { size: 9, color: MUTED, align: 'right' }); P.text(X3 - 8, y, money(grossE), { size: 9.5, color: INK, align: 'right' }); y += 15;
      P.text(X2, y, 'Total deductions', { size: 9, color: MUTED, align: 'right' }); P.text(X3 - 8, y, deduct ? money(-deduct) : money(0), { size: 9.5, color: deduct ? RED : INK, align: 'right' }); y += 10;
      P.rect(X1 - 40, y, R - X1 + 40, 24, NAVY, 5);
      P.text(X1 - 30, y + 16, 'NET EARNED THIS PERIOD', { size: 8.5, bold: true, color: '#ffffff', spacing: 0.4 });
      P.text(X3 - 8, y + 16.5, money(earned), { size: 11.5, bold: true, color: '#ffffff', align: 'right' });
      y += 40;

      // ---- payments ----
      sectionTitle('PAYMENTS', `${fmtDate(r.start)} – ${fmtDate(winEnd)}`);
      // as many payment rows as fit above the account boxes (which must start by y 668)
      let room = Math.max(1, Math.floor((668 - 24 - y) / 16));
      if (paidIn.length > room) room = Math.max(1, room - 1);
      if (!paidIn.length) { P.text(L + 8, y, 'No payments in this period.', { size: 9.5, color: MUTED }); y += 18; }
      paidIn.slice(0, room).forEach((x) => {
        P.text(L + 8, y, fmtDate(x.date, true), { size: 9.5, color: INK });
        P.text(L + 120, y, x.method || 'Paid', { size: 9.5, color: MUTED });
        if (x.note) P.text(L + 210, y, P.fit(x.note, 9.5, false, 190), { size: 9.5, color: MUTED });
        P.text(X3 - 8, y, money(x.amount), { size: 9.5, color: INK, align: 'right' });
        P.line(L, y + 6, R, y + 6, LINE, 0.5, '1.5 2'); y += 16;
      });
      if (paidIn.length > room) { P.text(L + 8, y, `…and ${paidIn.length - room} more payment(s)`, { size: 9, color: MUTED }); P.text(X3 - 8, y, money(round2(paidIn.slice(room).reduce((t, x) => t + x.amount, 0))), { size: 9.5, color: INK, align: 'right' }); y += 17; }
      P.text(X2, y + 2, 'Total paid', { size: 9, color: MUTED, align: 'right' }); P.text(X3 - 8, y + 2, money(paidSum), { size: 10, bold: true, color: INK, align: 'right' });
      y += 22;

      // ---- account statement and year to date ----
      const by = Math.min(Math.max(y, 650), 668), bh = 98, w1 = 330, w2 = CW - w1 - 10;
      P.rect(L, by, w1, bh, SOFT, 9);
      P.text(L + 14, by + 18, 'ACCOUNT', { size: 8, bold: true, color: ACC, spacing: 0.8 });
      const acct = [['Brought forward', money(bf)], ['+ Earned this period', money(earned)], ['− Paid this period', money(paidSum)]];
      acct.forEach(([t, v], i) => { P.text(L + 14, by + 36 + i * 14, t, { size: 9, color: MUTED }); P.text(L + w1 - 14, by + 36 + i * 14, v, { size: 9.5, color: INK, align: 'right' }); });
      P.line(L + 14, by + 72, L + w1 - 14, by + 72, '#c7cfe2', 0.8);
      const owe = bal > 0.004, ahead = bal < -0.004;
      P.text(L + 14, by + 88, owe ? 'Balance still to pay' : ahead ? 'Paid ahead' : 'Balance', { size: 10, bold: true, color: INK });
      P.text(L + w1 - 14, by + 88.5, owe || ahead ? money(Math.abs(bal)) : `${money(0)} — paid up`, { size: 13, bold: true, color: owe ? RED : GREEN, align: 'right' });
      const yx = L + w1 + 10;
      P.rect(yx, by, w2, bh, NAVY, 9);
      P.text(yx + 14, by + 18, `YEAR TO DATE ${year}`, { size: 8, bold: true, color: '#b9c3ea', spacing: 0.8 });
      P.text(yx + 14, by + 40, 'Earned', { size: 9, color: '#b9c3ea' }); P.text(yx + w2 - 14, by + 40, money(ytdEarned), { size: 10.5, bold: true, color: '#ffffff', align: 'right' });
      P.text(yx + 14, by + 60, 'Paid', { size: 9, color: '#b9c3ea' }); P.text(yx + w2 - 14, by + 60, money(ytdPaid), { size: 10.5, bold: true, color: '#ffffff', align: 'right' });
      P.text(yx + 14, by + 84, `Balance today: ${a.owed < -0.004 ? money(-a.owed) + ' ahead' : money(Math.max(0, a.owed))}`, { size: 8.5, color: '#b9c3ea' });
      // paid stamp: the period is over and nothing is owed on it
      if (r.end <= today && !owe) {
        P.frame(L + w1 - 128, by - 30, 100, 32, '#16a34a', 2);
        P.text(L + w1 - 78, by - 9, 'PAID', { size: 18, bold: true, color: GREEN, align: 'center', spacing: 3 });
      }
      if (r.end > today) P.text(L, by + bh + 14, `This pay period is not over yet — amounts are as at ${fmtDate(today)}.`, { size: 8, color: MUTED });

      // ---- signatures and footer ----
      const sy = 790;
      P.line(L, sy, L + 200, sy, '#94a3b8', 0.8); P.text(L, sy + 12, `For ${s.business}`, { size: 8.5, color: MUTED });
      P.line(R - 200, sy, R, sy, '#94a3b8', 0.8); P.text(R - 200, sy + 12, `${e.name} — received`, { size: 8.5, color: MUTED });
      P.line(L, 818, R, 818, LINE, 0.6);
      P.text(L, 830, `${s.business} · Pay slip ${slipNo} · Confidential`, { size: 7.5, color: FAINT });
      P.text(R, 830, `Issued ${fmtDate(today)}`, { size: 7.5, color: FAINT, align: 'right' });
      const filename = `Pay slip ${e.name} ${r.end}.pdf`.replace(/[\\/:*?"<>|]+/g, '');
      return { bytes: P.output(`Pay slip - ${e.name} - ${fmtDate(r.start)} to ${fmtDate(r.end)}`), filename, name: e.name };
    }

    function printMonth() {
      const tbl = el.querySelector('.na-grid');
      printHTML(`<div class="nap-month"><h1>${esc(data.settings.business)} — attendance ${el.querySelector('.na-h1').textContent}</h1>${tbl.outerHTML}
        <p>${STATUS_ORDER.map((k) => `${k} = ${STATUS[k].label}`).join(' · ')}</p></div>`, 'Attendance ' + ui.month, true);
    }
    function printHTML(html, title, landscape) {
      let p = document.querySelector('.nms-print');
      if (!p) { p = document.createElement('div'); p.className = 'nms-print'; document.body.appendChild(p); }
      p.innerHTML = html;
      p.classList.toggle('landscape', !!landscape);
      document.body.classList.add('nms-printing');
      const old = document.title; document.title = title;
      setTimeout(() => {
        window.print();
        document.title = old;
        document.body.classList.remove('nms-printing');
      }, 50);
    }

    /* ---------- invoices: customers who owe us, and suppliers we owe ---------- */
    const I = root.NMSInvoices;
    const DIR_LABEL = { in: 'Customers owe us', out: 'We owe suppliers' };
    const invList = () => (data.invoices || (data.invoices = []));
    const invById = (id) => invList().find((x) => x.id === id);
    const pillOf = (st) => `<span class="na-pill ${st.key === 'paid' ? 'ok' : st.key === 'overdue' ? 'bad' : st.key === 'due' || st.key === 'soon' || st.key === 'disputed' ? 'warn' : ''}">${esc(st.label)}</span>`;
    function viewInvoices(main) {
      if (!I) { main.innerHTML = '<p class="na-hint">Invoices are not available.</p>'; return; }
      const now = C.localToday(), dir = ui.invDir || 'in', f = ui.invFilter || 'open', q = (ui.invQuery || '').trim().toLowerCase();
      const sum = I.summary(invList(), dir, now);
      const all = invList().filter((x) => x.dir === dir);
      const counts = { open: 0, overdue: 0, paid: 0, all: all.length };
      for (const x of all) { const st = I.statusOf(x, now); if (st.open) counts.open++; if (st.daysOverdue > 0 && st.open) counts.overdue++; if (!st.open) counts.paid++; }
      const list = all.filter((x) => {
        const st = I.statusOf(x, now);
        if (f === 'open' && !st.open) return false;
        if (f === 'overdue' && !(st.open && st.daysOverdue > 0)) return false;
        if (f === 'paid' && st.open) return false;
        return !q || [x.number, x.company, x.contact, x.reference, x.description].join(' ').toLowerCase().includes(q);
      }).sort((a, b) => (f === 'paid' ? (b.date || '').localeCompare(a.date || '') : (a.dueDate || a.date).localeCompare(b.dueDate || b.date)));
      const agingMax = Math.max(1, ...I.BUCKETS.map(([k]) => sum.aging[k]));
      main.innerHTML = `
        <div class="na-head"><h1 class="na-h1">Invoices</h1><button type="button" class="na-btn primary" data-a="inv-new">+ Add invoice</button></div>
        <div class="na-seg2 na-dirs" role="tablist">${['in', 'out'].map((k) => `<button type="button" role="tab" data-a="inv-dir" data-k="${k}" class="${dir === k ? 'on' : ''}" aria-selected="${dir === k}"><b>${DIR_LABEL[k]}</b><span>${money(I.summary(invList(), k, now).outstanding)}</span></button>`).join('')}</div>
        <div class="na-stats na-stats-pay">
          <div class="na-stat hero"><span>${dir === 'in' ? 'Owed to the shop' : 'The shop owes'}</span><b>${money(sum.outstanding)}</b><i>${sum.openCount} open invoice${sum.openCount === 1 ? '' : 's'}</i></div>
          <div class="na-stat"><span>Overdue</span><b class="${sum.overdue ? 'neg' : ''}">${money(sum.overdue)}</b><i>${sum.overdueCount} invoice${sum.overdueCount === 1 ? '' : 's'}</i></div>
          <div class="na-stat"><span>Due in 7 days</span><b>${money(sum.dueSoon)}</b><i>${dir === 'in' ? 'received' : 'paid'} this month ${money(sum.paidThisMonth)}</i></div>
        </div>
        ${sum.openCount ? `<section class="na-card na-pad"><h3 class="na-h3">How old is the money ${dir === 'in' ? 'owed to us' : 'we owe'}?</h3>
          <div class="na-aging">${I.BUCKETS.map(([k, l]) => `<div class="ag ag-${k}"><span>${l}</span><i><em style="width:${Math.round((sum.aging[k] / agingMax) * 100)}%"></em></i><b>${money(sum.aging[k])}</b></div>`).join('')}</div>
          ${dir === 'in' && sum.aging.d90p > 0 ? '<p class="na-warn">Money over 90 days overdue is at risk of never being paid — follow it up now.</p>' : ''}</section>` : ''}
        <div class="na-invbar">
          <div class="tabs-lite">${[['open', 'Outstanding'], ['overdue', 'Overdue'], ['paid', 'Paid'], ['all', 'All']].map(([k, l]) => `<button type="button" data-a="inv-filter" data-k="${k}" class="${f === k ? 'on' : ''}">${l} <i>${counts[k]}</i></button>`).join('')}</div>
          <div class="tabs-lite">${[['list', 'Invoices'], ['company', 'By company']].map(([k, l]) => `<button type="button" data-a="inv-view" data-k="${k}" class="${(ui.invView || 'list') === k ? 'on' : ''}">${l}</button>`).join('')}</div>
        </div>
        <input class="na-search" type="search" placeholder="Search invoice number, company, reference…" value="${esc(ui.invQuery || '')}" aria-label="Search invoices">
        ${(ui.invView || 'list') === 'company' ? companyList(dir, sum) : `<section class="na-list">${list.length ? list.map((x) => invRow(x, now)).join('') : `<div class="na-card"><div class="na-empty"><b>${all.length ? 'Nothing here.' : dir === 'in' ? 'No invoices yet.' : 'No supplier invoices yet.'}</b><p>${all.length ? 'Try another filter or search.' : dir === 'in' ? 'Add the invoices customers still have to pay — the app keeps track of what is outstanding, what is overdue and what has been paid.' : 'Add the invoices from suppliers that the shop still has to pay, so nothing is paid late.'}</p>${all.length ? '' : '<button type="button" class="na-btn primary" data-a="inv-new">+ Add invoice</button>'}</div></div>`}</section>`}
        <div class="na-actions na-center" style="margin-top:12px">${all.length ? '<button type="button" class="na-btn" data-a="inv-csv">Download list for Excel</button>' : ''}</div>`;
      const sb = main.querySelector('.na-search'); if (sb) sb.addEventListener('input', () => { ui.invQuery = sb.value; clearTimeout(sb._t); sb._t = setTimeout(() => { const pos = sb.selectionStart; render(); const n = el.querySelector('.na-search'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } }, 350); });
    }
    function invRow(x, now) {
      const st = I.statusOf(x, now), bal = I.balanceOf(x);
      return `<button type="button" class="na-card na-inv" data-a="inv-open" data-id="${x.id}">
        <span class="na-inv-main"><b>${esc(x.company || '—')}</b><i>${esc(x.number || 'No number')} · ${fmtDate(x.date)}${x.dueDate ? ` · due ${fmtDate(x.dueDate)}` : ''}</i>${x.description ? `<i>${esc(x.description)}</i>` : ''}</span>
        <span class="na-inv-side"><strong class="${st.key === 'overdue' ? 'neg' : ''}">${money(st.open ? bal : num(x.amount))}</strong>${pillOf(st)}</span></button>`;
    }
    function companyList(dir, sum) {
      if (!sum.companies.length) return '<section class="na-card"><div class="na-empty"><b>Nothing outstanding.</b><p>Every invoice on this side is paid.</p></div></section>';
      return `<section class="na-list">${sum.companies.map((c) => `<button type="button" class="na-card na-inv" data-a="inv-company" data-co="${esc(c.name)}">
        <span class="na-inv-main"><b>${esc(c.name)}</b><i>${c.count} open invoice${c.count === 1 ? '' : 's'}${c.oldestDue ? ` · oldest due ${fmtDate(c.oldestDue)}` : ''}</i></span>
        <span class="na-inv-side"><strong>${money(c.outstanding)}</strong>${c.overdue ? `<span class="na-pill bad">${money(c.overdue)} overdue</span>` : '<span class="na-pill">Not overdue</span>'}</span></button>`).join('')}</section>`;
    }
    function invoiceForm(id, dir) {
      const x = id ? invById(id) : { ...I.blankInvoice(dir || ui.invDir || 'in') };
      const companies = [...new Set(invList().filter((y) => y.dir === x.dir).map((y) => y.company.trim()).filter(Boolean))].sort();
      modal(id ? `Edit invoice ${x.number}` : 'Add invoice', `
        <div class="na-form g2">
          ${field('Who is it for?', 'dir', x.dir, { options: [['in', 'A customer owes us'], ['out', 'We owe a supplier']], cls: 'span2' })}
          ${field('Invoice number', 'number', x.number, { req: true, ph: 'e.g. INV-1042' })}
          ${field('Company / customer name', 'company', x.company, { req: true, ph: 'e.g. Joe’s Auto Repairs' })}
          ${field('Invoice date', 'date', x.date, { type: 'date', req: true })}
          ${field('Payment terms', 'terms', x.terms, { options: I.TERMS })}
          <label class="na-fld" data-due><span>Due date</span><input name="dueDate" type="date" value="${esc(x.dueDate)}"></label>
          ${field('Total amount (incl. VAT)', 'amount', num(x.amount) || '', { type: 'number', req: true, ph: '0.00' })}
          <label class="na-check span2"><input type="checkbox" name="vatIncl" ${x.vatIncl ? 'checked' : ''}> The total includes VAT (15%)</label>
          ${field('What it was for (optional)', 'description', x.description, { cls: 'span2', ph: 'e.g. Brake pads and discs' })}
          <details class="na-extras span2" ${x.contact || x.phone || x.email || x.vatNo || x.reference || x.notes ? 'open' : ''}><summary>Contact person, phone, VAT number, order number…</summary><div class="na-form g2">
            ${field('Contact person', 'contact', x.contact)}
            ${field('Phone (WhatsApp)', 'phone', x.phone, { type: 'tel' })}
            ${field('Email', 'email', x.email, { type: 'email' })}
            ${field('Their VAT number', 'vatNo', x.vatNo)}
            ${field('Order / reference number', 'reference', x.reference, { cls: 'span2' })}
            ${field('Notes', 'notes', x.notes, { area: 2, cls: 'span2' })}
          </div></details>
          <p class="na-warn span2" data-dup hidden></p>
        </div>
        <datalist id="na-companies">${companies.map((c) => `<option value="${esc(c)}">`).join('')}</datalist>`,
      (fm) => {
        if (!fm.number.trim() || !fm.company.trim()) { toast('Enter the invoice number and the company'); return false; }
        if (num(fm.amount) <= 0) { toast('Enter the invoice amount'); return false; }
        const rec = id ? invById(id) : { ...I.blankInvoice(fm.dir), id: C.uid(), createdAt: Date.now(), payments: [] };
        const draft = { ...rec, dir: fm.dir, number: fm.number.trim(), company: fm.company.trim() };
        const dup = I.duplicateOf(invList(), draft);
        if (dup && !confirm(`${draft.company} already has invoice ${dup.number} on record. Save this one as well?`)) return false;
        Object.assign(rec, {
          dir: fm.dir, number: fm.number.trim(), company: fm.company.trim(), date: fm.date || C.localToday(), terms: fm.terms,
          dueDate: fm.terms === 'custom' ? fm.dueDate || fm.date : I.dueFrom(fm.date, fm.terms), amount: round2(num(fm.amount)), vatIncl: !!fm.vatIncl,
          description: (fm.description || '').trim(), contact: (fm.contact || '').trim(), phone: (fm.phone || '').trim(), email: (fm.email || '').trim(),
          vatNo: (fm.vatNo || '').trim(), reference: (fm.reference || '').trim(), notes: fm.notes || '',
        });
        if (!id) invList().push(rec);
        ui.invDir = rec.dir;
        save(); toast(id ? 'Invoice saved' : `Invoice ${rec.number} added`); render();
      }, id ? 'Save' : 'Add invoice');
      const form = el.querySelector('.na-modal');
      form.company.setAttribute('list', 'na-companies');
      const sync = () => {
        const custom = form.terms.value === 'custom';
        form.dueDate.readOnly = !custom;
        if (!custom) form.dueDate.value = I.dueFrom(form.date.value, form.terms.value);
        const dup = I.duplicateOf(invList(), { id: id || '', dir: form.dir.value, number: form.number.value, company: form.company.value });
        const w = form.querySelector('[data-dup]');
        w.hidden = !dup; if (dup) w.textContent = `${dup.company} already has an invoice numbered ${dup.number} (${fmtDate(dup.date)}, ${money(num(dup.amount))}).`;
      };
      form.addEventListener('input', sync); form.addEventListener('change', sync); sync();
      // fill in a known company's contact details
      form.company.addEventListener('change', () => {
        const prev = invList().filter((y) => y.dir === form.dir.value && y.company.trim().toLowerCase() === form.company.value.trim().toLowerCase()).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))[0];
        if (!prev) return;
        for (const k of ['contact', 'phone', 'email', 'vatNo']) if (!form[k].value && prev[k]) form[k].value = prev[k];
        if (prev.terms && form.terms.value === '30' && prev.terms !== '30') { form.terms.value = prev.terms; sync(); }
      });
    }
    function invoiceDetail(id) {
      const x = invById(id); if (!x) return;
      const now = C.localToday(), st = I.statusOf(x, now), paid = I.paidOf(x), bal = I.balanceOf(x);
      const rows = [['Invoice date', fmtDate(x.date)], ['Due date', x.dueDate ? fmtDate(x.dueDate) : '—'], ['Terms', (I.TERMS.find((t) => t[0] === x.terms) || [0, '—'])[1]],
        ['VAT in the total', x.vatIncl ? money(I.vatOf(x)) : 'No VAT'], ['Contact', [x.contact, x.phone].filter(Boolean).join(' · ') || '—'], ['Email', x.email || '—'],
        ['Their VAT number', x.vatNo || '—'], ['Order / reference', x.reference || '—']];
      modal(`${x.company} — ${x.number}`, `
        <p class="na-detail-top">${pillOf(st)} <span class="na-hint">${DIR_LABEL[x.dir]}</span></p>
        ${x.description ? `<p><b>${esc(x.description)}</b></p>` : ''}
        <div class="na-acct small"><div><span>Total</span><b>${money(num(x.amount))}</b></div><div><span>Paid</span><b>${money(paid)}</b></div><div class="${bal > 0.004 ? 'owe' : 'ok'}"><span>Balance</span><b>${money(Math.max(0, bal))}</b></div></div>
        <table class="na-lines" style="margin-top:12px">${rows.map(([k, v]) => `<tr><td class="na-hint">${k}</td><td>${esc(v)}</td></tr>`).join('')}</table>
        ${x.notes ? `<p class="na-hint" style="margin-top:10px">${esc(x.notes)}</p>` : ''}
        <h3 class="na-h3" style="margin-top:16px">Payments</h3>
        ${(x.payments || []).length ? `<table class="na-lines">${x.payments.slice().sort((a, b) => a.date.localeCompare(b.date)).map((p) => `<tr><td>${fmtDate(p.date, true)}<span class="na-hint"> · ${esc(p.method || '')}${p.ref ? ' · ' + esc(p.ref) : ''}</span></td><td>${money(num(p.amount))}</td><td class="na-del"><button type="button" class="na-x sm" data-a="inv-delpay" data-id="${x.id}" data-p="${p.id}" aria-label="Remove payment">×</button></td></tr>`).join('')}</table>` : '<p class="na-hint">No payments yet.</p>'}
        <div class="na-actions na-inv-actions">
          ${st.open ? `<button type="button" class="na-btn primary" data-a="inv-pay" data-id="${x.id}">Record a payment</button><button type="button" class="na-btn" data-a="inv-payfull" data-id="${x.id}">Paid in full</button>` : ''}
          ${st.open && x.dir === 'in' ? `<button type="button" class="na-btn wa" data-a="inv-remind" data-id="${x.id}">Send reminder</button>` : ''}
          <button type="button" class="na-btn" data-a="inv-edit" data-id="${x.id}">Edit</button>
        </div>
        <div class="na-actions" style="margin-top:6px">
          ${x.hold === 'disputed' ? `<button type="button" class="na-btn sm ghost" data-a="inv-hold" data-id="${x.id}" data-k="">Not disputed any more</button>` : st.open ? `<button type="button" class="na-btn sm ghost" data-a="inv-hold" data-id="${x.id}" data-k="disputed">Mark as disputed</button>` : ''}
          ${x.dir === 'in' && st.open ? `<button type="button" class="na-btn sm ghost" data-a="inv-hold" data-id="${x.id}" data-k="written_off">Write off (will never be paid)</button>` : ''}
          ${x.hold === 'written_off' ? `<button type="button" class="na-btn sm ghost" data-a="inv-hold" data-id="${x.id}" data-k="">Undo write-off</button>` : ''}
          <button type="button" class="na-btn sm danger" data-a="inv-del" data-id="${x.id}">Delete invoice</button>
        </div>`, null);
    }
    function invPayModal(id) {
      const x = invById(id), bal = I.balanceOf(x);
      modal(`${x.dir === 'in' ? 'Payment received' : 'Payment made'} — ${x.number}`, `
        <p>${esc(x.company)} · balance <b>${money(bal)}</b></p>
        <div class="na-form g2">
          ${field('Amount', 'amount', round2(bal), { type: 'number', req: true })}
          ${field('Date', 'date', C.localToday(), { type: 'date' })}
          ${field('How', 'method', 'EFT', { options: [['EFT', 'EFT / bank transfer'], ['Cash', 'Cash'], ['Card', 'Card'], ['Cheque', 'Cheque'], ['Other', 'Other']] })}
          ${field('Reference (optional)', 'ref', '', { ph: 'e.g. bank reference' })}
        </div>`, (f) => {
        if (num(f.amount) <= 0) { toast('Enter the amount'); return false; }
        (x.payments || (x.payments = [])).push({ id: C.uid(), date: f.date || C.localToday(), amount: round2(num(f.amount)), method: f.method, ref: (f.ref || '').trim() });
        save(); toast(I.balanceOf(x) <= 0.004 ? `${x.number} is now paid in full` : `${money(num(f.amount))} recorded · ${money(I.balanceOf(x))} still open`); render(); invoiceDetail(id); return false; // keep the invoice open, showing the new payment
      }, 'Save payment');
    }
    function companyStatement(name) {
      const dir = ui.invDir || 'in', now = C.localToday(), stmt = I.statementFor(invList(), dir, name, now);
      const phone = (stmt.rows.find((r) => r.phone) || {}).phone || '';
      modal(name, `
        <div class="na-acct small"><div><span>Open invoices</span><b>${stmt.rows.length}</b></div><div><span>Overdue</span><b>${money(round2(stmt.total - stmt.aging.current))}</b></div><div class="owe"><span>${dir === 'in' ? 'They owe us' : 'We owe them'}</span><b>${money(stmt.total)}</b></div></div>
        <table class="na-lines" style="margin-top:12px">${stmt.rows.map((r) => { const s2 = I.statusOf(r, now); return `<tr data-a="inv-open" data-id="${r.id}" class="na-click"><td><b>${esc(r.number)}</b><span class="na-hint"> · ${fmtDate(r.date)} · ${esc(s2.label)}</span></td><td>${money(I.balanceOf(r))}</td></tr>`; }).join('')}
          <tr class="tot"><td>Total</td><td>${money(stmt.total)}</td></tr></table>
        <div class="na-aging small" style="margin-top:12px">${I.BUCKETS.map(([k, l]) => `<div class="ag ag-${k}"><span>${l}</span><b>${money(stmt.aging[k])}</b></div>`).join('')}</div>
        <div class="na-actions na-inv-actions" style="margin-top:14px">
          ${dir === 'in' ? `<button type="button" class="na-btn wa" data-a="inv-statement" data-co="${esc(name)}">Send statement (PDF)</button>` : ''}
          ${phone ? `<a class="na-btn" href="tel:${esc(phone.replace(/[^0-9+]/g, ''))}">Call</a>` : ''}
          <button type="button" class="na-btn" data-a="inv-new-for" data-co="${esc(name)}">+ Add invoice</button>
        </div>`, null);
    }
    /* a customer statement as a PDF: all open invoices, ageing and the total due */
    function statementPdf(name) {
      const now = C.localToday(), stmt = I.statementFor(invList(), 'in', name, now), s = data.settings;
      const P = root.NMSPdf.create(), L = 40, R = 555, CW = R - L;
      const NAVY = '#111a3a', INK = '#0f172a', MUTED = '#5b6577', LINE = '#dfe4ee', SOFT = '#f3f5fb', ACC = '#4058ff', RED = '#e11d48';
      const first = stmt.rows[0] || {};
      P.rect(0, 0, 595, 96, NAVY); P.rect(0, 96, 397, 5, ACC); P.rect(397, 96, 198, 5, '#7b4dff');
      P.rect(L, 24, 46, 46, ACC, 12); P.text(L + 23, 52, 'NMS', { size: 13, bold: true, color: '#ffffff', align: 'center' });
      P.text(L + 60, 44, P.fit(s.business, 19, true, 280), { size: 19, bold: true, color: '#ffffff' });
      P.text(L + 60, 62, [s.phone, s.vatNo ? `VAT ${s.vatNo}` : ''].filter(Boolean).join('  ·  ') || 'Statement of account', { size: 9.5, color: '#b9c3ea' });
      P.text(R, 44, 'STATEMENT', { size: 21, bold: true, color: '#ffffff', align: 'right', spacing: 1.5 });
      P.text(R, 62, `As at ${fmtDate(now)}`, { size: 9.5, color: '#b9c3ea', align: 'right' });
      let y = 126;
      P.text(L, y, 'STATEMENT FOR', { size: 8, bold: true, color: MUTED, spacing: 0.6 });
      P.text(L, y + 16, P.fit(name, 14, true, 300), { size: 14, bold: true, color: INK });
      P.text(L, y + 32, P.fit([first.contact, first.phone, first.email].filter(Boolean).join('  ·  '), 9.5, false, 300), { size: 9.5, color: MUTED });
      if (first.vatNo) P.text(L, y + 46, `VAT number: ${first.vatNo}`, { size: 9.5, color: MUTED });
      P.rect(R - 190, y - 10, 190, 62, NAVY, 9);
      P.text(R - 176, y + 8, 'TOTAL DUE', { size: 8, bold: true, color: '#b9c3ea', spacing: 0.8 });
      P.text(R - 14, y + 38, money(stmt.total), { size: 18, bold: true, color: '#ffffff', align: 'right' });
      y += 78;
      const cols = [L + 8, L + 88, L + 160, L + 232, R - 165, R - 88, R - 8];
      P.rect(L, y - 12, CW, 18, SOFT, 4);
      [['Invoice', 0, ''], ['Date', 1, ''], ['Due', 2, ''], ['Reference', 3, ''], ['Amount', 4, 'right'], ['Paid', 5, 'right'], ['Balance', 6, 'right']]
        .forEach(([t, i, al]) => P.text(cols[i], y, t, { size: 8, bold: true, color: MUTED, align: al || undefined }));
      y += 20;
      const room = Math.floor((600 - y) / 17);
      stmt.rows.slice(0, room).forEach((r) => {
        const st2 = I.statusOf(r, now);
        P.text(cols[0], y, P.fit(r.number, 9, true, 88), { size: 9, bold: true, color: INK });
        P.text(cols[1], y, fmtDate(r.date), { size: 8.5, color: INK });
        P.text(cols[2], y, r.dueDate ? fmtDate(r.dueDate) : '—', { size: 8.5, color: st2.daysOverdue > 0 ? RED : INK });
        P.text(cols[3], y, P.fit(r.reference || r.description || '', 8.5, false, (cols[4] - 75) - cols[3] - 6), { size: 8.5, color: MUTED });
        P.text(cols[4], y, money(num(r.amount)), { size: 9, color: INK, align: 'right' });
        P.text(cols[5], y, money(I.paidOf(r)), { size: 9, color: MUTED, align: 'right' });
        P.text(cols[6], y, money(I.balanceOf(r)), { size: 9, bold: true, color: st2.daysOverdue > 0 ? RED : INK, align: 'right' });
        P.line(L, y + 6, R, y + 6, LINE, 0.5, '1.5 2'); y += 17;
      });
      if (stmt.rows.length > room) { P.text(cols[0], y, `…and ${stmt.rows.length - room} more invoice(s)`, { size: 9, color: MUTED }); y += 17; }
      P.text(cols[5], y + 4, 'Total due', { size: 9.5, color: MUTED, align: 'right' }); P.text(cols[6], y + 4, money(stmt.total), { size: 11, bold: true, color: INK, align: 'right' });
      y += 40;
      P.text(L, y, 'AGEING', { size: 8.5, bold: true, color: ACC, spacing: 0.8 }); y += 10;
      const bw = (CW - 4 * 8) / 5;
      I.BUCKETS.forEach(([k, l], i) => {
        const bx = L + i * (bw + 8);
        P.rect(bx, y, bw, 44, k === 'current' ? SOFT : stmt.aging[k] > 0 ? '#fde8ec' : SOFT, 7);
        P.text(bx + 10, y + 16, l, { size: 8, color: MUTED });
        P.text(bx + 10, y + 34, money(stmt.aging[k]), { size: 11, bold: true, color: k !== 'current' && stmt.aging[k] > 0 ? RED : INK });
      });
      y += 66;
      if (s.bank) {
        P.text(L, y, 'PAYMENT DETAILS', { size: 8.5, bold: true, color: ACC, spacing: 0.8 }); y += 16;
        String(s.bank).split(/\n/).slice(0, 5).forEach((ln) => { P.text(L, y, P.fit(ln, 10, false, CW), { size: 10, color: INK }); y += 14; });
        P.text(L, y + 2, 'Please use the invoice number as the payment reference.', { size: 8.5, color: MUTED });
      }
      P.line(L, 818, R, 818, LINE, 0.6);
      P.text(L, 830, `${s.business} · Statement for ${name}`, { size: 7.5, color: '#94a3b8' });
      P.text(R, 830, `Issued ${fmtDate(now)}`, { size: 7.5, color: '#94a3b8', align: 'right' });
      return { bytes: P.output(`Statement - ${name} - ${fmtDate(now)}`), filename: `Statement ${name} ${now}.pdf`.replace(/[\\/:*?"<>|]+/g, '') };
    }

    /* ---------- staff ---------- */
    function viewStaff(main) {
      const now = C.localToday();
      const list = data.employees.slice().sort((a, b) => (b.active !== false) - (a.active !== false) || a.name.localeCompare(b.name));
      main.innerHTML = `
        <div class="na-head"><h1 class="na-h1">Staff</h1><button type="button" class="na-btn primary" data-a="emp">+ Add a worker</button></div>
        ${list.length ? `<section class="na-list">${list.map((e) => `<div class="na-card na-staff ${e.active === false ? 'na-off' : ''}" data-a="emp" data-id="${e.id}" role="button" tabindex="0">
            <div class="na-staff-main"><b>${esc(e.name)} <span class="${C.isWage(e) ? 'na-wage' : 'na-perm'}">${C.isWage(e) ? 'Wage' : 'Permanent'}</span></b><i>${esc(e.role || '')}${e.active === false ? `${e.role ? ' · ' : ''}no longer working here` : ''}</i>
              <span>${scheduleText(e)}</span>
              ${e.active === false ? '' : `<em>Next pay day: ${fmtDate(C.nextPayDay(e, now), true)}</em>`}</div>
            <div class="na-staff-side">${e.phone ? `<a class="na-btn sm" href="tel:${esc(e.phone.replace(/[^0-9+]/g, ''))}" aria-label="Call ${esc(e.name)}">Call</a>` : ''}
              ${e.active === false ? '' : `<button type="button" class="na-btn sm primary" data-a="pay" data-e="${e.id}">Pay</button>`}</div>
          </div>`).join('')}</section>
          <p class="na-hint na-center">Tap a worker to change their details.</p>`
        : `<section class="na-card"><div class="na-empty"><b>Add your workers to start.</b><p>For each person: their name, how much they earn and when they are paid. Then mark attendance each day on the Today screen — the pay works itself out.</p><button type="button" class="na-btn primary" data-a="emp">+ Add a worker</button></div></section>`}`;
    }
    function payDayText(e) {
      if (e.schedule === 'monthly') return num(e.payDay) >= 31 ? 'on the last day of the month' : `on the ${ordinal(num(e.payDay))}`;
      if (e.schedule === 'monthdays') { const d = C.payDaysOf(e).map((x) => (x >= 31 ? 'last day' : ordinal(x))); return 'on the ' + (d.length > 1 ? d.slice(0, -1).join(', ') + ' & ' + d[d.length - 1] : d[0]); }
      return `on ${C.DAY_NAMES[num(e.payDay) % 7]}s`;
    }
    const ordinal = (n) => n + (n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th');

    /* fixed amounts per pay date from the worker form (amt_10, amt_20 …) */
    function amountsFrom(f) {
      const out = {};
      for (const k in f) { const m = /^amt_(\d+)$/.exec(k); if (m && num(f[k]) > 0) out[m[1]] = round2(num(f[k])); }
      return out;
    }
    function employeeModal(id) {
      const e = empById(id) || C.blankEmployee();
      const days = C.DAY_NAMES.map((n, i) => [i, n]);
      const monthDays = Array.from({ length: 30 }, (_, i) => [i + 1, ordinal(i + 1)]).concat([[31, 'Last day of the month']]);
      modal(id ? `Edit ${e.name}` : 'Add a worker', `
        <div class="na-form g2">
          ${field('Full name', 'name', e.name, { req: true })}
          ${field('Job', 'role', e.role, { ph: 'e.g. Counter sales, Driver' })}
          <h4 class="na-formhead span2">Pay</h4>
          ${field('What kind of worker?', 'payType', e.payType, { options: [['salary', 'Permanent — fixed salary'], ['daily', 'Wage / part-time — paid per day worked']], cls: 'span2' })}
          ${field('When are they paid?', 'schedule', e.schedule, { options: [['monthly', 'Once a month'], ['monthdays', 'On set dates (e.g. 10th, 20th, 30th)'], ['fortnightly', 'Every two weeks'], ['weekly', 'Every week']], cls: 'span2' })}
          ${field(e.payType === 'daily' ? 'Amount for one day' : 'Salary per month', 'rate', num(e.rate) || '', { type: 'number', req: true, ph: '0.00' })}
          <label class="na-fld" data-pd="monthly" ${e.schedule === 'monthly' ? '' : 'hidden'}><span>Pay day</span><select name="payDayM">${monthDays.map(([v, l]) => `<option value="${v}" ${e.schedule === 'monthly' && +e.payDay === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
          <label class="na-fld" data-pd="monthdays" ${e.schedule === 'monthdays' ? '' : 'hidden'}><span>Pay dates each month</span><input name="payDays" inputmode="numeric" value="${esc(C.payDaysOf(e).join(', '))}" placeholder="10, 20, 30"><i>Days of the month, e.g. 10, 20, 30. 30 or 31 means month-end in short months.</i></label>
          <div class="na-fld span2" data-pd="monthdays-amts" ${e.schedule === 'monthdays' ? '' : 'hidden'}><span>Amount paid on each date</span><div class="na-amts"></div><i>Type what they get on each date. Leave empty to split the monthly salary evenly.</i></div>
          <label class="na-fld" data-pd="week" ${e.schedule === 'weekly' || e.schedule === 'fortnightly' ? '' : 'hidden'}><span>Pay day</span><select name="payDayW">${days.map(([v, l]) => `<option value="${v}" ${(e.schedule === 'weekly' || e.schedule === 'fortnightly') && +e.payDay === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
          <label class="na-fld span2" data-pd="fortnightly" ${e.schedule === 'fortnightly' ? '' : 'hidden'}><span>One recent or upcoming pay date</span><input type="date" name="anchor" value="${esc(e.anchor)}"><i>So the app knows which week the two-week cycle ends on.</i></label>
          <p class="na-summary span2" aria-live="polite"></p>
          <details class="na-extras span2"><summary>More details (phone, ID, working days, overtime…)</summary><div class="na-form g2">
          ${field('Phone', 'phone', e.phone, { type: 'tel' })}
          ${field('ID number', 'idNo', e.idNo)}
          ${field('Started on (only for someone new)', 'startDate', e.startDate, { type: 'date', hint: 'Leave empty if they already worked here.' })}
          <div class="na-fld span2"><span>Normal working days</span><div class="na-days">${days.map(([v, l]) => `<label><input type="checkbox" name="workDays" value="${v}" ${(e.workDays || []).includes(v) ? 'checked' : ''}>${l.slice(0, 3)}</label>`).join('')}</div></div>
          ${field('Overtime pay per hour', 'otRate', num(e.otRate) || '', { type: 'number', ph: '0' })}
          ${field('Deduct per late arrival', 'lateDeduct', num(e.lateDeduct) || '', { type: 'number', ph: '0 = just count it' })}
          ${field('Already owed to them when you started (optional)', 'opening', num(e.opening) || '', { ph: '0', cls: 'span2', hint: 'Wages from before you started using the app that are still unpaid. Use a minus sign if they owe the shop (e.g. −500).' })}
          ${id ? `<label class="na-check span2"><input type="checkbox" name="left" ${e.active === false ? 'checked' : ''}> No longer works here (kept in old records, hidden from the register)</label>` : ''}
          ${field('Notes', 'notes', e.notes, { area: 2, cls: 'span2' })}
          </div></details>
        </div>
        ${id ? '<button type="button" class="na-btn danger" data-a="del-emp" data-id="' + id + '">Delete this worker and all their records</button>' : ''}`,
      (f) => {
        if (!f.name.trim()) { toast('Enter a name'); return false; }
        const wd = [].concat(f.workDays || []).map(Number);
        if (!wd.length) { toast('Pick at least one working day'); return false; }
        const rec = empById(id) || { ...C.blankEmployee(), id: C.uid() };
        Object.assign(rec, {
          name: f.name.trim(), role: f.role.trim(), phone: f.phone.trim(), idNo: f.idNo.trim(), startDate: f.startDate || '',
          schedule: f.schedule, payType: f.payType, rate: round2(num(f.rate)),
          payDay: f.schedule === 'monthly' ? num(f.payDayM) : num(f.payDayW), anchor: f.schedule === 'fortnightly' ? f.anchor || '' : '',
          payDays: C.payDaysOf({ payDays: f.payDays }), payAmounts: amountsFrom(f), opening: round2(parseFloat(String(f.opening || '0').replace(/[−–]/g, '-')) || 0),
          workDays: wd, otRate: round2(num(f.otRate)), lateDeduct: round2(num(f.lateDeduct)), notes: f.notes || '',
          active: !f.left, endDate: f.left ? rec.endDate || C.localToday() : '',
        });
        if (rec.schedule === 'monthdays' && rec.payType !== 'daily') rec.rate = C.monthlyOf(rec);
        if (!id) data.employees.push(rec);
        save(); toast(id ? 'Saved' : `${rec.name} added`); render();
      }, id ? 'Save' : 'Add worker');
      const form = el.querySelector('.na-modal');
      // one amount box per pay date; typed amounts are kept when the dates change
      const typed = { ...(e.payAmounts || {}) };
      let builtFor = '';
      const buildAmounts = () => {
        const days = C.payDaysOf({ payDays: form.payDays.value });
        const key = days.join(',');
        if (key === builtFor) return;
        form.querySelectorAll('.na-amts input').forEach((i) => { typed[i.dataset.day] = i.value; });
        builtFor = key;
        form.querySelector('.na-amts').innerHTML = days.map((d) => `<label class="na-amt"><span>${d >= 31 ? 'Last day' : ordinal(d)}</span><input name="amt_${d}" data-day="${d}" type="number" step="any" min="0" inputmode="decimal" value="${esc(num(typed[d]) || '')}" placeholder="0.00"></label>`).join('');
      };
      const sync = () => {
        const sch = form.schedule.value;
        buildAmounts();
        form.querySelector('[data-pd="monthdays-amts"]').hidden = sch !== 'monthdays' || form.payType.value === 'daily';
        // when every date has an amount, the monthly salary is their total
        const amts = amountsFrom(Object.fromEntries(new FormData(form)));
        const days = C.payDaysOf({ payDays: form.payDays.value });
        const allSet = sch === 'monthdays' && form.payType.value !== 'daily' && days.every((d) => amts[d]);
        if (allSet) form.rate.value = round2(days.reduce((t, d) => t + amts[d], 0));
        form.rate.readOnly = allSet;
        form.querySelector('[data-pd="monthly"]').hidden = sch !== 'monthly';
        form.querySelector('[data-pd="week"]').hidden = sch !== 'weekly' && sch !== 'fortnightly';
        form.querySelector('[data-pd="monthdays"]').hidden = sch !== 'monthdays';
        form.querySelector('[data-pd="fortnightly"]').hidden = sch !== 'fortnightly';
        const daily = form.payType.value === 'daily';
        form.rate.closest('.na-fld').firstElementChild.textContent = daily ? 'Rate per day' : sch === 'monthly' || sch === 'monthdays' ? 'Salary per month' : sch === 'weekly' ? 'Wage per week' : 'Pay every two weeks';
        // the whole arrangement in one plain sentence
        const amt = num(form.rate.value), who = form.name.value.trim().split(' ')[0] || 'They';
        const probe = { schedule: sch, payDay: sch === 'monthly' ? num(form.payDayM.value) : num(form.payDayW.value), payDays: form.payDays.value };
        const when = payDayText(probe);
        let text = '';
        if (amt > 0) {
          if (daily) text = `${who} is a wage worker: ${money(amt)} for each day worked, paid ${when}. Mark the days they work — they are not counted present automatically, and sick days or leave are not paid.`;
          else if (sch === 'monthdays') {
            const ds = C.payDaysOf(probe), am = amountsFrom(Object.fromEntries(new FormData(form)));
            if (ds.every((x) => am[x])) {
              const parts = ds.map((x) => `${money(am[x])} on the ${x >= 31 ? 'last day' : ordinal(x)}`);
              text = `${who} is paid ${parts.length > 1 ? parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1] : parts[0]} — ${money(amt)} a month.`;
            } else text = `${who} earns ${money(amt)} a month, paid ${when} — ${money(round2(amt / ds.length))} each time.`;
          }
          else text = `${who} earns ${money(amt)} ${sch === 'monthly' ? 'a month' : sch === 'weekly' ? 'a week' : 'every two weeks'}, paid ${when}.`;
        }
        form.querySelector('.na-summary').textContent = text;
        form.querySelector('.na-summary').hidden = !text;
      };
      form.addEventListener('change', sync); form.addEventListener('input', sync); sync();
    }

    /* ---------- settings ---------- */
    function viewSettings(main) {
      const s = data.settings;
      main.innerHTML = `
        <h1 class="na-h1">Settings</h1>
        <section class="na-card na-pad"><h3 class="na-h3">How to use the app</h3>
          <ol class="na-steps">
            <li><b>Staff</b> — add each worker once: name, pay, and when they are paid.</li>
            <li><b>Today</b> — permanent staff count as present by themselves; tap <i>Present</i> for wage workers on the days they come in. For permanent staff only tap the exceptions: <i>Absent</i>, <i>Late</i>, <i>Half</i>, or <i>More</i> for sick, leave, day off and overtime.</li>
            <li><b>Pay</b> — shows what each worker has earned, what you paid and what is still to pay. Tap <i>Pay</i> whenever you hand over money — any amount, any day.</li>
            <li><b>Send pay slip</b> — makes a PDF pay slip and sends it on WhatsApp.</li>
            <li><b>Month</b> — the whole month at a glance; tap a square to fix a mistake.</li>
          </ol>
          <p class="na-hint">Everything saves by itself and appears on the family's other phones within a minute.</p></section>
        ${cloud ? cloudCard() : ''}
        <section class="na-card na-pad"><h3 class="na-h3">Business</h3>
          <form class="na-form g2" data-form="settings">
            ${field('Business name', 'business', s.business, { req: true })}
            ${field('Currency symbol', 'currency', s.currency, { ph: 'R' })}
            ${field('Phone (printed on pay slips and statements)', 'phone', s.phone)}
            ${field('Shop VAT number (on statements)', 'vatNo', s.vatNo || '')}
            ${field('Banking details (for invoice reminders and statements)', 'bank', s.bank || '', { area: 3, cls: 'span2', ph: 'e.g. FNB · Nazeer’s Motor Spares · Acc 123 456 789 · Branch 250655' })}
            ${field('Count wages from', 'since', s.since, { type: 'date', hint: 'The day you started using this app. Wages are counted from here, so older months do not show as unpaid.' })}
          </form></section>
        <section class="na-card na-pad"><h3 class="na-h3">Attendance</h3>
          <button type="button" class="na-switch ${s.autoPresent ? 'on' : ''}" data-a="auto-toggle" role="switch" aria-checked="${!!s.autoPresent}">
            <span><b>Count permanent staff as present automatically</b><i>${s.autoPresent ? 'On — every working day counts as Present for permanent staff; only tap who was absent, late, on a half day, sick or off. Wage workers are always marked on the days they work.' : 'Off — every worker must be marked each day.'}</i></span><em aria-hidden="true"></em></button>
        </section>
        <section class="na-card na-pad"><h3 class="na-h3">Shop closed days</h3>
          ${Object.keys(data.closed).length ? `<table class="na-lines">${Object.keys(data.closed).sort().reverse().slice(0, 12).map((d) => `<tr><td>${fmtDate(d, true)}</td><td>${esc(data.closed[d])}</td><td><button type="button" class="na-x sm" data-a="del-closed" data-d="${d}" aria-label="Remove">×</button></td></tr>`).join('')}</table>` : '<p class="na-hint">None yet. Use “Shop closed” on the daily register for public holidays and days the shop does not open.</p>'}
        </section>
        <section class="na-card na-pad"><h3 class="na-h3">Backup</h3>
          <p class="na-hint">Everything is saved in this browser on this device. Download a backup regularly and keep it somewhere safe (e-mail it to yourself, or save it to Google Drive).</p>
          <div class="na-actions"><button type="button" class="na-btn primary" data-a="export">Download backup</button>
          <label class="na-btn">Restore from backup<input type="file" accept=".json,application/json" data-a-change="import" hidden></label></div>
        </section>`;
      main.querySelector('[data-form="settings"]').addEventListener('input', (ev) => {
        const t = ev.target;
        data.settings[t.name] = t.value;
        save();
        if (t.name === 'since') return;
        if (t.name === 'business') el.querySelector('.na-brand b').textContent = t.value;
      });
    }
    function exportBackup() {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }));
      a.download = `${(data.settings.business || 'attendance').replace(/[^\w]+/g, '-').toLowerCase()}-attendance-${C.localToday()}.json`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      toast('Backup downloaded');
    }
    function importBackup(file) {
      if (!file) return;
      const rd = new FileReader();
      rd.onload = () => {
        try {
          const j = JSON.parse(rd.result);
          if (j.app !== 'nms-attendance' || !Array.isArray(j.employees)) throw new Error('bad');
          if (!confirm(`Restore this backup (${j.employees.length} employees)? It replaces everything currently here.`)) return;
          data = C.normalise(j); save(); toast('Backup restored'); render();
        } catch (e) { toast('That file is not an attendance backup'); }
      };
      rd.readAsText(file);
    }

    /* ---------- events ---------- */
    const MONTH_CYCLE = ['P', 'L', 'H', 'A', 'S', 'V', 'O', ''];
    const ACT = {
      close: () => closeModal(),
      tab: (t) => { ui.tab = t.dataset.k; render(); },
      day: (t) => { ui.day = addDays(ui.day, +t.dataset.n); render(); },
      'day-today': () => { ui.day = C.localToday(); render(); },
      'goto-day': (t, e) => { e.preventDefault(); ui.day = t.dataset.d; ui.tab = 'today'; render(); },
      'mark-sheet': (t) => markSheet(t.dataset.e),
      'mark-more': (t) => {
        const form = t.closest('form');
        const patch = { s: t.dataset.s };
        if (form) { patch.ot = round2(num(form.ot.value)); patch.note = form.note.value.trim(); }
        C.setMark(data, ui.day, t.dataset.e, patch);
        save(); closeModal(); render();
      },
      mark: (t) => {
        const cur = C.getMark(data, ui.day, t.dataset.e);
        C.setMark(data, ui.day, t.dataset.e, { s: cur && cur.s === t.dataset.s ? '' : t.dataset.s });
        save(); render();
      },
      'all-present': () => {
        const day = ui.day, done = [];
        for (const e of activeStaff()) {
          const m = C.getMark(data, day, e.id);
          if ((!m || !m.s) && C.expected(data, e, day)) { C.setMark(data, day, e.id, { s: 'P' }); done.push(e.id); }
        }
        save(); render();
        toast(`${done.length} marked present`, () => { for (const id of done) C.setMark(data, day, id, { s: '' }); save(); render(); toast('Undone'); });
      },
      closed: () => {
        if (data.closed[ui.day]) { delete data.closed[ui.day]; save(); render(); return; }
        modal('Shop closed', `${field('Reason', 'reason', 'Public holiday', { req: true, ph: 'e.g. Public holiday, Eid, stock-take' })}
          <p class="na-hint">Nobody is expected on ${fmtDate(ui.day, true)}. Salaries are not reduced; daily-rate staff are not paid for the day.</p>`,
        (f) => { data.closed[ui.day] = f.reason.trim() || 'Closed'; save(); render(); }, 'Mark as closed');
      },
      'share-day': () => share(C.dayText(data, ui.day)),
      month: (t) => { const [y, m] = ui.month.split('-').map(Number); const d = new Date(Date.UTC(y, m - 1 + +t.dataset.n, 1)); ui.month = d.toISOString().slice(0, 7); render(); },
      cell: (t) => {
        const emp = empById(t.dataset.e);
        // an automatic Present counts as Present, so the first tap moves on to Late
        const cur = (C.getMark(data, t.dataset.d, t.dataset.e) || {}).s || (C.autoPresent(data, emp, t.dataset.d) ? 'P' : '');
        let next = MONTH_CYCLE[(MONTH_CYCLE.indexOf(cur) + 1) % MONTH_CYCLE.length];
        if (next === 'P' && C.autoPresent(data, emp, t.dataset.d)) next = 'L';
        C.setMark(data, t.dataset.d, t.dataset.e, { s: next });
        save(); render();
      },
      'print-month': () => printMonth(),
      pay: (t) => payModal(t.dataset.e),
      'pay-fill': (t) => { const i = el.querySelector('.na-modal [name=net]'); if (i) { i.value = t.dataset.v; i.focus(); } },
      'pay-jump': (t) => { const c = el.querySelector('#pay-' + t.dataset.e); if (c) c.scrollIntoView({ behavior: 'smooth', block: 'start' }); },
      'del-pay': (t) => {
        if (!confirm('Remove this payment? The amount goes back to "to pay".')) return;
        if (t.dataset.k === 'adv') data.advances = data.advances.filter((x) => x.id !== t.dataset.id);
        else data.payments = data.payments.filter((x) => x.id !== t.dataset.id);
        save(); render();
      },

      slip: (t) => printSlip(t.dataset.e),
      'slip-pdf': async (t) => {
        const pdf = slipPdf(t.dataset.e);
        if (!pdf) { toast('No pay period yet'); return; }
        const how = await root.NMSPdf.share(pdf.bytes, pdf.filename);
        if (how === 'downloaded') toast('Pay slip saved as a PDF');
      },
      'share-slip': (t) => { const { e, a, r } = slipFor(t.dataset.e); if (!r) return; share(C.payText(data, e, r, money, a)); },
      advance: (t) => payModal(t.dataset.e),

      emp: (t) => employeeModal(t.dataset.id),
      'del-emp': (t) => {
        const e = empById(t.dataset.id);
        if (!confirm(`Delete ${e.name} and all of their attendance, advances and pay records? To keep the history, tick "No longer works here" instead.`)) return;
        data.employees = data.employees.filter((x) => x.id !== e.id);
        for (const d of Object.keys(data.marks)) C.setMark(data, d, e.id, { s: '', ot: 0, note: '' });
        data.advances = data.advances.filter((x) => x.empId !== e.id);
        data.payments = data.payments.filter((x) => x.empId !== e.id);
        save(); closeModal(); render();
      },
      'del-closed': (t) => { delete data.closed[t.dataset.d]; save(); render(); },
      export: () => exportBackup(),
      'cloud-in': async (t) => {
        const email = el.querySelector('#na-email').value, pw = el.querySelector('#na-pass').value;
        if (!email || !pw) { toast('Enter your username and password'); return; }
        if (t.disabled) return;
        t.disabled = true; t.textContent = 'Signing in…';
        try { await cloud.signIn(email, pw); toast('Signed in — records are shared'); ui.tab = 'today'; data = C.normalise(storage.load()); render(); forcePassword(); }
        catch (e) { t.disabled = false; t.textContent = 'Sign in'; toast(e.message); }
      },
      'cloud-out': async () => {
        if (opts.requireSignIn) {
          await cloud.run();
          const n = cloud.pending ? cloud.pending() : 0;
          if (!confirm(n ? `${n} change(s) on this phone have not reached the cloud yet — probably no signal. If you remove this phone now they are lost. Remove it anyway?`
            : 'Remove this phone? The shop\'s records are taken off this phone but stay safe in the cloud. To use it again, tap the setup link.')) return;
          cloud.signOut(); cloud.clearLocal(); clearPin(); locked = false; data = C.normalise(null); ui.tab = 'today'; render();
          return;
        }
        if (!confirm('Sign out on this phone? The records stay on this phone and in the cloud.')) return;
        cloud.signOut(); render();
      },
      'cloud-sync': () => { cloud.run(); toast('Syncing…'); },
      'pin-key': async (t) => {
        if (pinBusy) return;
        const k = t.dataset.k;
        if (k === '⌫') { pinEntry = pinEntry.slice(0, -1); pinMsg = ''; render(); return; }
        if (pinEntry.length >= 4) return;
        pinEntry += k; pinMsg = ''; render();
        if (pinEntry.length < 4) return;
        const entered = pinEntry;
        pinBusy = true;
        try {
          if (!pinSet()) {
            pinEntry = '';
            if (!pinFirst) { pinFirst = entered; render(); return; }
            if (entered !== pinFirst) { pinFirst = ''; pinMsg = 'The two PINs were not the same — choose again'; render(); return; }
            await savePin(entered); pinFirst = ''; locked = false; render(); toast('PIN saved'); cloud.run(); return;
          }
          const ok = await checkPin(entered);
          pinEntry = '';
          if (ok === true) { locked = false; data = C.normalise(storage.load()); render(); cloud.run(); }
          else { pinMsg = ok === 'wait' ? 'Too many wrong tries — wait a minute, then try again' : 'Wrong PIN'; render(); }
        } finally { pinBusy = false; }
      },
      'join-paste': async () => {
        try { const t = await navigator.clipboard.readText(); const i = el.querySelector('[data-form="join"] [name=link]'); if (i) i.value = t; joinFromText(t); }
        catch (e) { toast('Press and hold in the box, then tap Paste'); }
      },
      'pin-forgot': () => modal('Forgot your PIN?', '<p>Set the phone up again with the <b>setup link</b> and choose a new PIN: tap <b>Remove this phone</b> below, then copy the link from WhatsApp and paste it in. The records are safe in the cloud.</p><button type="button" class="na-btn" data-a="forgot-reset">Remove this phone and set it up again</button><p class="na-hint">Lost the link? Nazeer can send a new one from Settings → Phones.</p>', null),
      'forgot-reset': () => {
        if (!confirm('Remove this phone? Changes that have not reached the cloud yet are lost. Then paste the setup link to set it up again.')) return;
        cloud.signOut(); cloud.clearLocal(); clearPin(); locked = false; pinEntry = ''; pinMsg = ''; data = C.normalise(null); closeModal(); render();
      },
      'auto-toggle': () => {
        data.settings.autoPresent = !data.settings.autoPresent; save(); render();
        toast(data.settings.autoPresent ? 'Workers now count as present automatically' : 'Automatic present is off — mark everyone each day');
      },
      'pay-all': () => {
        const due = payReminders().filter((x) => x.urgent);
        if (!due.length) return;
        const total = round2(due.reduce((t, x) => t + x.amt, 0));
        if (!confirm(`Record that everyone below was paid in full today?\n\n${due.map((x) => `${x.e.name}: ${money(x.amt)}`).join('\n')}\n\nTotal ${money(total)} (cash). To pay someone a different amount, tap their name instead.`)) return;
        const ids = [];
        for (const x of due) { const id = C.uid(); ids.push(id); data.payments.push({ id, empId: x.e.id, paidOn: C.localToday(), method: 'Cash', note: 'Pay day', net: round2(x.amt) }); }
        save(); render();
        toast(`${due.length} paid · ${money(total)}`, () => { data.payments = data.payments.filter((p) => !ids.includes(p.id)); save(); render(); toast('Undone'); });
      },
      'pay-list': () => {
        const due = payReminders().filter((x) => x.urgent);
        const total = round2(due.reduce((t, x) => t + x.amt, 0));
        share(`*${data.settings.business}* — pay list, ${fmtDate(C.localToday(), true)}\n\n${due.map((x) => `${x.e.name}: ${money(x.amt)} (${x.why})`).join('\n')}\n\n*Total to pay: ${money(total)}*`);
      },
      'inv-dir': (t) => { ui.invDir = t.dataset.k; render(); },
      'inv-filter': (t) => { ui.invFilter = t.dataset.k; render(); },
      'inv-view': (t) => { ui.invView = t.dataset.k; render(); },
      'inv-new': () => invoiceForm(null),
      'inv-new-for': (t) => { const co = t.dataset.co; closeModal(); invoiceForm(null, ui.invDir); const f = el.querySelector('.na-modal'); if (f) { f.company.value = co; f.company.dispatchEvent(new Event('change', { bubbles: true })); } },
      'inv-open': (t) => invoiceDetail(t.dataset.id),
      'inv-company': (t) => companyStatement(t.dataset.co),
      'inv-edit': (t) => invoiceForm(t.dataset.id),
      'inv-pay': (t) => invPayModal(t.dataset.id),
      'inv-payfull': (t) => {
        const x = invById(t.dataset.id), bal = I.balanceOf(x);
        if (!confirm(`Record ${money(bal)} as ${x.dir === 'in' ? 'received from' : 'paid to'} ${x.company} today? Invoice ${x.number} will show as paid.`)) return;
        (x.payments || (x.payments = [])).push({ id: C.uid(), date: C.localToday(), amount: bal, method: 'EFT', ref: '' });
        save(); render(); invoiceDetail(x.id); toast(`${x.number} paid in full`);
      },
      'inv-delpay': (t) => {
        if (!confirm('Remove this payment?')) return;
        const x = invById(t.dataset.id); x.payments = (x.payments || []).filter((p) => p.id !== t.dataset.p);
        save(); render(); invoiceDetail(x.id);
      },
      'inv-remind': (t) => {
        const x = invById(t.dataset.id), text = I.reminderText(x, data.settings, money);
        // straight to the customer's WhatsApp when there is a phone number (South African 0… numbers become 27…)
        let n = String(x.phone || '').replace(/[^0-9]/g, '');
        if (n.startsWith('0')) n = '27' + n.slice(1);
        if (n.length >= 10) window.open('https://wa.me/' + n + '?text=' + encodeURIComponent(text), '_blank', 'noopener');
        else share(text);
      },
      'inv-hold': (t) => {
        const x = invById(t.dataset.id), k = t.dataset.k;
        if (k === 'written_off' && !confirm(`Write off ${money(I.balanceOf(x))} on ${x.number}? Use this only when it will never be paid. It stays on record and can be undone.`)) return;
        x.hold = k; save(); render(); invoiceDetail(x.id);
      },
      'inv-del': (t) => {
        const x = invById(t.dataset.id);
        if (!confirm(`Delete invoice ${x.number} for ${x.company} completely? To show it was never paid, use "Write off" instead.`)) return;
        data.invoices = invList().filter((y) => y.id !== x.id); save(); closeModal(); render(); toast('Invoice deleted');
      },
      'inv-statement': async (t) => {
        const pdf = statementPdf(t.dataset.co);
        const how = await root.NMSPdf.share(pdf.bytes, pdf.filename);
        if (how === 'downloaded') toast('Statement saved as a PDF');
      },
      'inv-csv': () => {
        const dir = ui.invDir || 'in';
        const blob = new Blob([I.toCSV(invList(), dir)], { type: 'text/csv;charset=utf-8' });
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
        a.download = `${dir === 'in' ? 'Customer' : 'Supplier'} invoices ${C.localToday()}.csv`;
        document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
        toast('List downloaded — open it in Excel');
      },
      'inv-goto': (t) => { ui.invDir = t.dataset.k; ui.invFilter = t.dataset.k === 'in' ? 'overdue' : 'open'; ui.tab = 'invoices'; render(); },
      'pin-lock': () => { locked = true; pinEntry = ''; pinMsg = ''; render(); },
      'pin-change': () => { if (!confirm('Choose a new PIN for this phone?')) return; clearPin(); pinFirst = ''; pinEntry = ''; pinMsg = ''; locked = false; render(); },
      'my-link': () => shareLink(cloud.ownLink()),
      'new-link': async (t) => {
        if (!confirm('Make a new setup link? Every other phone is signed out straight away (this one stays on). Then send the new link to the phones that should keep using the app.')) return;
        t.disabled = true;
        try { const link = await cloud.resetOwn(); toast('New link made — the old one no longer works'); shareLink(link); }
        catch (e) { toast(e instanceof TypeError ? 'No internet connection' : e.message); }
        t.disabled = false;
      },
      'member-link': async (t) => {
        const name = t.dataset.name;
        if (!confirm(`Make a new setup link for ${name}? The phone ${name} uses now stops working straight away; they set it up again with the new link.`)) return;
        t.disabled = true;
        try { const link = await cloud.resetMember(t.dataset.id); toast('New link made — send it to ' + name); shareLink(link, name); }
        catch (e) { toast(e instanceof TypeError ? 'No internet connection' : e.message); }
        t.disabled = false;
      },
      'cloud-pass': () => modal('Change password', `${field('New password (at least 8 characters)', 'pw', '', { type: 'password', req: true })}`, (f) => {
        if (f.pw.length < 8) { toast('Use at least 8 characters'); return false; }
        cloud.setPassword(f.pw).then(() => toast('Password changed'), (e) => toast(e.message));
      }, 'Change password'),
    };
    const CHANGE = {
      'day-pick': (t) => { if (t.value) { ui.day = t.value; render(); } },
      'month-pick': (t) => { if (t.value) { ui.month = t.value; render(); } },
      ot: (t) => { C.setMark(data, ui.day, t.dataset.e, { ot: round2(num(t.value)) }); save(); },
      note: (t) => { C.setMark(data, ui.day, t.dataset.e, { note: t.value.trim() }); save(); },
      import: (t) => { importBackup(t.files[0]); t.value = ''; },
    };
    const onClick = (e) => {
      const t = e.target.closest('[data-a]');
      if (!t || !el.contains(t)) return;
      if ((t.tagName === 'TR' || t.classList.contains('na-staff')) && e.target.closest('button,a')) return;
      if (t.classList.contains('na-modal-back') && e.target !== t) return;
      const fn = ACT[t.dataset.a];
      if (t.tagName === 'A') e.preventDefault();
      if (fn) fn(t, e);
    };
    const onChange = (e) => { const t = e.target; if (t.dataset && CHANGE[t.dataset.aChange] && el.contains(t)) CHANGE[t.dataset.aChange](t); };
    const onKey = (e) => { if (e.key === 'Escape' && !el.querySelector('.na-modal.forced')) closeModal(); };
    const onDocKey = (e) => {
      if (!el.querySelector('.na-pin-pad') || e.ctrlKey || e.metaKey) return;
      if (/^[0-9]$/.test(e.key)) ACT['pin-key']({ dataset: { k: e.key } });
      else if (e.key === 'Backspace') ACT['pin-key']({ dataset: { k: '⌫' } });
    };
    el.addEventListener('click', onClick);
    el.addEventListener('change', onChange);
    el.addEventListener('keydown', onKey);
    document.addEventListener('keydown', onDocKey);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('hashchange', handleJoin);

    render();
    forcePassword();
    handleJoin();

    /* what the host system can use */
    return {
      getData: () => data,
      setData: (d) => { data = C.normalise(d); save(); render(); },
      reload: () => { data = C.normalise(storage.load()); render(); },
      isBusy: () => !!el.querySelector('.na-modal-back') || (el.contains(document.activeElement) && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)),
      show: (tab) => { ui.tab = tab; render(); },
      payFor: (empId, iso) => { const e = empById(empId); return e ? C.calcPeriod(data, e, C.periodFor(e, iso || C.localToday())) : null; },
      destroy: () => { el.removeEventListener('click', onClick); el.removeEventListener('change', onChange); el.removeEventListener('keydown', onKey); document.removeEventListener('keydown', onDocKey); document.removeEventListener('visibilitychange', onVisible); window.removeEventListener('hashchange', handleJoin); el.innerHTML = ''; el.classList.remove('nms-att'); },
    };
  }

  root.NMSAttendance = { mount, localStore, core: C };
})(typeof self !== 'undefined' ? self : this);
