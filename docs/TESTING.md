# RAERS: Testing & Evaluation

This document covers:

1. Automated tests (`npm test`)
2. Manual functional, security and production test checklist
3. The controlled-prototype evaluation protocol (Objective 5) and how results are recorded

> Use **simulated accident scenarios only**. Do not use real emergency incidents for testing without appropriate approvals and safeguards.

---

## 1. Automated tests

```bash
npm test
```

- Runner: Node's built-in `node:test` with `supertest`, against the real Express app and a real MySQL/MariaDB.
- Uses an **isolated database** `raers_test_db` (override with `TEST_DB_NAME`), which is **dropped and recreated** on each run. It uses the DB credentials from the root `.env`.
- Email and SMS are deliberately unconfigured during tests, to prove that unconfigured channels are recorded as *skipped* and never as *sent*.
- If `dist/` exists (after `npm run build`), the SPA-fallback test also runs.

### Coverage (44 tests)

| Area | What is verified |
|---|---|
| Health & environment | `/api/health` with DB status and channel configuration; JSON 404s; Helmet/CSP headers; no `X-Powered-By` |
| Reporting (Obj. 1–2) | Full report saved (incident + location; phone normalised to E.164); manual location without GPS; minimal required-fields-only report; field-level validation errors; future dates and out-of-range coordinates rejected; honeypot; **12 concurrent submissions produce unique references**; photo upload (valid PNG stored, spoofed file discarded, photo not public, admin can download); late GPS location update needs the report token |
| Notifications (Obj. 3) | District routing (only the covering contact notified); in-app `sent`, and email/SMS `skipped` with reasons when not configured; status moves to *Notification Sent*; fallback to all contacts when no district matches (recorded in history); viewing the inbox marks in-app `delivered`; contacts cannot acknowledge others' notifications; acknowledgement records time and user, moves status to *Acknowledged*, and is idempotent |
| Status (Obj. 4) | Responders cannot close; invalid transitions rejected; accept → in progress → resolved (comment required); assignment completed; **full chronological history with actor and comments**; admin close; follow-up notes |
| Tracking privacy | Wrong digits and unknown reference give the same 404; response contains no name, phone, coordinates, road or comments |
| Auth & RBAC | 401 for unauthenticated access to protected endpoints; 403 for responders on admin endpoints; responders cannot see other contacts' incidents or photos; generic login errors; bcrypt hashes; weak passwords rejected; deactivation revokes sessions immediately; admin cannot deactivate self; **login rate limit returns 429**; SQL-injection strings in filters and sort are harmless |
| Admin & evaluation | Dashboard statistics; report evaluation metrics computed from data (task completion is `null` when no results, i.e. not fabricated); evaluation results recorded and exported; CSV formula-injection escaped; audit log of failed logins; contacts with history cannot be deleted; settings update and public/private separation; retention dry run |
| Production | SPA deep-link fallback serves `index.html` |

The latest run on the development machine (MariaDB 10.4, Node 24): **44 passed, 0 failed**.

## 2. Manual test checklist

Run with `npm run seed:demo` data, or after creating at least two response contacts in different districts.

### Functional

| # | Test | Expected |
|---|---|---|
| F1 | Phone over HTTPS → Report → **Use my current location** → allow | Pin and accuracy shown; source "GPS" |
| F2 | Deny location permission | Clear message; manual fields still work |
| F3 | Drag the pin or tap the map | Source becomes "Selected on map" |
| F4 | Manual only (district + road + landmark), no coordinates | Accepted; detail page says no coordinates were provided |
| F5 | Submit with photos | Reference shown; photos visible to authorised staff |
| F6 | Turn off Wi-Fi/data → Submit | "Report was not sent" with the draft saved on the device; restore and resubmit when online |
| F7 | Confirmation → **Add my current location** (report without GPS) | Location added; timeline shows "Reporter updated the accident location" |
| F8 | `/track` with the reference and last 4 phone digits | Status, progress and counts; no personal data |
| F9 | Responder dashboard while a new report is submitted | Toast and the pending list update without reload |
| F10 | Acknowledge from the inbox and from the detail page | Badge "Acknowledged"; admin sees the time and the user |
| F11 | Update status (accept → in progress → resolved with comment) | Timeline entries with the actor |
| F12 | Navigate (Google Maps / OSM) buttons | Open external navigation at the coordinates |
| F13 | Admin: create contact + linked responder; deactivate; reset password | Works; a deactivated user is signed out |
| F14 | Admin: assign or notify an additional contact; retry a skipped email after configuring SMTP | Notification and attempt outcomes are updated |
| F15 | Admin: Reports for a date range; export CSV; print | Charts, tables and evaluation metrics; CSV downloads |
| F16 | Admin: Evaluation → record a result | Task stats update; export CSV |

