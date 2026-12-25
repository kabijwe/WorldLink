# WorldLink server

Runs the whole WorldLink app on your own machine: the same pages, with the data in PostgreSQL on that machine instead of Supabase. The live GitHub Pages site keeps using Supabase until you decide to switch.

## Install

You need Kali, Debian or Ubuntu, with Node.js 22.9 or newer. The script installs the rest. For a machine that stays on all day, Debian or Ubuntu is the steadier choice; the steps are the same.

```bash
sudo git clone -b feature/kali-server https://github.com/kabijwe/WorldLink.git /opt/worldlink
cd /opt/worldlink
sudo bash server/setup-kali.sh
```

It asks for your email, your name and a new password for this server. If it finds an earlier WorldLink database it keeps the accounts and data in it and doesn't ask. At the end it shows:

- the office address, like `https://192.168.1.20:8443/server`
- how to see the **backup passphrase**. Write it down and keep it somewhere other than this machine. Without it no backup can be opened.

The browser warns about the certificate the first time, because the machine made it itself. Give the machine a fixed address in your router so the link doesn't change. If the address does change, run the setup script again. The server starts by itself after a restart. Turn off sleep on the machine.

## Move the data

1. Open `/server` and sign in with the account you just made.
2. Under **Move data from Supabase**, type your Supabase dashboard admin email and password. They are used once and not saved.
3. **Compare only** shows the counts. **Copy everything here** copies and then checks every record. If anything differs, nothing is kept.
4. Under **People**, create an account for each person. Passwords can't be copied, so each person gets a temporary one and chooses their own at first sign-in.

Copying only reads from Supabase. You can repeat it as often as you like while testing; each copy **replaces** what is on this server, including anything you entered here as a test.

## Switch

When you are happy with it:

1. Ask everyone to stop entering data on the old page.
2. Copy once more.
3. Press **Make this the live database**. After that, copying from Supabase is locked, so it can't overwrite new work.
4. Give everyone the new address. From then on nobody should enter anything on the old page: the two do not sync.

Leave the Supabase project alone for a few weeks as a safety copy.

## Open it from outside

