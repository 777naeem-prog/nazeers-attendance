# Nazeer's Motor Spares — staff attendance & pay

This app replaces keeping attendance in a WhatsApp chat. Each morning the owner taps Present / Late / Absent next to each name. The app then works out each person's pay for their own pay schedule (monthly, every two weeks or weekly), including absences, half days, overtime and advances.

## Using it

Open **https://777naeem-prog.github.io/nazeers-attendance/** — see *On the phones* below for setting up the family's phones.

1. **Staff**: add each employee with their name, role, pay and how pay is worked out:
   - **Permanent — fixed salary**: a set amount per pay period. An absent day is deducted at the shop's formula **(monthly salary × 12 ÷ 52) ÷ 6** — the weekly wage over a six-day week (R5,000 a month → R192.31 a day); a half day at half that. Weekly wages: wage ÷ 6; two-weekly: wage ÷ 2 ÷ 6.
   - **Wage / part-time** (not fully employed; paid on a daily rate, usually weekly): paid only for the days they actually work — days marked Present or Late, a half day pays half. No salary formula, they are never counted present automatically (tap *Present* on the days they come in), and sick days, leave and days off are not paid.
   - **Paid**: monthly (pick the pay day, e.g. the 25th or the last day), **on set dates each month** (e.g. `10, 20, 30`; 30/31 means month-end in short months) — type the exact amount paid on each date (e.g. R3,000 / R3,000 / R4,000; the monthly salary becomes their total), or leave them empty to split the monthly salary evenly, every two weeks (pick the weekday and one real pay date), or weekly (pick the weekday).
   - *Started on*: only for someone new; leave it empty for people who already worked there. *Already owed to them*: wages from before the app that are still unpaid (a minus amount if they owe the shop).
   - Also: normal working days (Mon–Sat by default), overtime pay per hour, and an optional amount deducted for each late arrival.
2. **Today** — **workers count as present automatically** (Settings → Attendance; on by default): every working day up to today is Present unless someone taps an exception, so only absences, late arrivals, half days, sick days, leave and days off need a tap. Automatic days show in light green on Today, the Month sheet and the pay slip. Today opens with *Pay to do*: who is due (pay day today, or still owed) with the total to pay now, and who is due tomorrow. Tap a name to pay that person any amount, *Paid everyone* records all the due payments in one tap (with Undo), and *Share list* sends the pay list to whoever hands out the wages. Then one card per worker with four big buttons (Present, Late, Half, Absent) and *More* (sick, leave, day off, overtime, a note). *Mark everyone else present* fills in the rest and can be undone straight away.
   **Daily register**: one screen per day. Tap a status for each person, or press *Mark the rest present*, then add any overtime hours or a note. *Send on WhatsApp* shares the day's register as a message, so the staff group can still see it. *Shop closed* marks public holidays and other closed days: nobody is counted absent, salaries are not reduced, and daily-rate staff are not paid that day.
3. **Month sheet**: the whole month as a grid with totals per person. Tap a square to change it. A dot means a working day that has not been marked. You can print it.
4. **Pay** — a running account per person, so money can be paid **any day, in any amount** (a sliding scale):
   - **Everyone at a glance** at the top: per person *Earned* (every pay day so far), *Paid* (everything handed over, on pay day or in between) and *To pay*, with a bar showing how much has been paid, and the totals for everyone.
   - Each person's card: Earned · Paid · To pay now, the next pay day and what will be due then (paying ahead lowers it), this period's attendance and how the amount was worked out, and every payment (tap × to remove a mistake).
   - *Pay*: any amount, any date, cash or bank, with an optional note — part of the wages, the full amount, or money in between pay days. Shortcuts fill in "still owed" or "up to the next pay day".
   - *Pay slip PDF*: makes a one-page PDF pay slip on the phone for the last pay period — slip number, pay period and pay date, employee details and rates, a coloured day-by-day attendance strip, an earnings-and-deductions table (days × rate), the payments, an account statement (brought forward + earned − paid = balance), year-to-date totals and a PAID stamp when nothing is owed — and opens the share menu, so it can go straight to the worker on WhatsApp (or be saved to Files / sent by e-mail). Where sharing is not available the PDF is downloaded. *Print* prints the same slip.
