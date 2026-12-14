# LearnConfident CRM

Next.js 15 (App Router) · TypeScript · Tailwind · Supabase (Postgres, Auth, RLS) · Recharts · React Hook Form + Zod.
Covers B2C (students) and B2B (colleges/corporates): leads, pipelines, tasks, campaigns, webinars, consultations,
services, payments, employees, reports, admin settings.

## 1. Set up (≈15 minutes)

1. **Supabase project** → Authentication → Providers → Email: **turn off "Allow new users to sign up"** (admins create employees).
2. **Database**
   - Hosted: `supabase link --project-ref <ref>` then `supabase db push` (applies `supabase/migrations/*`).
   - Local: `supabase init` (keep existing files) → `supabase start` → `supabase db reset` (migrations + `seed.sql`).
   - **Never run `seed.sql` on production** (fictional users, password `Dev@12345`).
3. Enable **pg_cron** (Database → Extensions) so automations run every 15 min. If it was off when you pushed migration 5, run:
   `select cron.schedule('lc-automations','*/15 * * * *','select public.run_automations()');`
4. `cp .env.example .env.local` and fill in URL + anon key (+ service-role key, see below). `npm install && npm run dev`.
5. **First real admin**: create a user in Supabase → Authentication → Users, then in the SQL editor:
   `update profiles set role='super_admin', is_active=true where email='you@learnconfident.in';`
   After that, add everyone else from **Employees → Add employee** (needs `SUPABASE_SERVICE_ROLE_KEY`; shows a one-time temp password).
6. Deploy: push to GitHub → import in Vercel → add the same env vars. The service-role key is **server-only**; never prefix it with `NEXT_PUBLIC_`.

Dev logins after seeding (password `Dev@12345`): `superadmin@`, `salesmgr@`, `sales1@`, `mkt1@`, `partner@`, `consultant@`, `finance@` … `learnconfident.test`.

## 2. What's in it

| Module | Highlights |
|---|---|
| Dashboard | 13 live KPIs from `dashboard_stats()`, source performance, status mix, follow-ups due, webinars, employee performance — all scoped by RLS |
| Leads | Search, 6 filters, sorting, pagination, bulk assign / status, CSV + Excel export (respects filters), duplicate detection (email/phone, any format), activity timeline, assignment history, consent display |
| Import | CSV/XLSX → column mapping (auto-guessed) → preview with validation, in-file + database duplicate detection → import → downloadable error report; import history |
| Pipelines | B2C and B2B drag-and-drop Kanban (moves are permission-checked, logged, and revert on failure), conversion analytics; deal detail with meetings/tasks |
| Colleges / Corporates | Organizations, contacts (placement officers, HR, faculty), deals |
| Students / Payments | Enrollments, fees, installments, balances; a lead **auto-converts when fully paid** |
| Tasks | Tasks, lead follow-ups, in-app notifications |
| Campaigns / Webinars / Consultations | Attribution + cost per lead, registrations (creates a lead, queues confirmation), booking and outcomes |
| Employees / Reports / Settings | Roles, activate/deactivate, per-employee performance; period reports with charts; lead sources, automation controls, integration status |

**Roles** (enforced by Postgres RLS, mirrored in the UI): Super/Business Admin (all) · Sales Manager (all leads, assigns) · Sales Executive (own leads) · Marketing Manager (all leads read) · Marketing Executive (leads they created, campaigns, webinars) · Partnership Manager (B2B only) · Career Consultant (leads they consult) · Finance Executive (payments; leads read-only).

**Automations** (`run_automations()`, idempotent via `dedupe_key`): auto-assignment (least open leads), follow-up reminders, overdue follow-ups, overdue tasks, consultation reminders, payment follow-ups, weekly manager summary, webinar confirmations. Admins can also press **Settings → Run now**.

## 3. Google Forms / Sheets
- **Now (reliable):** download the Sheet as CSV/XLSX → **Leads → Import**.
- **Webhook:** set `GOOGLE_FORMS_WEBHOOK_SECRET` + `SUPABASE_SERVICE_ROLE_KEY`, then in the form's Apps Script (Extensions → Apps Script) add an installable *On form submit* trigger:
```js
function onSubmit(e) {
  const payload = {};
  e.response.getItemResponses().forEach(r => payload[r.getItem().getTitle()] = r.getResponse());
  UrlFetchApp.fetch("https://YOUR-APP.vercel.app/api/webhooks/google-forms", {
    method: "post", contentType: "application/json",
    headers: { "x-webhook-secret": "YOUR_SECRET" }, payload: JSON.stringify(payload), muteHttpExceptions: true,
  });
}
```
Question titles are matched to CRM fields by name ("Full Name", "Email Address", "Mobile Number", "Interested Course"…). Duplicates are skipped.
- **Direct Sheets sync** is *not* built — it needs Google credentials; it would feed the same `ingest_leads()` function.

## 4. Not connected (by design — nothing pretends otherwise)
- **Email / WhatsApp / SMS sending**: messages are queued in `message_outbox` (blocked if the contact has no consent). A sender worker + provider is a future step.
- **AI features**: no model is integrated, so there is no AI UI. The data model supports adding it later.
- **Payment gateway**: payments are recorded manually.

## 5. Verification
Run in the build environment (plain PostgreSQL 16 + a stub of Supabase's `auth` schema, PostgREST 12, Node 22):
- `npm run typecheck` ✔ · `npm run build` ✔ (28 routes) · `npm test` 11 unit tests ✔
- `supabase/tests/rls_tests.sql` + `business_tests.sql`: 18 assertion groups ✔ (role scoping, triggers, dedupe, lifecycle, automation idempotency, consent)
- `tests/integration/api-smoke.mjs`: 101 checks through the real REST API with per-role JWTs ✔ (this caught two bugs — missing view grants — now fixed)
- Google webhook tested end-to-end (401 without secret, create, duplicate skip).

**Not verified:** the UI in a real browser; Supabase Auth login (GoTrue); a real Supabase project or Vercel deploy; Apps Script; pg_cron scheduling. Expect to find small issues on first run — please report them.

## 6. Known limits
Pickers cap at 400 leads (consultation form) and Kanban at 1,000 cards; imports ≤ 5,000 rows / 5 MB per file; pipeline stages are DB enums (changing them needs a migration); UI components are hand-written shadcn-style primitives (not generated by the shadcn CLI).
