# WorldLink Staff Rate Overview

A static GitHub Pages site based on the uploaded WorldLink Rate Calculator HTML.

## Included
- Retail package rates and 1M / 3M / 6M / 12M terms
- IPTV and STB options
- Beacon router selection and eligibility limits
- BIZ 24 packages, Access Points and ATV options
- Itemised total payable with refundable and non-refundable amounts
- Mobile share-link and print actions

## Publish
The GitHub Actions workflow in `.github/workflows/pages.yml` deploys the root site to GitHub Pages. If Pages is not enabled yet, check **Repository Settings → Pages** and select **GitHub Actions** as the build and deployment source.

## Staff distribution and access
This repository is currently public. Therefore, the source HTML and published Pages website are publicly accessible; sharing the link only with staff does not restrict access. `robots.txt` is only a request to search engines and is not security. Do not publish confidential or staff-restricted rates here. For genuine staff-only access, move this site to an approved private hosting platform or use an eligible private Pages setup under your organization's GitHub plan.

## Updating rates
Edit `index.html` and commit the change. The same Pages URL will update after the workflow deploys.

## Rate integrity
Package rates and calculator rules are retained from the uploaded source file. Verify against the latest authorized WorldLink rate circular before staff distribution.

## NBU-6 performance console (`aop-dashboard.html`)
Daily update, KPI scorecard, AOP tracking (month / quarter / year), new-location expansion (DOTI, BTDI, LWNG, ACHM, BJRA, BHNJ, DRCL), activity log and the FY 83-84 AOP file.

- **Current production setup:** the existing dashboard still uses Supabase. No Supabase dependency has been removed in the migration branch yet.
- **Current sign-in:** the existing WorldLink admin account is shared with `admin.html`.
- **Access levels:** the existing dashboard supports Admin, Editor, Technical and Viewer access.
- **Security note:** the repository is public. Source code and any data embedded in frontend files are publicly accessible.

## Office-hosted local migration (in progress)

The approved replacement architecture uses an office-hosted Node.js server and PostgreSQL as the shared database. IndexedDB may be added as an offline cache. Existing dashboard features will be migrated in stages; the production Supabase integration remains in place until parity tests pass.

### Current office-server foundation

Requirements: Node.js 22 or newer and PostgreSQL 16 or newer. The server uses PostgreSQL (`pg`) and Argon2id (`argon2`).

1. Create a new, empty local PostgreSQL database. Do not use a Supabase connection string.
2. From the repository root:

```bash
cd server
cp .env.example .env
# Edit .env with the local DATABASE_URL and private administrator bootstrap values.
npm install
npm run migrate
npm run create-admin
npm start
```

The server binds to `127.0.0.1:8080` by default. Check process liveness at `http://127.0.0.1:8080/healthz` and database readiness at `http://127.0.0.1:8080/api/health/ready`.

Implemented API foundation:
- PostgreSQL connection pool and versioned migrations.
- Argon2id password hashing and initial administrator bootstrap.
- Session login, current-session lookup, logout and password change.
- HttpOnly/SameSite session cookies, CSRF checks and login rate limiting.
- Role lookup for Admin, Editor, Technical and Viewer.
- Admin-only `GET /api/admin/users` endpoint.

Run tests with `npm test`. GitHub Actions validates the PostgreSQL migrations and runs the Node test suite.

**Migration status:** existing dashboard pages are not yet connected to this server. Daily/monthly/AOP records, EMT uploads, staff management, attachments and scheduled emails have not yet been migrated. Supabase is still used by the current production dashboard; no Supabase data or configuration has been deleted. Do not expose the local server to the office LAN until HTTPS, firewall rules and the remaining authorization/data endpoints have been completed and reviewed.

See [server setup](server/README.md) and [local migration architecture](docs/LOCAL-MIGRATION-ARCHITECTURE.md) for details.
