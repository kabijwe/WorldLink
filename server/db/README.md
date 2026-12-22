# PostgreSQL schema migrations

## Migration 001

`migrations/001_initial_schema.sql` creates the local tables needed to begin replacing the existing Supabase data model:

- `app_users`
- `worldlink_admins`
- `daily_branch_reports`
- `monthly_performance`
- `aop_dashboard_docs`
- `aop_dashboard_members`
- `aop_public_glance`

The JSONB `metrics` and `data` columns intentionally preserve flexible source payloads used by existing reports and the AOP dashboard.

## Apply to a disposable local database

Create a NEW empty database first. Do not point this migration at the Supabase project or an existing production database.

```bash
createdb worldlink_local
psql "postgresql:///worldlink_local" -v ON_ERROR_STOP=1 -f server/db/migrations/001_initial_schema.sql
psql "postgresql:///worldlink_local" -v ON_ERROR_STOP=1 -f server/db/tests/schema-smoke.sql
```

The GitHub Actions workflow runs the migration and smoke assertions against a disposable PostgreSQL 16 service.

## Data import is not implemented yet

This schema is only the local destination foundation. It does not connect to Supabase, export production records, import users, copy Storage objects, or switch any existing dashboard page to PostgreSQL.

Before importing live data, create and verify a read-only source export. Preserve source UUIDs and timestamps. Reconcile row counts and checksums before any application cutover. Keep the source Supabase project and all its data untouched.
