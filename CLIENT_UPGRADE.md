# Client timesheet upgrade

## Stack
Vanilla HTML/CSS/JavaScript frontend on Vercel, Express 5 / Node backend on Render and MongoDB Atlas. Requests use the existing same-origin Vercel proxy and a Secure, HttpOnly session cookie backed by hashed session records. Passwords use scrypt. Google Apps Script remains the existing approved email / Drive reporting worker.

## Changes
- `backend/session.mjs`: bodyless DELETE now checks JSON Content-Type without requiring a payload, still rejects cross-site / same-site cookie mutations.
- `backend/server.mjs`: validated account roles, role in login/session and /me response, app factory for HTTP integration tests.
- `backend/timesheets.mjs`: backend owner/team scoping, filters, review states, explicit consent via email-bound one-time 7-day invite, hours-only legacy grants, optional wall-clock times, edit resets review state, preserves rate snapshot.
- `frontend/index.html`, `app.js`, `style.css`: mobile manager and employee views, role selector, filters, export, confirmation, success/error toasts, compact cards, team charts.
- `frontend/analytics.js`, `vendor/chart.umd.min.js`, `vendor/chart.LICENSE.md`: Chart.js 4.5.1 (MIT), calendar-range aggregation and responsive charts, tooltips, legends, empty states. Longer ranges use labelled multi-day buckets.
- `backend/timesheets.test.mjs`, `fixture-db.mjs`: HTTP regression tests with isolated in-memory DB fixture; not a substitute for production MongoDB integration testing.

## Data compatibility
On startup new indexes are created for entries (owner/date), shares (manager/owner), and invitation expiration (TTL). Existing accounts that already receive legacy hours grants become managers; all remaining accounts without role are employees. An employee can explicitly switch to manager if they have no active full-management grant. Existing shares retain hours-only access unless the employee accepts an invitation. Existing entries default to pending; start/end remain blank when not historically recorded. No entry data or reporting preference is removed. Notes stay personal even for full-access managers. Employees can share with multiple managers and revoke a grant; a manager cannot manage other managers' entries.

New fields: `users.role`, `sessions.role` (current user role checked against users on authorization), `entries.status/startTime/endTime/updated/reviewedBy/reviewedAt`, `shares.scope/granted`, `teamInvites` (hashed code, intended email, manager ID, expiry).
Time entries use calendar dates and optional local wall-clock times; an end earlier than start is interpreted as next day, and equal times as 24 hours. Legacy duration-only rows do not invent times. Editing an approved/rejected entry sets it back to pending. Rates are preserved on edits to the same project. Managers can change date, duration and start/end, but not reassign the employee's project or edit personal notes.

Existing CSV, Excel, JSON and print-to-PDF exports remain available. Export fields include name, date, client/project/task, start/end, hours, status, rate and amount when authorized. The employee may uncheck earnings. Hours-only records omit rate/amount; totals count only authorized earnings. Automatic reporting remains hours-only.

## Run and test
```sh
cd backend
npm ci
npm test
npm start
```
The frontend is static; Chart.js is vendored, no new npm dependencies or deploy secrets.
For a real database use the existing MONGODB_URI in the hosting environment, never in Git.

## Client test checklist
1. Employee: create project/task, log duration or start/end; edit; delete (cancel, then confirm); verify toast and history.
2. Manager: create invite for employee, employee accepts consent, manager sees only granted employee; filter dates/status/employee, review, edit (returns pending), delete; export CSV, Excel and print PDF. Hours-only grants cannot edit/view rates.
3. Sign up using both roles, confirm manager opens Team and employee opens Overview; reload; check employee cannot access manager routes; revoke grant and confirm manager no longer sees employee.
4. Overview: daily, Sunday–Saturday weekly, two-week, monthly, custom; compare hours and authorized earnings across team and employees. Verify dates and totals; check empty chart.
5. Open on phone and desktop. Verify compact numbers, menu, forms, charts and horizontal scrolling for long date ranges.
