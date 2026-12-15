# EVENTORA

Full-stack event-management SaaS for colleges, conferences and festivals. Two portals (organizer/staff and student/participant), a camera scanner, and a real Supabase/PostgreSQL backend behind Vercel serverless functions.

## Honest architecture note

This deployment runs on the workspace's provided **Vite + React 19 + strict TypeScript + Tailwind v4** stack with **Vercel serverless functions in `api/`**, not Next.js App Router. Next.js, shadcn/ui and a self-hosted Express-style backend were requested but are not available in this environment; the delivered app uses equivalent building blocks (typed component primitives, Lucide, Framer Motion, React Hook Form, Zod, Recharts) and hash-based client routing so deep links work on static hosting without rewriting `vercel.json`. Nothing is faked: every count, capacity, pass and attendance row comes from PostgreSQL through an authenticated API route.

## Stack

| Layer | Implementation |
| --- | --- |
| Frontend | Vite + React 19 + TypeScript (strict) + Tailwind v4 + Framer Motion + Lucide + Recharts + React Hook Form + Zod |
| Auth | Supabase Auth (PKCE, email/password, email verification, password reset, optional Google via OAuth proxy) |
| Database | Supabase PostgreSQL via `@supabase/supabase-js` from serverless functions only |
| Storage | Supabase Storage bucket `event-covers` (validated JPEG/PNG/WebP ≤ 3 MB) |
| Realtime | Selective subscription to `notifications` INSERTs, with a 60s polling fallback |
| QR | `qrcode` rendering in-browser; HMAC-SHA256 token generated server-side; only SHA-256 hash stored |
| PDF / CSV | `jspdf` + `jspdf-autotable` and an escaped CSV writer |
| Tests | `vitest` unit tests for state derivation, role gates and CSV escaping |

## Integrity design

- **Atomic capacity.** `seat_reservations` uses a composite primary key `event_id:seat_no`. A claim is a single INSERT; PostgreSQL rejects a second claim of the same seat with `23505`, and the loop retries with a fresh view of occupied seats. Seat numbers are always `<= capacity`. No frontend counts or separate availability check are trusted.
- **Duplicate prevention.** `registrations.id = event_id:student_id` is the primary key, so one student can hold only one registration row per event. Re-registration after cancellation reactivates the same row (history preserved).
- **One-time attendance.** `attendance.id = registration_id` is the primary key. Two gates scanning the same pass at the same instant produce exactly one successful INSERT; the loser receives `DUPLICATE ENTRY` with the original timestamp and creates no new row.
- **Secure QR.** Token = `EVTQ1.<registrationId>.<version>.<HMAC-SHA256(secret, ...)>`, a 256-bit unpredictable value. `qr_passes.token_hash` (the SHA-256 digest) is the primary key. No raw token, email, password or registration ID is used as the credential. Reissue increments `pass_version`, revokes the old hash and permanently invalidates old tokens. The signing key is `QR_TOKEN_SECRET`, else derived from the service-role secret, else a random key stored in the private `app_secrets` table. It never reaches a browser.
- **Roles.** `profiles.role` is the only trusted role record. The client never supplies a role for authorization. Organizer signup creates a **pending** `organizer_requests` row; only an admin approval endpoint changes `profiles.role`. Every API route verifies the JWT with `supabase.auth.getUser`, loads the DB profile, then checks event ownership or an `event_staff` assignment.
- **RLS.** Policies scope profiles, registrations, passes, attendance and notifications. All writes go through serverless functions using the service-role client, which is never bundled into browser code.
- **Audit.** `audit_logs`, `activity_logs` and `scan_logs` retain approvals, event changes, pass revocations, corrections, exports and every scan outcome (including rejections). Manual attendance corrections require a reason and record staff identity and time.
- **Rate limits.** Persistent `request_logs` counters throttle registration and scan endpoints across cold starts.

## API routes

`config`, `health`, `me`, `admin`, `categories`, `events`, `uploads`, `registrations`, `passes`, `scan`, `attendance`, `analytics`, `reports`, `notifications`, `staff`, `audit`.

All routes set CORS headers, return proper status codes, and use the shared `handler()` wrapper so operational failures return `500 OPERATIONAL_ERROR` without writing attendance or claiming capacity.

## Scanner outcomes

`ENTRY APPROVED`, `ENTRY REJECTED` (invalid / wrong-event / cancelled / revoked / waitlisted), `DUPLICATE ENTRY` (with original timestamp), `CHECK-IN UNAVAILABLE` (disabled, out of window, cancelled/draft event), and `OPERATIONAL ERROR` (network/database failure). No success is displayed before server confirmation.

## Local setup

```bash
npm install
npm run dev        # frontend; API functions are served by Vercel in production
```

Copy `.env.example` and fill values. Required environment variables (already injected in this deployment):

- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` — server
- `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` — browser (public anon key only)
- `SUPABASE_SERVICE_ROLE_KEY` — **server only, never prefix with `VITE_`**
- `QR_TOKEN_SECRET` (optional, recommended dedicated QR HMAC key)
- `VITE_GOOGLE_CLIENT_ID`, `VITE_GOOGLE_AUTH_PROXY` (optional Google sign-in)
- `SMTP_URL` (optional; in-app notifications work without it)

### Supabase provisioning

1. Apply `supabase/migrations/001_schema.sql` (canonical DDL: FKs, indexes, unique constraints, RLS and transaction-safe functions).
2. Enable email/password auth, set **Site URL** and add the deployed origin to **Redirect URLs** so verification and password-reset links work. PKCE links land on `/?verify=1` and `/?reset=1`.
3. Create a **public** Storage bucket named `event-covers`.
4. Enable the `supabase_realtime` publication for `notifications` (the app falls back to polling if it is off).
5. Never commit the service-role key, QR secret, or a `.env` containing real values.

> The live database for this deployment was provisioned through the workspace's table tools, which support tables/columns/foreign keys but **not** custom SQL functions, check constraints or composite indexes. The canonical migration file contains the full production DDL. Atomicity in the live app is therefore enforced by primary-key seat claims and unique attendance rows (true database-level constraints), not by a PL/pgSQL function. This is a real guarantee, but the migration should be applied for the stronger single-transaction version.

## Demo accounts (real rows seeded in Supabase Auth + `profiles`)

| Role | Email | Password |
| --- | --- | --- |
| Administrator | `admin@eventora.app` | `Eventora@2026` |
| Organizer (approved) | `organizer@eventora.app` | `Eventora@2026` |
| Scanner staff | `scanner@eventora.app` | `Eventora@2026` |
| Student | `student@eventora.app` | `Eventora@2026` |
| Student | `student2@eventora.app` | `Eventora@2026` |

## Acceptance test (real backend)

1. Sign in as organizer → publish **TECH FEST 2026** (capacity 100, check-in enabled, waitlist enabled).
2. Register eligible students; each receives a unique `EVT-YYYY-XXXXXX` ID and a QR pass whose token hash is stored.
3. The 101st registration is denied or waitlisted; capacity never exceeds 100.
4. As assigned staff, scan a valid pass → `ENTRY APPROVED` and exactly one `attendance` row. Rescan → `DUPLICATE ENTRY` with the original timestamp.
5. Reissue the pass; the old token is `ENTRY REJECTED`. A pass from another event → `WRONG EVENT`. A cancelled registration → rejected.
6. Organizer analytics, student attendance history and CSV/PDF participant + attendance exports all reflect the same rows.

## Tests & build

```bash
npx vitest run     # unit tests
npm run lint       # ESLint
npm run build      # strict TypeScript + production bundle
```

### Verified live results (against the deployed Vercel + Supabase backend)

- `npx vitest run` — 10/10 unit tests pass; `npm run lint` — 0 errors (1 React Hook Form compiler warning); `npm run build` — passes.
- `/api/health` — `status: ok`, `database: connected`, `serviceRoleKey: true`.
- Auth/authorization — 10/10 access-control probes passed (students denied organizer analytics/reports/audit/admin/registration lists, staff denied event creation and unassigned-event scanning, anonymous denied managed events).
- Atomicity — 5 concurrent duplicate registrations produced exactly 1 confirmed row and 4 `DUPLICATE_REGISTRATION` rejections. A capacity-1 event under 2 concurrent registrations produced 1 confirmed + 1 waitlisted; cancelling the confirmed row auto-promoted the waitlisted participant and issued a new pass.
- QR / attendance — valid scan `ENTRY APPROVED`; rescan `DUPLICATE ENTRY` with original timestamp; invalid token `ENTRY REJECTED`; wrong-event `WRONG_EVENT`; reissue invalidated the old token; scanning as a student returned 403.
- Reports / analytics — attendance and participant exports returned real rows; analytics showed consistent capacity, confirmed, checked-in and seat-held counts.
- Browser — landing, student dashboard, discovery (6 events), QR pass rendering, organizer dashboard, scanner, 4 analytics charts, reports table and 375px mobile layout all rendered with no console or page errors.

### Verified limitation — RLS flag

The workspace table tools created the RLS **policies** but did **not** enable the row-level-security flag. A direct PostgREST probe with a student JWT and the public anon key confirmed that `registrations`, `qr_passes`, `audit_logs`, `seat_reservations` and `notifications` are still readable directly. All application reads/writes go through service-role serverless functions with server-side authorization (verified above), so the UI and API are not affected, but the database layer is **not** yet RLS-enforced. Apply `supabase/migrations/001_schema.sql` (which contains `ALTER TABLE … ENABLE ROW LEVEL SECURITY` for every table) in the Supabase SQL editor before any production use. QR token hashes — never raw tokens — are the only pass data in that table, but the exposure is real and is disclosed rather than claimed as fixed.

Browser E2E (camera capture, two-gate simultaneous scans) is documented in the admin console checklist and must be run against a live deployment; it is not claimed as automated here.

## Known configuration gaps

- `SUPABASE_SERVICE_ROLE_KEY` is expected as a Vercel project environment variable. `/api/health` reports its presence; the UI shows a banner if it is missing.
- A dedicated `QR_TOKEN_SECRET` is not set; a derived secret is used instead. Set it for key rotation independence.
- Outbound SMTP is not configured. Email verification and password-reset delivery depend on Supabase Auth's email settings and redirect allowlist; in-app notifications always work.
- Google OAuth requires `VITE_GOOGLE_CLIENT_ID` + `VITE_GOOGLE_AUTH_PROXY`; if absent the button says so rather than pretending to work.
- Supabase Realtime replication must be enabled for instant push notifications.
- No third-party email/SMS/payment API keys are available; those features are intentionally limited to in-app delivery.
