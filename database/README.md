# WorldLink database foundation

This repository is the existing public WorldLink application repository. The
database work is being developed on a feature branch and does not change the
production dashboard until integration has been reviewed and tested.

## Current phase: local adapter

`database/local-db.js` is a lightweight local testing adapter. It uses browser
localStorage and keeps each browser/device's data separate. It is not a shared
database, is not encrypted, and is not connected to GitHub or Supabase.

## Hybrid target architecture

The planned production architecture is local-first with controlled online sync:

1. **Local data layer:** IndexedDB cache for supported dashboard records.
2. **Pending-change queue:** retain offline creates/updates/deletes and retry them
   when connectivity returns.
3. **Remote adapter:** communicate with the configured backend through a
   backend-neutral interface. The existing Supabase project is the first
   compatibility target; replacing it later must not require rewriting pages.
4. **Authentication and authorization:** keep server-side authentication and
   row-level access rules authoritative. A cached browser session must never
   grant new server permissions.
5. **Conflict handling:** compare the local base version with the latest remote
   record. Flag conflicts for review; do not silently overwrite either copy.
6. **Backup and recovery:** provide explicit export/restore with validation.
   Sensitive exports must be encrypted before leaving the device.

## Migration safety

- Existing production pages and their current Supabase queries remain unchanged
  during the foundation phase.
- Migrate one data area at a time, beginning with daily and monthly reports.
- Keep the current remote tables as the source of truth during the first
  integration. Do not create duplicate tables or run destructive migrations.
- Preserve existing identifiers, field names, roles, and RLS policies.
- A feature is not considered migrated until online, offline, reconnect,
  conflict, authorization, and restore tests pass.

## Data security boundary

The GitHub repository is public. Commit application code, documentation,
synthetic fixtures, and non-sensitive schema descriptions only. Never commit
real staff/customer information, credentials, financial information, or
operational reports.

Browser localStorage and IndexedDB are not automatically encrypted. Do not
cache confidential records or queue real operational data until an encryption
and device-access design has been implemented and reviewed. Never put a
Supabase service-role key, database password, or GitHub personal access token
in browser code.

GitHub Pages is static hosting, not a secure writable multi-user database.

## Existing data areas identified for migration

| Dashboard area | Current remote object | Migration notes |
| --- | --- | --- |
| Daily reports | `daily_branch_reports` | Preserve report date, branch, metrics, notes and record ID. |
| Monthly / AOP performance | `monthly_performance` | Preserve period type/label, metrics, notes and source metadata. |
| Admin allow-list | `worldlink_admins` | Keep remote-only; authorization must remain server enforced. |
| AOP dashboard members | `aop_dashboard_members` | Keep remote-only; do not use an offline cache as an access-control source. |
| AOP dashboard documents | `aop_dashboard_docs` | Inspect payload and RLS before deciding whether offline caching is permitted. |

This inventory is based on the existing dashboard code, not a complete
inspection of the live database schema. Confirm actual columns, constraints,
triggers, and RLS policies before writing a production adapter.

## Tests

Run the local adapter tests with Node.js 18+:

```sh
node --test database/local-db.test.mjs
```

The current tests validate only the local adapter. They do not validate the
hybrid sync layer or integration with the production dashboard.
