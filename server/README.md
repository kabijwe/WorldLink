# WorldLink Office Server

This is the office-hosted backend foundation for the approved Supabase replacement. Existing production dashboard pages still use their current backend; this server is not yet a production replacement.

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
npm install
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
- `GET /api/aop/public-glance`: public read of the single `nbu6` summary.
- `PUT /api/aop/public-glance`: CSRF-protected Admin/Editor/Technical update of `nbu6` only.
- `POST /api/auth/logout`: CSRF-protected session revocation.
- `POST /api/auth/password`: CSRF-protected password change and revocation of other sessions.
- `GET /api/health/ready`: PostgreSQL connectivity check.

State-changing authentication requests require a same-host Origin and CSRF token. The login response and `/api/auth/me` return the CSRF token; send it in the `X-CSRF-Token` header for logout and password changes.

Role checks are enforced on the admin user-directory endpoint and are reusable for subsequent API routes. Roles are resolved from the existing local schema:
- Admin / super_admin from `worldlink_admins`
- Editor, Technical, Viewer from `aop_dashboard_members`
- Accounts not listed in the membership table have no dashboard role and cannot read protected AOP documents

This is not yet a complete dashboard API or staff administration UI. Server-side authorization must be applied to every future data endpoint; hiding controls in the browser is not security.

## Tests

```bash
npm test
```

The GitHub Actions workflow creates a disposable PostgreSQL 16 service, installs dependencies, applies the migrations, runs schema smoke assertions, and runs Node tests.

## Security and deployment

- Keep the server bound to localhost until a reviewed HTTPS reverse proxy, firewall rules, authentication, and authorization are in place.
- In production, set `NODE_ENV=production` so session cookies are Secure. Use HTTPS end-to-end.
- Do not expose PostgreSQL directly to staff devices; expose only the application API.
- Store database credentials and future email credentials in protected environment configuration, not Git.
- Back up the database and verify restoration before importing any business records.
- Never connect the migration runner to Supabase. The migration files are for the new local database only.

## Not implemented yet

- Existing dashboard data API and compatibility adapters.
- Staff administration and role-management endpoints.
- EMT and attachment storage migration.
- Scheduled Field Assistant email job.
- HTTPS reverse-proxy/service installation and operational backup automation.
- Supabase export/import and record reconciliation.

No existing production dashboard feature has been switched off in this stage.
