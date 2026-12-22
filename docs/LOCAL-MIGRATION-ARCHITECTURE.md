# WorldLink Local Migration Architecture

## Status

Approved preparation baseline for `feature/worldlink-local-migration`.
This document does not authorize merging, deployment, Supabase deletion, or changes to existing business behaviour.

## Goals and invariants

- Preserve all existing calculator, dashboard, AOP, EMT import, reporting, staff, admin, export, and email workflows.
- Replace Supabase only after each dependent workflow has a verified local replacement.
- Keep the existing `main` branch and production deployment untouched.
- Keep the existing Supabase project, data, users, and storage intact as a recovery source.
- Use small, reviewable commits and record any feature that cannot be preserved before changing it.

## Proposed runtime

Use an office-hosted application server on the office LAN:

- Node.js LTS application server (HTTP API and static frontend delivery).
- PostgreSQL as the shared authoritative database. This is preferred over SQLite for concurrent staff writes, transactions, backups, and multi-user operation.
- Existing browser pages retained initially; migrate their data access behind a compatibility API in small steps.
- IndexedDB as an optional offline/read cache, never as the authoritative multi-user store.
- Local filesystem storage for uploaded documents, with database metadata and controlled download endpoints.
- HTTPS on the office LAN, with a trusted internal certificate.
- A scheduled server-side job for Field Assistant email reports; credentials held only in server environment configuration.

The office server must be reachable by staff devices on the approved LAN/VPN. GitHub Pages cannot host this private shared database or enforce server-side authorization, so the local application will be served by the office server. GitHub remains the source repository and review workflow.

## Security model

- Passwords stored as Argon2id hashes; no plaintext passwords or secrets in browser code, Git, or localStorage.
- Server-side sessions in secure, HttpOnly, SameSite cookies; CSRF protection for state-changing requests.
- Server-side RBAC for Admin, Editor, Technical, and Viewer. Frontend visibility is not an authorization boundary.
- Validate and authorize every read/write endpoint and uploaded file.
- Store uploads outside the public web root; enforce size/type limits and safe filenames.
- Audit actor, action, record, timestamp, and relevant change metadata.
- Restrict public summary endpoints to explicitly approved aggregate fields.
- Secrets supplied through environment variables or a protected secret store.
- Backups encrypted at rest and tested through restore drills.

## Supabase replacement map

| Supabase capability | Local replacement |
|---|---|
| PostgreSQL tables / JSONB | PostgreSQL schema preserving source IDs and JSON payloads where required |
| Supabase Auth | Local account, Argon2id password hashing, and server-side sessions |
| Row Level Security | API authorization middleware and database least-privilege service account |
| Supabase Storage (if live buckets/data exist) | Private local file store plus metadata table and authorized file API |
| Edge Functions | Node.js server modules / background jobs |
| Cron / pg_net | OS scheduler or a server-side scheduler with a single-instance lock |
| Realtime / polling | First retain compatible polling; evaluate authenticated SSE only after parity tests |
| Public-glance view | Read-only aggregate API with an explicit field allowlist |

## Data migration and preservation

1. Inventory live Supabase tables, views, functions, triggers, policies, auth users, and storage buckets.
2. Produce a timestamped export and retain it outside the application repository.
3. Export table data with original IDs, timestamps, JSONB values, and relationships.
4. Inventory Storage objects separately and download them without deleting or modifying source objects.
5. Import into a staging PostgreSQL instance; preserve source data and record counts.
6. Compare row counts, key distributions, null counts, date ranges, and deterministic checksums.
7. Reconcile differences and test representative historical reports and uploaded files.
8. Migrate user identities and roles. Do not assume Supabase password hashes are compatible; use a verified hash migration or a secure password-reset/invitation flow.
9. Keep Supabase untouched and available for rollback until the owner separately approves any later retirement.

No migration step in this project will issue destructive SQL or delete Supabase data.

## Rollout sequence

1. Baseline inventory and branch isolation.
2. Server skeleton, configuration validation, health endpoint, and local development instructions.
3. PostgreSQL schema, migrations, repository layer, and backup/restore commands.
4. Authentication, sessions, RBAC, CSRF, and audit log.
5. Compatibility API for existing dashboard data operations.
6. Migrate daily/monthly/AOP and historical reporting with parity checks.
7. Migrate EMT uploads, previews, import history, and file access.
8. Migrate staff/admin workflows and role-specific permissions.
9. Migrate scheduled FA email reporting.
10. Remove Supabase client code, keys, setup references, and unused packages only after dependency scans and regression tests pass.
11. Full regression, security, backup/restore, and office-LAN acceptance tests.
12. Present results for owner review. No merge or deployment without separate approval.

## Acceptance criteria

- All existing user-visible features have a documented baseline and a passing replacement test, or an explicit owner-approved exception.
- All records and files in scope are reconciled against the source export.
- Authorization is enforced by the server for every protected operation.
- No Supabase URL, anon key, service-role key, or Supabase SDK remains in runtime code after final removal.
- No credentials or confidential operational records are committed to Git.
- Backup and restore are demonstrated on a clean staging instance.
- README setup works on a clean supported office-server environment.
- Production `main` remains unchanged until a separate merge approval.

## Known prerequisites and items requiring owner-side access

- Read-only access to the live Supabase project to inventory/export production data and storage.
- Office server OS, hostname/IP, network reachability, and administrator access for installation and TLS.
- Resend or SMTP configuration for the existing scheduled email workflow.
- A safe place outside Git to store database exports and backups.
