/* Nazeer's Motor Spares — outstanding invoices: money customers owe the shop, and money the shop owes suppliers.
   Pure logic, no screen code: works in a browser (window.NMSInvoices) or Node (require).

   An invoice record:
   { id, dir: 'in' (a customer owes us) | 'out' (we owe a supplier), number, company, contact, phone, email, vatNo,
     reference, date, terms, dueDate, amount (total incl. VAT), vatIncl, description, notes, hold: '' | 'disputed' | 'written_off',
     payments: [{ id, date, amount, method, ref }], createdAt }
   Ageing follows the usual accounting buckets: not yet due, 1–30, 31–60, 61–90 and over 90 days overdue. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.NMSInvoices = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const num = (v) => { const n = parseFloat(v); return isFinite(n) ? n : 0; };
  const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
  const toDate = (iso) => new Date(iso + 'T00:00:00Z');
  const toISO = (d) => d.toISOString().slice(0, 10);
  const addDays = (iso, n) => { const d = toDate(iso); d.setUTCDate(d.getUTCDate() + n); return toISO(d); };
  const daysBetween = (a, b) => Math.round((toDate(b) - toDate(a)) / 86400000);
  function localToday() {
    const d = new Date(), p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  /* payment terms: how the due date follows from the invoice date */
  const TERMS = [
    ['cod', 'Cash on delivery (due straight away)'],
    ['7', '7 days'],
    ['14', '14 days'],
    ['30', '30 days'],
    ['60', '60 days'],
    ['eom', 'End of the month'],
    ['30eom', '30 days after month end'],
    ['custom', 'Other — choose the due date'],
  ];
  function dueFrom(date, terms, custom) {
    if (!date) return '';
    if (terms === 'custom') return custom || date;
    if (terms === 'cod') return date;
    const t = toDate(date);
    const monthEnd = (y, m) => toISO(new Date(Date.UTC(y, m + 1, 0)));
    if (terms === 'eom') return monthEnd(t.getUTCFullYear(), t.getUTCMonth());
    if (terms === '30eom') return monthEnd(t.getUTCFullYear(), t.getUTCMonth() + 1);
    return addDays(date, Math.round(num(terms)) || 0);
  }

  function blankInvoice(dir) {
    const today = localToday();
    return {
      id: '', dir: dir === 'out' ? 'out' : 'in', number: '', company: '', contact: '', phone: '', email: '', vatNo: '',
      reference: '', date: today, terms: '30', dueDate: dueFrom(today, '30'), amount: 0, vatIncl: true,
      description: '', notes: '', hold: '', payments: [], createdAt: 0,
    };
  }

  const paidOf = (inv) => round2((inv.payments || []).reduce((t, p) => t + num(p.amount), 0));
  const balanceOf = (inv) => (inv.hold === 'written_off' ? 0 : round2(num(inv.amount) - paidOf(inv)));
  /* the VAT inside a VAT-inclusive total (South Africa: 15%) */
  const vatOf = (inv, rate) => (inv.vatIncl ? round2((num(inv.amount) * (rate || 15)) / (100 + (rate || 15))) : 0);

  /* where an invoice stands today: { key, label, daysOverdue, open } */
  function statusOf(inv, todayISO) {
    const now = todayISO || localToday();
    const bal = balanceOf(inv), paid = paidOf(inv);
    if (inv.hold === 'written_off') return { key: 'off', label: 'Written off', daysOverdue: 0, open: false };
    if (bal <= 0.004 && num(inv.amount) > 0) return { key: 'paid', label: bal < -0.004 ? 'Overpaid' : 'Paid', daysOverdue: 0, open: false };
    const late = inv.dueDate ? daysBetween(inv.dueDate, now) : 0;
    if (inv.hold === 'disputed') return { key: 'disputed', label: 'Disputed', daysOverdue: Math.max(0, late), open: true };
    if (late > 0) return { key: 'overdue', label: `${late} day${late === 1 ? '' : 's'} overdue`, daysOverdue: late, open: true };
    if (late === 0) return { key: 'due', label: 'Due today', daysOverdue: 0, open: true };
    if (late >= -7) return { key: 'soon', label: `Due in ${-late} day${late === -1 ? '' : 's'}`, daysOverdue: 0, open: true };
    return { key: paid > 0 ? 'part' : 'open', label: paid > 0 ? 'Part paid' : 'Not due yet', daysOverdue: 0, open: true };
  }

  /* the usual ageing buckets */
  const BUCKETS = [['current', 'Not yet due'], ['d30', '1–30 days'], ['d60', '31–60 days'], ['d90', '61–90 days'], ['d90p', 'Over 90 days']];
  function bucketOf(inv, todayISO) {
    const late = inv.dueDate ? daysBetween(inv.dueDate, todayISO || localToday()) : 0;
    return late <= 0 ? 'current' : late <= 30 ? 'd30' : late <= 60 ? 'd60' : late <= 90 ? 'd90' : 'd90p';
  }

  const sameCompany = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

  /* totals for one side (dir 'in' or 'out') */
  function summary(invoices, dir, todayISO) {
    const now = todayISO || localToday(), month = now.slice(0, 7);
    const out = { outstanding: 0, overdue: 0, overdueCount: 0, dueSoon: 0, dueSoonCount: 0, openCount: 0, paidThisMonth: 0, aging: {}, companies: [] };
    for (const [k] of BUCKETS) out.aging[k] = 0;
    const byCo = new Map();
    for (const inv of invoices.filter((x) => x.dir === dir)) {
      for (const p of inv.payments || []) if ((p.date || '').startsWith(month)) out.paidThisMonth += num(p.amount);
      const st = statusOf(inv, now);
      if (!st.open) continue;
      const bal = balanceOf(inv);
      out.outstanding += bal; out.openCount++;
      out.aging[bucketOf(inv, now)] += bal;
      if (st.key === 'overdue' || (st.key === 'disputed' && st.daysOverdue > 0)) { out.overdue += bal; out.overdueCount++; }
      if (st.key === 'due' || st.key === 'soon') { out.dueSoon += bal; out.dueSoonCount++; }
      const key = inv.company.trim().toLowerCase();
      const co = byCo.get(key) || { name: inv.company.trim(), outstanding: 0, overdue: 0, count: 0, oldestDue: '', phone: '' };
      co.outstanding += bal; co.count++;
      if (st.daysOverdue > 0) co.overdue += bal;
      if (!co.oldestDue || (inv.dueDate && inv.dueDate < co.oldestDue)) co.oldestDue = inv.dueDate;
      if (!co.phone && inv.phone) co.phone = inv.phone;
      byCo.set(key, co);
    }
    for (const k in out.aging) out.aging[k] = round2(out.aging[k]);
    out.outstanding = round2(out.outstanding); out.overdue = round2(out.overdue); out.dueSoon = round2(out.dueSoon); out.paidThisMonth = round2(out.paidThisMonth);
    out.companies = [...byCo.values()].map((c) => ({ ...c, outstanding: round2(c.outstanding), overdue: round2(c.overdue) }))
      .sort((a, b) => b.overdue - a.overdue || b.outstanding - a.outstanding);
    return out;
  }

  /* an invoice number already used for the same company on the same side */
  function duplicateOf(invoices, inv) {
    const n = String(inv.number || '').trim().toLowerCase();
    if (!n) return null;
    return invoices.find((x) => x.id !== inv.id && x.dir === inv.dir && sameCompany(x.company, inv.company) && String(x.number).trim().toLowerCase() === n) || null;
  }

  /* one company's open invoices, oldest first, with ageing totals — for a statement */
  function statementFor(invoices, dir, company, todayISO) {
    const now = todayISO || localToday();
    const rows = invoices.filter((x) => x.dir === dir && sameCompany(x.company, company) && statusOf(x, now).open)
      .sort((a, b) => (a.dueDate || a.date).localeCompare(b.dueDate || b.date));
    const aging = {}; for (const [k] of BUCKETS) aging[k] = 0;
    let total = 0;
    for (const r of rows) { const b = balanceOf(r); total += b; aging[bucketOf(r, now)] += b; }
    for (const k in aging) aging[k] = round2(aging[k]);
    return { company, rows, total: round2(total), aging };
  }

  /* a polite WhatsApp reminder for one invoice (customers) */
  function reminderText(inv, settings, money, todayISO) {
    const st = statusOf(inv, todayISO);
    const who = inv.contact ? `Dear ${inv.contact}` : `Dear ${inv.company}`;
    return [
      `${who},`,
      '',
      `A friendly reminder from *${settings.business}* that invoice *${inv.number}* dated ${inv.date}${inv.dueDate ? `, due ${inv.dueDate}` : ''}, ` +
        (st.daysOverdue > 0 ? `is now ${st.daysOverdue} day${st.daysOverdue === 1 ? '' : 's'} overdue.` : st.key === 'due' ? 'is due today.' : 'is coming up for payment.'),
      '',
      `Invoice total: ${money(num(inv.amount))}`,
      paidOf(inv) > 0 ? `Paid so far: ${money(paidOf(inv))}` : '',
      `*Balance due: ${money(balanceOf(inv))}*`,
      '',
      settings.bank ? `Banking details:\n${settings.bank}\nPlease use *${inv.number}* as the reference.` : '',
      '',
      'If you have already paid, please send us the proof of payment and ignore this message. Thank you.',
      settings.phone ? `${settings.business} · ${settings.phone}` : settings.business,
    ].filter((x, i, a) => x !== '' || (a[i - 1] !== '' && i > 0)).join('\n').trim();
  }

  /* all invoices of one side as CSV (opens in Excel) for the bookkeeper */
  function toCSV(invoices, dir, todayISO) {
    const now = todayISO || localToday();
    const q = (v) => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
    const head = ['Invoice number', 'Company', 'Contact', 'Phone', 'Email', 'VAT number', 'Reference / order no', 'Invoice date', 'Due date', 'Terms', 'Total', 'Paid', 'Balance', 'Status', 'Days overdue', 'Description', 'Notes'];
    const lines = invoices.filter((x) => x.dir === dir).sort((a, b) => a.date.localeCompare(b.date)).map((x) => {
      const st = statusOf(x, now);
      return [x.number, x.company, x.contact, x.phone, x.email, x.vatNo, x.reference, x.date, x.dueDate, (TERMS.find((t) => t[0] === x.terms) || [0, ''])[1],
        round2(num(x.amount)).toFixed(2), paidOf(x).toFixed(2), balanceOf(x).toFixed(2), st.label, st.daysOverdue || '', x.description, x.notes].map(q).join(',');
    });
    return '﻿' + [head.map(q).join(','), ...lines].join('\r\n');
  }

  return { TERMS, BUCKETS, dueFrom, blankInvoice, paidOf, balanceOf, vatOf, statusOf, bucketOf, summary, duplicateOf, statementFor, reminderText, toCSV, uid, num, round2, addDays, daysBetween, localToday };
});
