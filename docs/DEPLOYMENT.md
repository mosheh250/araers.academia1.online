# Deploying RAERS on DirectAdmin or cPanel (Node.js / Passenger)

RAERS runs as **one Node.js application**. Express serves the compiled React app (`dist/`), the REST API under `/api`, and Socket.IO under `/socket.io`. It needs one database, one root `.env`, and one `package.json`.

These steps work for DirectAdmin ("Setup Node.js App", CloudLinux selector) and cPanel ("Setup Node.js App"), which both use Phusion Passenger. Menu names vary slightly between hosts.

---

## 1. Requirements

- Node.js **18.18 or newer** in the hosting Node.js selector (20 or 22 LTS recommended)
- MySQL 5.7+/8 or MariaDB 10.3+
- An HTTPS certificate on the domain (Let's Encrypt in the control panel). **HTTPS is required** for browser GPS, and it lets the session cookie be `Secure`.
- SSH access (recommended) or the panel's terminal

## 2. Create the database

1. Control panel → **MySQL Management / MySQL Databases** → create a database, for example `user_raers`.
2. Create a database user with a strong password, and grant it **ALL PRIVILEGES** on that database.
3. Note the host (usually `localhost`), database name, user and password.

You can create the tables either with `npm run seed` (step 6) or by importing `server/database/database.sql` in **phpMyAdmin**. Both are idempotent (`CREATE TABLE IF NOT EXISTS`).

## 3. Build the client

Shared hosts are often too memory-limited to run Vite reliably, so build on your computer:

```bash
npm install
npm run build        # creates dist/
```

If your host allows building (enough RAM), you can instead run `npm run build` on the server after step 5.

## 4. Upload the project

Upload to a folder **outside `public_html`**, for example `/home/USER/raers/`:

```
app.cjs  package.json  package-lock.json  index.html  vite.config.js
tailwind.config.js  postcss.config.js  .env.example
dist/  server/  shared/  src/  public/  docs/
```

- Do **not** upload `node_modules/` or your local `.env`.
- `server/uploads/` must exist and be writable by the app user (photos are stored there, **not** in `public_html`).

Using git: `git clone` into `/home/USER/raers`, then upload `dist/`, or build on the server.

## 5. Create the Node.js application

Control panel → **Setup Node.js App** → **Create application**:

| Field | Value |
|---|---|
| Node.js version | 20.x or 22.x |
| Application mode | Production |
| Application root | `raers` (the folder from step 4) |
| Application URL | your domain or subdomain, e.g. `raers.example.ac.ug` |
| Application startup file | **`app.cjs`** |

`app.cjs` is a small CommonJS shim. Passenger loads startup files with `require()`, and it imports the ES-module server (`server/server.js`).

Save. Then click **Run NPM Install**, or over SSH:

```bash
source /home/USER/nodevenv/raers/20/bin/activate && cd /home/USER/raers
npm ci --omit=dev        # production dependencies only (client already built)
```

> If you build on the server, use `npm ci` (with dev dependencies), then `npm run build`.

## 6. Configure the single `.env`

Create `/home/USER/raers/.env` (copy from `.env.example`). Production values:

```ini
NODE_ENV=production
CLIENT_URL=https://raers.example.ac.ug
APP_BASE_URL=https://raers.example.ac.ug
COOKIE_SECURE=true
TRUST_PROXY=1
VITE_API_URL=/api

DB_HOST=localhost
DB_PORT=3306
DB_NAME=user_raers
DB_USER=user_raersapp
DB_PASSWORD=********

JWT_SECRET=<64+ random hex chars>
JWT_EXPIRES_IN=8h

SEED_ADMIN_NAME=RAERS Administrator
SEED_ADMIN_EMAIL=admin@your-domain
SEED_ADMIN_PASSWORD=<strong temporary password>

UPLOAD_DIR=server/uploads
MAX_UPLOAD_MB=5

# Email (optional) - e.g. the host's SMTP mailbox
EMAIL_HOST=mail.your-domain
EMAIL_PORT=587
EMAIL_SECURE=false
EMAIL_USER=no-reply@your-domain
EMAIL_PASSWORD=********
EMAIL_FROM="RAERS Notifications <no-reply@your-domain>"

# SMS (optional) - Africa's Talking
SMS_PROVIDER=africastalking
SMS_USERNAME=<your AT username>    # "sandbox" for testing
SMS_API_KEY=********
SMS_SENDER_ID=                     # only if approved
SMS_CALLBACK_TOKEN=<random string>
```

Notes:
- **Do not set `PORT`.** Passenger provides it.
- Some panels also offer "Environment variables" in the Node.js app screen. RAERS reads the root `.env`, but panel variables take precedence if both are set.
- Protect the file: `chmod 600 .env`.
- `VITE_*` values are compiled into the client at **build time**. If you change them, rebuild.

Initialise the database and create the administrator (SSH, inside the virtualenv):

```bash
cd /home/USER/raers
npm run seed           # schema + admin (refuses weak/example passwords)
```

On shared hosting `CREATE DATABASE` is normally denied. The script logs this and continues with the existing database.

After the first sign-in, change the admin password under **My account**, and remove `SEED_ADMIN_PASSWORD` from `.env`.

## 7. Start and verify

Click **Restart** in Setup Node.js App (or run `touch tmp/restart.txt` in the app root). Then check:

1. `https://your-domain/api/health` returns `{"status":"ok","database":"ok",...}`
2. `https://your-domain/` loads the home page. Refreshing on `/report`, `/track` or `/admin` still loads the app (SPA fallback).
3. Sign in at `/login` as the administrator.
4. Settings: verify the emergency numbers, contact email and pilot notice. Response contacts: add the pilot contacts. Users: create the responder accounts linked to them.
5. Submit a **simulated** report from a phone over HTTPS and confirm that GPS capture works, the responder sees the notification, and acknowledgement works.

## 8. Real-time updates (Socket.IO)

Socket.IO works under Passenger. If your host's proxy blocks WebSockets, the client automatically falls back to HTTP long-polling, and dashboards also refresh on navigation and after actions. No configuration is needed.

## 9. SMS delivery reports

In the Africa's Talking dashboard → SMS → Callback URLs → **Delivery Reports**:

```
https://your-domain/api/webhooks/sms/africastalking?token=<SMS_CALLBACK_TOKEN>
```

Without this callback, SMS attempts stay at **sent (accepted by provider)** and are not reported as delivered.

## 10. Security checklist

- [ ] HTTPS enforced (panel "Force SSL" / redirect), `COOKIE_SECURE=true`, `TRUST_PROXY=1`
- [ ] Strong unique `JWT_SECRET`. The server refuses to start in production with a weak one.
- [ ] `.env` is outside `public_html` with `chmod 600`. The app root is not web-accessible.
- [ ] `server/uploads/` is not inside `public_html`. Photos are only served through `/api/files/...` after authorisation.
- [ ] Database user has privileges on the RAERS database only
- [ ] Admin password changed after first sign-in. Seed password removed from `.env`.
- [ ] `default_simulated` stays **on** during the controlled pilot
- [ ] Retention period agreed with the supervisor or ethics board. Retention run periodically from Settings.
- [ ] Regular database backups (panel → Backups, or a `mysqldump` cron job)

## 11. Updating

```bash
# locally
git pull && npm install && npm run build
# upload changed files (including dist/), then on the server:
npm ci --omit=dev
npm run db:init          # applies any new tables (idempotent)
touch tmp/restart.txt
```

## 12. Troubleshooting

| Symptom | Check |
|---|---|
| 503 / app won't start | Panel error log, or `stderr.log` in the app root. Is the startup file `app.cjs`? Is Node >= 18.18? |
| `JWT_SECRET is missing or too weak` | Set a 64-character random secret in `.env` |
| `/api/health` shows the database as unavailable | `DB_*` values, user privileges, `DB_HOST` (`localhost` vs `127.0.0.1`) |
| Login works but you are immediately logged out | `COOKIE_SECURE=true` on a non-HTTPS URL, or the domain differs from `CLIENT_URL` |
| Rate limits hit by everyone at once | Set `TRUST_PROXY=1` so the real client IPs are used |
| GPS button says a secure connection is needed | Serve the site over HTTPS |
| Map tiles missing | The CSP allows `*.tile.openstreetmap.org`. Check that the host/network allows outbound access. Manual location still works. |
| Email attempts "failed" | SMTP host, port, `EMAIL_SECURE` (true for 465), credentials. Retry from Admin → Notifications. |
| Photos not saved | `server/uploads/` must be writable. Check `MAX_UPLOAD_MB`. |