5. **Invoices** — outstanding invoices on both sides: **Customers owe us** (money to collect) and **We owe suppliers** (bills to pay).
   - Each invoice: invoice number, company, invoice date, payment terms (cash on delivery, 7/14/30/60 days, end of month, 30 days after month end, or a chosen date) and the due date worked out from them, total incl. VAT (the VAT inside it is shown), what it was for, and optionally the contact person, phone, email, their VAT number, an order/reference number and notes. Using the same invoice number twice for one company is flagged.
   - Status at a glance: not due yet, due in a few days, due today, *N days overdue*, part paid, paid, disputed, written off.
   - Totals: outstanding, overdue, due within 7 days and received/paid this month, plus an **ageing** breakdown (not yet due · 1–30 · 31–60 · 61–90 · over 90 days overdue), the standard way of seeing how old unpaid money is.
   - Record part payments or *Paid in full*; mark an invoice as disputed or write it off (it stays on record).
   - **Send reminder** opens WhatsApp to the customer's number with a polite message showing the invoice, the balance and the shop's banking details.
   - **By company**: each company's open invoices and total, with **Send statement (PDF)** — a statement of account with every open invoice, the ageing and the payment details.
   - **Download list for Excel** gives the bookkeeper a CSV of all invoices.
   - Today shows how much customers owe that is overdue, and supplier invoices that are overdue or due within a week.
6. **Settings**: a short *How to use the app* guide, family phones, business name, currency, *Count wages from* (the day you started using the app), shop closed days and **backups**.

### Statuses

| Code | Meaning | Salary staff | Daily-rate staff |
|---|---|---|---|
| P | Present | paid | paid |
| L | Late | paid (minus late deduction, if set) | paid (minus late deduction, if set) |
| H | Half day | half a day deducted | half a day paid |
| A | Absent | a day deducted | not paid |
| S | Sick (paid) | paid | paid |
| V | Leave (paid) | paid | paid |
| O | Day off | not counted | not paid |

If someone works on a day off or on a day the shop was closed, they are paid an extra day.

## On the phones (Android and iPhone)

The app lives at **https://777naeem-prog.github.io/nazeers-attendance/** (published by GitHub Pages from this repository; every change pushed to `main` goes live within a minute or two). It works the same on Android and iPhone.

**For the owner's family only, with one shared login.** Nazeer and his sons all use the same login, so every phone shows the same register and pay — whoever updates it, the others see it within about a minute. There are no usernames or passwords: each phone is set up once with the private **setup link**, and each person chooses their own **4-digit PIN** for their own phone.

1. **Open the app and put it on the home screen** — open https://777naeem-prog.github.io/nazeers-attendance/ (iPhone: in **Safari** → Share → *Add to Home Screen*; Android: Chrome ⋮ → *Add to Home screen*).
2. **Open the new icon** and **paste the setup link**: in WhatsApp press and hold the link → *Copy*, then in the app tap *Paste* (or press in the box → Paste) → *Set up this phone*. (Tapping the link also works in the browser, but on an iPhone the home-screen app keeps its own separate storage, so set it up from inside the icon.)
3. **Choose a PIN** (typed twice). Done — from now on open the icon and type the PIN.

On the iPhone, always use the home-screen icon: Safari can clear a website's saved data after a week without a visit, but not an app on the home screen.

The app locks itself after two minutes in the background (or *Settings → Lock now*); after five wrong PINs it makes you wait, longer each time. Without signal it keeps working and sends the changes later. If two phones mark the same person on the same day, the last change wins.

