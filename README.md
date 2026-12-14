# RAERS: Road Accident Emergency Response System

RAERS is a web platform for **structured road accident reporting** and **coordination with designated response contacts**. It is an **academic prototype** intended for a **controlled pilot in Uganda**.

> **RAERS is not an emergency service.** It records reports and notifies designated contacts. It does **not** dispatch ambulances and does not guarantee a response, attendance or arrival time. A notification is not proof that help is on the way. In an emergency, call the official numbers first (configurable in Settings; default *Uganda Police: 999 or 112*).

---

## Contents

1. [What it does](#what-it-does)
2. [Technology](#technology)
3. [Project structure](#project-structure)
4. [Getting started (local)](#getting-started-local)
5. [Scripts](#scripts)
6. [Environment variables](#environment-variables)
7. [Roles and workflows](#roles-and-workflows)
8. [Notifications: what each outcome means](#notifications-what-each-outcome-means)
9. [Incident status workflow](#incident-status-workflow)
10. [REST API](#rest-api)
11. [Database](#database)
12. [Security and data protection](#security-and-data-protection)
13. [Evaluation module (Objective 5)](#evaluation-module-objective-5)
14. [Scope and limitations](#scope-and-limitations)
15. [Deployment](#deployment) and [Testing](#testing)

---

## What it does

| Project objective | How RAERS implements it |
|---|---|
| 1. Capture essential accident information | Mobile-first 3-step public form: type, date/time, vehicles, victims, severity, description, optional photos, reporter details. Only type, name, phone and a location are required. |
| 2. Identify and record the location | Browser GPS (with accuracy), tap/drag on a Leaflet/OpenStreetMap map, or manual district / town / road / landmark / directions / coordinates. The source (`gps`, `map`, `manual`) and reporter confirmation are stored. A reporter can add GPS for a limited time after submitting. |
| 3. Notify designated contacts | Contacts are matched by district coverage, plus nationwide contacts, with an optional fallback. One notification record per contact, and one attempt record per channel (in-app, email, SMS) with the real outcome. Authorised contacts acknowledge, and the time is recorded. |
| 4. Track status and history | 8-status workflow with role-based transitions. Every change goes to `incident_status_history` with the actor, timestamp and comment. Follow-up notes, a chronological timeline, and public tracking that shows status only. |
| 5. Evaluate functionality and usability | Metrics computed from recorded data (completeness, location clarity, delivery/acknowledgement rates, time to first acknowledgement, tracking usage), task-based test sessions recorded by evaluators, and voluntary reporter feedback. Nothing is pre-filled. |

## Technology

- **Frontend:** Vite 6, React 18, React Router 7, Tailwind CSS 3, Axios, Lucide icons, Leaflet + React-Leaflet (OpenStreetMap tiles), Recharts, Socket.IO client
- **Backend:** Node.js (>= 18.18), Express 4, MySQL/MariaDB via `mysql2` (parameterised queries), JWT in an httpOnly cookie, bcryptjs, Multer, Helmet, CORS, express-rate-limit, Zod validation, Nodemailer (SMTP), Africa's Talking SMS (HTTP API), Socket.IO
- **Single root:** one `package.json`, one `package-lock.json`, one `node_modules`, one `.env`

## Project structure

```
raers/
├── package.json / package-lock.json   # the only manifest
├── .env / .env.example                # the only environment file
├── index.html, vite.config.js, tailwind.config.js, postcss.config.js
├── app.cjs                            # Passenger (cPanel/DirectAdmin) startup shim
├── shared/constants.js                # statuses, types, workflow rules (used by client AND server)
├── public/                            # static assets (favicon)
├── src/                               # React client
│   ├── components/  (ui, maps, charts, filters, disclaimer, feedback…)
│   ├── context/     (auth, public config, toasts)
│   ├── hooks/       (useApi, useSocketEvents, useGeolocation, useDebounced)
│   ├── layouts/     (PublicLayout, StaffLayout)
│   ├── pages/       (public pages, IncidentList/Detail/Map, admin/*, responder/*)
│   ├── routes/      (AppRoutes, ProtectedRoute)
│   ├── services/api.js, utils/format.js, styles/index.css, main.jsx
├── server/
│   ├── server.js     # HTTP + Socket.IO entry point
│   ├── app.js        # Express app (security middleware, /api, SPA fallback)
│   ├── config/       # env.js (loads root .env), database.js (pool, transactions)
│   ├── controllers/  # auth, public, staff (shared responder/admin), admin
│   ├── services/     # incident, notification, email, sms, socket, metrics, settings, audit
│   ├── middleware/   # auth (JWT + RBAC), rate limiters, upload, error handler
│   ├── validators/   # Zod schemas
│   ├── routes/       # all /api routes
│   ├── utils/        # http errors, formatting, CSV
│   ├── database/     # database.sql, init.js, seed.js
│   ├── tests/        # node:test + supertest API suite
│   └── uploads/      # accident photos (NOT publicly served)
└── docs/             # DEPLOYMENT.md, TESTING.md
```

Data-access SQL lives in `server/services/` next to the business rules that use it, rather than in a separate `models/` layer.

## Getting started (local)

Prerequisites: Node.js 18.18+ (tested on 24), MySQL 5.7+/8 or MariaDB 10.3+ (tested on MariaDB 10.4, XAMPP).

```bash
npm install
cp .env.example .env          # then edit: DB_*, JWT_SECRET, SEED_ADMIN_* (see below)
npm run seed                  # creates the database/schema and the administrator
# optional: demo contacts, responder accounts and clearly SIMULATED incidents
npm run seed:demo
npm run dev                   # Vite on http://localhost:5173, API on http://localhost:4000
```

Generate a JWT secret with:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Sign in at `/login` with `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`. Demo responders (after `seed:demo`) are `hospital.demo@raers.test`, `police.demo@raers.test`, `ambulance.demo@raers.test` and `pilot.demo@raers.test`, using `SEED_DEMO_PASSWORD`, or a generated password printed by the seed script.

> GPS in the browser requires HTTPS, except on `localhost`. To test GPS from a phone during development, use an HTTPS tunnel or deploy to an HTTPS host.

## Scripts

| Command | Purpose |
|---|---|
| `npm install` | Install all dependencies (single root `node_modules`) |
| `npm run dev` | Vite dev server and Express (nodemon), via `concurrently`. Vite proxies `/api` and `/socket.io`. |
| `npm run client` | Vite only |
| `npm run server` | Express only (auto-restart) |
| `npm run build` | Production build of the React app into `dist/` |
| `npm start` | Production server: Express serves `dist/` with SPA fallback, plus `/api` |
| `npm run preview` | Vite preview of the build (proxying the API) |
| `npm run db:init` | Create the database (if permitted) and apply `server/database/database.sql` (idempotent) |
| `npm run seed` | `db:init` plus the administrator from the env vars |
| `npm run seed:demo` | Also adds demo contacts, users and simulated incidents |
| `npm test` | API test suite against an isolated `raers_test_db` database (dropped and recreated each run) |

## Environment variables

All configuration is in the single root `.env`. Vite and Express both read it. **Only `VITE_*` variables are exposed to the browser.** Secrets (`JWT_SECRET`, `DB_PASSWORD`, `EMAIL_PASSWORD`, `SMS_API_KEY`) are only read by the server.

| Variable | Notes |
|---|---|
| `NODE_ENV` | `development` / `production` |
| `PORT` | Express port (Passenger sets its own) |
| `CLIENT_URL` | Allowed browser origin(s) for CORS, comma-separated |
| `COOKIE_SECURE` | `true` behind HTTPS (required in production) |
| `TRUST_PROXY` | `1` behind a reverse proxy, so rate limiting and IP logging see the real client IP |
| `VITE_API_URL` | Keep as `/api` (same origin in dev via the proxy, and in production) |
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | MySQL/MariaDB |
| `JWT_SECRET`, `JWT_EXPIRES_IN` | At least 32 characters; the server refuses to start in production with a weak secret |
| `SEED_ADMIN_NAME`, `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` | Initial administrator. The seed refuses the example password. |
| `SEED_DEMO_PASSWORD` | Demo responder password (optional) |
| `UPLOAD_DIR`, `MAX_UPLOAD_MB` | Photo storage (outside the web root) and size limit |
| `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_SECURE`, `EMAIL_USER`, `EMAIL_PASSWORD`, `EMAIL_FROM` | SMTP. Empty `EMAIL_HOST` disables email. |
| `SMS_PROVIDER`, `SMS_API_KEY`, `SMS_USERNAME`, `SMS_SENDER_ID`, `SMS_CALLBACK_TOKEN` | `africastalking` (username `sandbox` uses the sandbox). Empty disables SMS. |
| `APP_BASE_URL` | Public URL used in notification links |

## Roles and workflows

**Reporter / community user** (no account):
`/report` → 3 steps (location → what happened → your details & review) → reference such as `RAERS-2026-000001` → `/track` with the reference and the last 4 digits of the phone number. If a submission fails because of connectivity, the draft (without photos) is saved on the device for retry.

**Authorised response contact** (`responder` role, linked to a response contact organisation):
dashboard with pending acknowledgements, notifications inbox, incident list with filters (status, date, type, severity, location), incident map, incident detail (details, reporter contact, map with Google Maps/OSM navigation links, photos, timeline), **acknowledge**, **update status** (accept, in progress, resolved), **record follow-up notes**. A contact only sees incidents it was notified about or assigned to.

**System administrator** (`admin` role, no public registration):
dashboard statistics and charts, all incidents (search, filters, pagination, CSV export with or without reporter PII), assign or notify contacts, any allowed status change, mark simulated or real, delete closed incidents, manage users (create, edit, activate/deactivate, reset password, delete) and response contacts (coverage districts, channels), notification and attempt monitor with retry, audit logs, reports, evaluation module, settings, data retention.

## Notifications: what each outcome means

Each notification (incident × contact) has one **attempt per enabled channel**:

| Attempt status | Meaning |
|---|---|
| `pending` | Created, not yet attempted |
| `sent` | **Accepted** by the channel or provider (SMTP server accepted it; SMS provider queued it; in-app stored in the inbox). Not proof of delivery. |
| `delivered` | **Confirmed**: in-app notification displayed to a logged-in user of that contact, or an SMS delivery report of `Success` |
| `failed` | The provider returned an error, or the delivery report says it failed |
| `skipped` | Channel not configured on the server, or the contact has no email/phone. **Never reported as sent.** |

Separately: **acknowledged** (a contact user confirmed receipt), **assigned/accepted**, and **in progress / resolved** (recorded only by an authorised user). None of these mean assistance was dispatched. Administrators can retry failed or skipped attempts after fixing the configuration or contact details.

**Routing:** active contacts with *nationwide* coverage always receive the notification. Contacts whose coverage list (or home district) matches the incident district also receive it. If nobody matches and the `fallback_notify_all` setting is on, all active contacts are notified, and this is noted in the timeline. Otherwise the incident stays *Submitted* and is flagged as unrouted on the admin dashboard.

**SMS delivery reports (Africa's Talking):** set the delivery callback URL in the provider dashboard to
`https://YOUR-DOMAIN/api/webhooks/sms/africastalking?token=<SMS_CALLBACK_TOKEN>`.

## Incident status workflow

`Submitted → Under Review → Notification Sent → Acknowledged → Assigned / Accepted → In Progress → Resolved → Closed`

- Transitions are enforced server-side (`shared/constants.js → STATUS_TRANSITIONS`).
- Responders may set *Assigned/Accepted*, *In Progress* and *Resolved*. Acknowledgement happens through the acknowledge action. Administrators can set any allowed transition, including *Under Review*, *Closed* and re-opening.
- *Resolved* and *Closed* require a comment. Nothing is marked resolved or attended automatically.
- The system itself only sets *Notification Sent* (when a channel accepted a notification) and *Acknowledged* (on a contact's acknowledgement).

## REST API

All endpoints are under `/api`. Protected endpoints use the httpOnly `raers_session` cookie (or `Authorization: Bearer`).

| Method | Path | Access |
|---|---|---|
| GET | `/health` | public |
| GET | `/public/config` | public (public settings only) |
| POST | `/incidents` | public, rate limited (JSON, or multipart with `data` + up to 3 `photos`) |
| GET | `/incidents/track/:reference?phone4=1234` | public, rate limited, limited fields |
| POST | `/incidents/:reference/location` | reporter, with the `X-Report-Token` from submission, within the time window |
| POST | `/feedback` | public |
| POST | `/auth/login`, `/auth/logout`; GET `/auth/me`; PUT `/auth/password` | — / authenticated |
| GET | `/files/attachments/:id` | authorised for that incident |
| GET | `/responder/summary`, `/responder/incidents`, `/responder/incidents/map`, `/responder/incidents/:id`, `/responder/notifications` | responder |
| POST | `/responder/notifications/:id/acknowledge`, `/responder/incidents/:id/notes` | responder |
| PUT | `/responder/incidents/:id/status` | responder |
| GET | `/admin/dashboard`, `/admin/incidents`, `/admin/incidents/map`, `/admin/incidents/export.csv`, `/admin/incidents/:id` | admin |
| PUT/PATCH/DELETE | `/admin/incidents/:id/status`, `/admin/incidents/:id`, `/admin/incidents/:id` | admin |
| POST | `/admin/incidents/:id/notes`, `/assign`, `/notify` | admin |
| GET/POST/PUT/DELETE | `/admin/users[/:id]`, `/admin/contacts[/:id]`, GET `/admin/contacts/active` | admin |
| GET | `/admin/notifications`; POST `/admin/notifications/attempts/:id/retry` | admin |
| GET | `/admin/audit-logs`, `/admin/reports` | admin |
| GET/PUT | `/admin/settings`; POST `/admin/retention/run[?dryRun=true]` | admin |
| GET/POST/DELETE | `/admin/evaluation`, `/admin/evaluation/export.csv`, `/admin/evaluation/results[/:id]`, `/admin/evaluation/tasks` | admin |
| POST | `/webhooks/sms/africastalking?token=…` | SMS provider |

Socket.IO (authenticated by the same cookie) pushes `notification:new`, `incident:new`, `incident:updated` and `notifications:updated` so dashboards refresh in real time.

## Database

`server/database/database.sql` (InnoDB, utf8mb4, MySQL/MariaDB compatible) defines:

`roles`, `users`, `response_contacts`, `contact_districts`, `reference_sequences`, `incidents`, `incident_locations`, `incident_attachments`, `incident_status_history`, `incident_notes`, `incident_assignments`, `notifications`, `notification_attempts`, `audit_logs`, `system_settings`, `evaluation_tasks`, `evaluation_results`, `user_feedback`

with primary and foreign keys, unique constraints (for example `incidents.reference` and `notifications(incident_id, contact_id)`), indexes for filters, CHECK constraints for coordinates and ratings, and timestamps (stored in UTC; shown in Africa/Kampala time).

**Unique references:** `reference_sequences` is incremented atomically per year (`INSERT … ON DUPLICATE KEY UPDATE last_value = LAST_INSERT_ID(last_value + 1)`) inside the submission transaction, and the UNIQUE index is the final guarantee. This is tested with concurrent submissions.

Setup: `npm run seed` (or import `database.sql` through phpMyAdmin, then run `npm run seed` to create the admin).

## Security and data protection

- Passwords hashed with bcrypt (cost 12). Password policy is at least 10 characters with upper- and lowercase letters and a number.
- JWT in an **httpOnly, SameSite=Lax** cookie (`Secure` in production). Sessions are revoked on password change, deactivation or role change (`token_version`). Accounts lock for 15 minutes after 5 failed logins. Login errors are generic.
- Role-based access on every protected route, plus **per-incident authorisation** for responders (notified or assigned contact only), including photos.
- Zod input validation, parameterised SQL everywhere, and whitelisted sort orders.
- Rate limits on the API, login, reporting, tracking and feedback. There is a honeypot field on the report form.
- Helmet (strict CSP that allows OSM tiles only, frame-ancestors none, HSTS, nosniff), restricted CORS origins, JSON body size limits.
- Uploads: images only (type checked by magic bytes), random file names, stored outside the web root, served only to authorised users with `no-store`.
- **Public tracking** needs the reference plus the last 4 digits of the reporter's phone. It returns status, timeline labels, accident type and district only, with no personal data, coordinates or comments. Unknown references and wrong digits get identical responses.
- Audit log of logins (including failures), record views, status changes, acknowledgements, user, contact and settings changes, exports and retention runs.
- **Retention:** reporter personal data on closed incidents older than `retention_days` can be anonymised (preview first) from Settings. Closed incidents can be deleted by an admin.
- CSV exports are protected against spreadsheet formula injection. Exports that include PII are explicit and audited.

## Evaluation module (Objective 5)

Admin → **Evaluation** and **Reports** compute, from recorded data only:

- **Report completeness**: average share of 8 key fields provided
- **Location clarity**: coordinates, or district + road/landmark; GPS share; reporter-confirmed share
- **Notification**: acceptance rate (any channel accepted), confirmed delivery rate, acknowledgement rate
- **Time to first acknowledgement**: median, average, fastest and slowest
- **Status visibility**: successful tracking lookups and the share of incidents tracked by reporters
- **User task completion**: evaluators record per-participant results for predefined tasks (R1–R3 reporter, C1–C3 responder, A1–A3 admin): completed, time, errors, assistance, ease (1–5)
- **User feedback**: optional star ratings after reporting

Metrics with no data show **"No data"**, never a fabricated 0%. The results export to CSV. See [docs/TESTING.md](docs/TESTING.md) for the evaluation protocol.

## Scope and limitations

- Academic prototype for a **controlled pilot**, not a nationwide operational emergency system.
- No automatic ambulance dispatch and no integration with national emergency systems.
- No claims about reducing deaths, injuries or response times; verified field data would be required.
- Development and testing use **simulated incidents**. New reports are pre-marked *simulated* while the `default_simulated` setting is on.
- GPS may be unavailable or inaccurate, so manual location entry is always available. Map tiles need internet, but coordinates and manual entry work without them.
- Email and SMS are only sent when configured, and outcomes are recorded as reported by the provider.

These limitations are shown in the app: pilot banner, emergency disclaimer, About page, staff banner and confirmation page.

## Deployment

See **[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)** for DirectAdmin / cPanel (Passenger) instructions.

## Testing

See **[docs/TESTING.md](docs/TESTING.md)**. `npm test` runs 44 automated API tests covering reporting, references, GPS and manual locations, uploads, routing, notification outcomes, acknowledgement, the status workflow and history, tracking privacy, authentication and RBAC, rate limiting, SQL injection, CSV injection, evaluation and SPA serving.