For phones on mobile data. This uses [Tailscale](https://tailscale.com/docs/features/tailscale-funnel), so no router ports are opened.

```bash
curl -fsSL https://tailscale.com/install.sh | sh
sudo tailscale up
```

Then choose one:

| | Command | Who can reach the sign-in page |
|---|---|---|
| **Public link** | `sudo tailscale funnel --bg 8080` | Anyone with the link. No app needed on phones. |
| **Private link** | `sudo tailscale serve --bg 8080` | Only phones with the Tailscale app, added to your network. Safer. |

The first time, it may give you a web page to approve. It then prints an address like `https://kali.your-name.ts.net`. Put that in `server/.env` as `PUBLIC_URL=` and run `sudo systemctl restart worldlink`.

With the public link, use long passwords and turn off accounts people no longer need. Five wrong passwords lock that email for 15 minutes. If the internet is down, the office address still works. To close the outside link: `sudo tailscale funnel reset` or `sudo tailscale serve reset`.

## Backups

An encrypted backup is made every day at 21:00 Nepal time and the newest 30 are kept in `/var/lib/worldlink/backups`. You can also make, download and restore them on `/server`.

A backup on the same disk doesn't help if the disk fails, so set at least one of these in `server/.env`, then run the setup script again:

- `BACKUP_COPY_DIR=/mnt/usb/worldlink`: a folder on a second disk, writable by the `worldlink` user.
- `BACKUP_GIT_DIR=/var/lib/worldlink/backup-repo`: a clone of a **separate, private** Git repository that the `worldlink` user can push to. Only the encrypted file goes there. Never use this WorldLink repository, which is public.

To move to a new machine, install there, open `/server`, choose the backup file under **Restore from a file**, and type the old machine's passphrase.

## Update

```bash
cd /opt/worldlink && sudo bash server/update.sh
```

It makes a backup first.

## Daily report emails

Set `RESEND_API_KEY` and `MAIL_FROM` in `server/.env` and restart. They are sent only after the switch, so nobody gets the same email twice. Turn off the Supabase one at the switch.

## If something is wrong

```bash
systemctl status worldlink
journalctl -u worldlink -n 50
```

- **Other computers can't open the office address:** check they are on the same network and that a firewall isn't blocking port 8443 (`sudo ufw allow 8443/tcp` if you use ufw).
- **Forgot a password:** another admin can press **New password** on `/server`. For the admin's own, run `sudo bash server/admin-password.sh` on the machine.
- **The backup passphrase was seen by someone else:** run `sudo bash server/new-passphrase.sh`, then make a new backup. Older backups still need the old one.

Never commit `server/.env`.

# For developers

## Requirements

- Node.js 22 or newer
- PostgreSQL 16 or newer
- A dedicated local database and least-privilege database user

## Local setup

Create a NEW empty database. Do not use a Supabase connection string or point this at a production database.

Example on a PostgreSQL host:

```sql
CREATE ROLE worldlink_app LOGIN PASSWORD 'replace-with-a-unique-secret';
CREATE DATABASE worldlink_local OWNER worldlink_app;
```

From the repository root:

```bash
cd server
cp .env.example .env
```

Edit `.env` and set a unique database password. Keep `.env` private and outside Git.

Install dependencies and apply versioned migrations:

```bash
npm ci
npm run migrate
```

Create the first administrator. Set `ADMIN_EMAIL`, `ADMIN_NAME`, and `ADMIN_PASSWORD` in the private server environment first. Use a unique password of at least 12 characters.

```bash
npm run create-admin
```

Start the server:

```bash
npm start
```

By default it binds to `127.0.0.1:8080`. The process liveness endpoint is `http://127.0.0.1:8080/healthz`; database readiness is `http://127.0.0.1:8080/api/health/ready`.

## Current API foundation

- `POST /api/auth/login`: email/password login, Argon2id verification, rate-limited by source IP, and an HttpOnly session cookie.
- `GET /api/auth/me`: current session and role.
- `GET /api/admin/users`: admin/super_admin-only user directory; Viewer, Technical, and Editor roles receive 403.
- `GET /api/aop/docs`: authenticated dashboard-member read with bounded pagination.
- `PUT /api/aop/docs/:collection/:id` and `DELETE /api/aop/docs/:collection/:id`: CSRF-protected writes with the existing Admin/Editor/Technical scope rules.
- `GET /api/aop/public-glance`: signed-in read of the single `nbu6` summary (no figures are shown before sign-in).
- `PUT /api/aop/public-glance`: CSRF-protected Admin/Editor/Technical update of `nbu6` only.
- `POST /api/auth/logout`: CSRF-protected session revocation.
- `POST /api/auth/password`: CSRF-protected password change and revocation of other sessions.
- `GET /api/health/ready`: PostgreSQL connectivity check.

State-changing authentication requests require a same-host Origin and CSRF token. The login response and `/api/auth/me` return the CSRF token; send it in the `X-CSRF-Token` header for logout and password changes.

Role checks are enforced on the admin user-directory endpoint and are reusable for subsequent API routes. Roles are resolved from the existing local schema:
- Admin / super_admin from `worldlink_admins`
- Editor, Technical, Viewer from `aop_dashboard_members`
- Accounts not listed in the membership table have no dashboard role and cannot read protected AOP documents

The dashboard pages use `POST /api/db` (`src/db-api.js`, a fixed list of tables, columns and roles). The `/server` page uses `POST /api/manage/*`, admins only. Every new data endpoint needs its own check on the server; hiding a control in the browser is not security.

## Tests

```bash
DATABASE_URL=postgresql://user:password@127.0.0.1:5432/worldlink_test npm test
```

The database tests run only when the database name contains `test`, because they empty it.

The GitHub Actions workflow creates a disposable PostgreSQL 16 service, installs dependencies, applies the migrations, runs schema smoke assertions, and runs Node tests.

## Security and deployment

- Port 8080 stays on localhost. Other devices come in over HTTPS, on port 8443 or through Tailscale.
- In production, set `NODE_ENV=production` so session cookies are Secure. Use HTTPS end-to-end.
- Do not expose PostgreSQL directly to staff devices; expose only the application API.
- Store database credentials and future email credentials in protected environment configuration, not Git.
- Try restoring a backup before you rely on it.
- Never connect the migration runner to Supabase. The migration files are for the new local database only.