**Settings → Family phones**
- *Send the setup link* — add another phone (a son's phone, a new phone).
- *Make a new link* — for a lost or stolen phone: every other phone is signed out at once (this one stays on); send the new link to the phones that should keep using the app.
- *Forgot PIN?* — on the PIN screen: *Remove this phone and set it up again*, then paste the setup link and choose a new PIN. The records are safe in the cloud.
- *Remove this phone* — takes the shop's records off the phone (they stay in the cloud); warns first if a change has not reached the cloud yet.

Treat the setup link like a key: send it only to the family.

### Behind the scenes

Records are shared through Nazeer's own Supabase project (**nazeers-parts-board**); only members can read or write them, and there is one member — the shared login `nazeer` (account `nazeer@nms-staff.invalid`; no e-mail is ever sent). The setup link is `…/#join=nazeer.<secret>`; the part after `#` never leaves the phone except to sign in. Each PIN is stored only on its own phone, hashed.

If every phone and the link are lost, an administrator sets a new secret in the Supabase *SQL Editor* and builds the link `https://777naeem-prog.github.io/nazeers-attendance/#join=nazeer.<new secret>`:

```sql
update auth.users set encrypted_password = extensions.crypt('<new secret, 32 random characters>', extensions.gen_salt('bf'))
where email = 'nazeer@nms-staff.invalid';
delete from auth.sessions where user_id = (select id from auth.users where email = 'nazeer@nms-staff.invalid');
```

The database setup is in `supabase/` (all already applied).

### Backups

The cloud keeps a copy once you are signed in, but a backup file is still worth having: **Settings → Download backup** now and then, and keep the file somewhere safe. *Restore from backup* loads it again.

## Adding it to another system

The module is built so it can be dropped into another of Nazeer's Motor Spares' systems:

| File | What it is |
|---|---|
| `attendance-core.js` | The engine: pay periods, pay calculation, WhatsApp text. No screen code. Works in the browser (`NMSAttendanceCore`) and in Node (`require`). |
| `attendance-ui.js` | The screens. `NMSAttendance.mount(element, options)` draws everything inside one element. |
| `attendance-invoices.js` | The outstanding-invoice engine: due dates from terms, status, ageing, statements, reminders, CSV. No screen code. |
| `attendance-pdf.js` | Makes the PDF pay slips on the phone (no internet or extra app needed). |
| `attendance-sync.js` | Optional cloud sync. `NMSSync.create({ url, key })` gives a `storage` and `cloud` to pass to `mount`. |
| `attendance.css` | Styles. Every rule is scoped to `.nms-att`, so it does not change the host's look. |
| `index.html` + `start.js`, `sw.js`, `manifest.webmanifest`, `icons/` | The stand-alone app, installable on a phone and usable offline. |
| `embed-example.html` + `embed-example.js` | A working example of mounting it inside another page. |

```html
<link rel="stylesheet" href="attendance/attendance.css">
<div id="staff-attendance"></div>
<script src="attendance/attendance-core.js"></script>
<script src="attendance/attendance-ui.js"></script>
<script>
  const att = NMSAttendance.mount(document.getElementById('staff-attendance'), {
    storage: { load: () => /* saved object or null */, save: (data) => { /* store it in the host's database */ } },
    onChange: (data) => { /* optional: react to every change */ },
  });
  // att.getData(), att.setData(data), att.reload(), att.show('pay'), att.payFor(employeeId, '2026-11-25'), att.destroy()
</script>
```

Without a `storage` option, data goes to `localStorage` under `nms-attendance-v1`.

**Data format** (one JSON object, also the backup file):

- `employees[]`: `{ id, name, role, phone, idNo, startDate, endDate, active, payType: 'salary'|'daily', rate, schedule: 'monthly'|'fortnightly'|'weekly', payDay, anchor, workDays: [0–6], otRate, lateDeduct }`
- `marks`: `{ 'YYYY-MM-DD': { employeeId: { s: 'P'|'L'|'H'|'A'|'S'|'V'|'O', ot: hours, note } } }`
- `closed`: `{ 'YYYY-MM-DD': 'reason' }`
- `advances[]`: `{ id, empId, date, amount, note }`
- `payments[]`: `{ id, empId, start, end, paidOn, method, net, calculated, note }`

A host system can work out pay without showing any screens:

```js
const C = require('./attendance-core.js');           // or window.NMSAttendanceCore
const emp = data.employees[0];
const result = C.calcPeriod(data, emp, C.periodFor(emp, '2026-11-25'));
// result.net, result.lines, result.counts, result.payment …
```

## Tests

```
node --test test/*.test.js
```