### Security

| # | Test | Expected |
|---|---|---|
| S1 | Open `/admin` while logged out | Redirect to `/login`; API returns 401 |
| S2 | As a responder, open `/admin/users` or call `/api/admin/users` | Redirect to the responder dashboard; API returns 403 |
| S3 | As contact A, open `/responder/incidents/<id notified only to B>` | "You are not authorised to view this incident" |
| S4 | 6 wrong passwords | Account locked for 15 minutes; audit log shows the failures |
| S5 | Rapid repeated reports from one IP | 429 after the limit |
| S6 | Inspect the `raers_session` cookie | `HttpOnly`, `SameSite=Lax`, `Secure` in production |
| S7 | Open a photo URL in a private window | 401 |
| S8 | Check `users.password_hash` in the database | bcrypt `$2…` hashes only |

### Production

| # | Test | Expected |
|---|---|---|
| P1 | `npm run build` | Completes without errors |
| P2 | `NODE_ENV=production npm start` | Starts and logs DB connected plus channel status |
| P3 | Refresh on `/report`, `/track/RAERS-…`, `/admin/incidents/1` | App loads (SPA fallback) |
| P4 | `/api/health` | `status: ok`, `database: ok` |
| P5 | Upload a photo, then view it as admin | Stored under `server/uploads/incidents`, served through `/api/files/...` |
| P6 | Change `.env` values (e.g. SMTP) and restart | New configuration shown in Settings → Notification channels |

## 3. Controlled-prototype evaluation (Objective 5)

### What is measured and where

| Measure | Source | Where to see it |
|---|---|---|
| Report completeness | Computed: share of 8 key fields per report (time, vehicles, victims, known severity, description, coordinates, district, road/landmark) | Reports, Evaluation |
| Location information clarity | Computed: % with coordinates **or** district + road/landmark; % GPS; % reporter-confirmed | Reports, Evaluation |
| Notification delivery rate | Computed: notifications with ≥1 *delivered* attempt ÷ notifications created (acceptance rate shown separately) | Reports, Evaluation, Notifications |
| Acknowledgement rate | Computed: acknowledged ÷ created | Same |
| Time to first acknowledgement | Computed per incident: first acknowledgement − submission (median, average, min, max) | Same |
| Incident status visibility | Computed: successful public tracking lookups; % of incidents tracked | Same |
| User task completion | **Recorded by evaluators** per participant and task | Evaluation |
| User feedback | Voluntary reporter ratings after submission (ease, location clarity, comment) | Evaluation |

Metrics show **"No data"** until data exists. RAERS never inserts or estimates results. The seed script creates *simulated incidents* for demonstration but **no evaluation results or feedback**. Exclude demo data from evaluation figures by using the date range, or by filtering "Simulated only" for exercises run during the session.

### Suggested session protocol

1. **Preparation**
   - Settings: `default_simulated` **on**; set the emergency numbers and pilot notice.
   - Create the participating response contacts and responder accounts.
   - Prepare written **simulated scenarios** (location, accident type, victims) for each reporter participant.
   - Assign anonymous participant codes (P01, P02, …). **Do not record names.**
2. **Run each task** (Evaluation → task list: R1–R3 reporter, C1–C3 responder, A1–A3 administrator; add tasks if needed)
   - Read the task aloud and start a stopwatch.
   - Observe without helping. If help is needed, note it.
   - Stop when the success criterion is met, or the participant gives up.
3. **Record** (Evaluation → *Record result*): task, participant code and role, completed (yes/no), duration (s), number of errors / wrong steps, assistance needed, ease rating 1–5, observations, and the incident reference used.
4. **Ask** reporters to complete the optional feedback on the confirmation page.
5. **After the session**: Reports → choose the session date range → *Simulated only* → Generate, then export the incidents CSV and the evaluation results CSV for analysis.

### Results recording template (paper backup)

| Date | Participant | Role | Task | Completed (Y/N) | Time (s) | Errors | Assistance (Y/N) | Ease (1–5) | Incident ref | Observations |
|---|---|---|---|---|---|---|---|---|---|---|
| | | | | | | | | | | |

Enter paper results into the Evaluation page afterwards so they are included in the computed metrics.

### Reporting results honestly

- Report the sample size (n) with every percentage.
- Note that incidents were **simulated** and that contacts were pilot participants.
- Do **not** extrapolate to real-world response times or health outcomes. RAERS measures time to acknowledgement of a notification, not time to assistance.
