'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const I = require('../attendance-invoices.js');

const inv = (o) => ({ ...I.blankInvoice(o.dir || 'in'), id: o.id || 'i' + Math.random(), ...o });
const TODAY = '2026-12-15';

test('due dates from payment terms', () => {
  assert.equal(I.dueFrom('2026-12-15', '30'), '2027-01-14');
  assert.equal(I.dueFrom('2026-12-15', 'cod'), '2026-12-15');
  assert.equal(I.dueFrom('2026-12-15', 'eom'), '2026-12-31');
  assert.equal(I.dueFrom('2026-12-15', '30eom'), '2027-01-31');
  assert.equal(I.dueFrom('2027-01-20', '30eom'), '2027-02-28');
  assert.equal(I.dueFrom('2026-12-15', 'custom', '2026-12-20'), '2026-12-20');
});

test('balance, part payments and status', () => {
  const a = inv({ number: 'INV-1', company: 'Joe Motors', amount: 5750, date: '2026-11-01', dueDate: '2026-12-01' });
  assert.equal(I.statusOf(a, TODAY).key, 'overdue');
  assert.equal(I.statusOf(a, TODAY).daysOverdue, 14);
  a.payments.push({ id: 'p', date: '2026-12-10', amount: 2000 });
  assert.equal(I.balanceOf(a), 3750);
  a.payments.push({ id: 'q', date: '2026-12-14', amount: 3750 });
  assert.equal(I.statusOf(a, TODAY).key, 'paid');
  const b = inv({ amount: 1000, dueDate: '2026-12-18' });
  assert.equal(I.statusOf(b, TODAY).label, 'Due in 3 days');
  const c = inv({ amount: 1000, dueDate: '2027-01-30' });
  assert.equal(I.statusOf(c, TODAY).key, 'open');
  assert.equal(I.vatOf(inv({ amount: 1150 })), 150);
  const w = inv({ amount: 900, dueDate: '2026-01-01', hold: 'written_off' });
  assert.equal(I.statusOf(w, TODAY).open, false);
  assert.equal(I.balanceOf(w), 0);
});

test('ageing buckets and totals per side and per company', () => {
  const list = [
    inv({ company: 'Joe Motors', amount: 1000, dueDate: '2026-12-20' }),             // not yet due (due soon)
    inv({ company: 'Joe Motors', amount: 2000, dueDate: '2026-12-01' }),             // 14 days
    inv({ company: 'ABC Panel', amount: 3000, dueDate: '2026-10-25' }),              // 51 days
    inv({ company: 'ABC Panel', amount: 4000, dueDate: '2026-08-01' }),              // 136 days
    inv({ company: 'abc panel ', amount: 500, dueDate: '2026-09-30', payments: [{ id: 'x', date: '2026-12-02', amount: 500 }] }), // paid
    inv({ dir: 'out', company: 'Parts Supplier', amount: 9999, dueDate: '2026-12-01' }),
  ];
  const s = I.summary(list, 'in', TODAY);
  assert.equal(s.outstanding, 10000);
  assert.equal(s.overdue, 9000);
  assert.equal(s.overdueCount, 3);
  assert.equal(s.dueSoon, 1000);
  assert.deepEqual(s.aging, { current: 1000, d30: 2000, d60: 3000, d90: 0, d90p: 4000 });
  assert.equal(s.paidThisMonth, 500);
  assert.equal(s.companies[0].name, 'ABC Panel');
  assert.equal(s.companies[0].outstanding, 7000);
  assert.equal(I.summary(list, 'out', TODAY).outstanding, 9999);
  const st = I.statementFor(list, 'in', 'abc panel', TODAY);
  assert.equal(st.rows.length, 2);
  assert.equal(st.total, 7000);
});

test('duplicate invoice numbers for the same company are caught', () => {
  const list = [inv({ id: 'a', number: 'INV-100', company: 'Joe Motors' })];
  assert.ok(I.duplicateOf(list, inv({ id: 'b', number: 'inv-100 ', company: 'joe motors' })));
  assert.equal(I.duplicateOf(list, inv({ id: 'b', number: 'INV-100', company: 'Other' })), null);
  assert.equal(I.duplicateOf(list, inv({ id: 'b', number: 'INV-100', company: 'Joe Motors', dir: 'out' })), null);
});

test('reminder text and CSV export', () => {
  const a = inv({ number: 'INV-7', company: 'Joe Motors', contact: 'Joe', amount: 1500, date: '2026-11-01', dueDate: '2026-12-01' });
  const t = I.reminderText(a, { business: "Nazeer's Motor Spares", bank: 'FNB 123', phone: '011' }, (n) => 'R' + n.toFixed(2), TODAY);
  assert.match(t, /Dear Joe/);
  assert.match(t, /14 days overdue/);
  assert.match(t, /Balance due: R1500\.00/);
  assert.match(t, /FNB 123/);
  const csv = I.toCSV([a], 'in', TODAY);
  assert.match(csv, /"INV-7","Joe Motors"/);
  assert.match(csv, /"1500\.00","0\.00","1500\.00","14 days overdue","14"/);
});
