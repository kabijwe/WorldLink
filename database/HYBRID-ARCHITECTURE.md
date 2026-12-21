# Hybrid database architecture — implementation plan

## Objective

Add offline continuity to the existing WorldLink dashboard without replacing
its production data service or changing the live dashboard during development.

## Architecture

```
Dashboard feature modules
        |
        v
Backend-neutral data interface
        |
        +---- Local repository (IndexedDB)
        |          |
        |          +---- encrypted pending-change queue (planned)
        |
        +---- Remote repository adapter
                   |
                   +---- Existing Supabase project (first adapter)
                              |
                              +---- existing tables + existing RLS
```

The browser should read from the local cache for fast rendering and offline
continuity. Writes should be recorded locally and queued for remote delivery.
When online and authenticated, the sync worker sends queued operations and
updates the cache with the canonical server response.

## Non-negotiable rules

- Supabase authentication and RLS remain authoritative for online access.
- Never embed a service-role key or database password in client code.
- Never trust locally cached role or membership data to authorize a remote
  operation.
- Do not silently use last-write-wins for conflicting edits.
- Do not cache sensitive admin/member records.
- Do not enable real operational data in the offline queue until encryption,
  retention, logout cleanup, and device-sharing behaviour have been reviewed.
- No production page is switched to the hybrid adapter until its integration
  tests pass.

## First migration scope

1. Daily reports: `daily_branch_reports`.
2. Monthly and historical AOP periods: `monthly_performance`.
3. Keep `worldlink_admins` and `aop_dashboard_members` remote-only.
4. Review `aop_dashboard_docs` separately before enabling any local cache.

The existing dashboard code uses the first two tables for report workflows.
The actual live SQL schema, triggers, constraints and RLS policies still need
to be inspected before final field mappings are implemented.

## Sync protocol

Each queued operation needs:
- a unique operation ID for retry safety;
- collection/table and record ID;
- operation type and payload;
- the remote base version or base snapshot;
- local creation time and retry metadata.

On reconnect:
1. Confirm a valid authenticated session.
2. Re-check remote authorization through normal Supabase requests/RLS.
3. Fetch the current remote row for the target record.
4. If the remote row still matches the saved base version, apply the queued
   change and store the canonical response locally.
5. If it differs, mark the item as a conflict and require an explicit choice.
6. Retry transient network failures with bounded backoff; do not discard queued
   data after a failed request.
7. Mark an operation complete only after the server confirms it.

Because the existing tables may not expose a reliable version column, use a
validated snapshot/hash strategy initially or add a server-managed version
column only after a reviewed SQL migration. Do not assume `updated_at` exists.

## Required test gates

- online read/write with an authenticated user;
- offline create/update/delete and browser restart;
- reconnect and retry after transient failure;
- duplicate delivery / idempotent retry;
- two-device concurrent edit conflict;
- expired session and revoked permission;
- logout and shared-device cleanup;
- export, encrypted backup and restore;
- regression tests for current daily, monthly and AOP workflows.

## Release sequence

Phase A — documentation and repository inventory (this change).
Phase B — IndexedDB repository and deterministic unit tests.
Phase C — Supabase adapter and mock integration tests.
Phase D — isolated feature-flagged dashboard integration.
Phase E — staging verification and user acceptance.
Phase F — only after explicit approval, merge and deploy.

The production `main` branch and GitHub Pages deployment remain unchanged
through phases A–E.
