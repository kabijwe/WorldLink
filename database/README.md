# WorldLink Git-local database (Phase 1)

This is a **local testing adapter**, not a shared online database. It uses browser
localStorage and keeps each browser/device's data separate. No GitHub token,
Supabase key, API credential, or server endpoint is required.

## Use in a browser module

```js
import { createLocalDatabase } from "./database/local-db.js";
const db = createLocalDatabase();
const report = db.insert("daily_reports", {
  branchCode: "BTDI",
  reportDate: "2026-12-20",
  metrics: { paidSales: 0, churn: 0, growth: 0 }
});
console.log(db.list("daily_reports"));
```

## Data management

- `db.stats()`: collection counts and last update
- `db.exportData()`: JSON backup string; download/store it securely
- `db.importData(json, "replace" | "merge")`: validated restore/import
- `db.reset()`: clear all local collections
- Collections: `branches`, `staff`, `daily_reports`, `monthly_reports`, `activity_logs`

The adapter is intentionally independent of the current dashboard and Supabase
code. Existing pages remain on their current backend until each feature is
migrated and tested. Future Supabase/PostgreSQL adapters should implement the
same CRUD/export contract and map fields to the existing tables.

## Private repository boundary

The application repository is public. Do not put actual staff lists, customer
information, credentials, financial data, or real operational reports here.
Create a separate **private** repository in GitHub for controlled schema and
encrypted/offline backup artifacts. The GitHub connector used for this change
does not expose repository creation, so the private repository itself has not
been created by this commit.

GitHub Pages cannot securely access a private repository as a live database.
This adapter therefore does not sync with GitHub and does not provide
multi-user collaboration. Browser localStorage is not encrypted and can be
cleared by the browser; export backups should be encrypted before being stored
in the private repository.

## Test

Run with Node.js 18+:

```sh
node --test database/local-db.test.mjs
```
