# Staff Portal implementation

This work is isolated on `feature/worldlink-staff-portal`, based on
`feature/worldlink-local-migration`. It does not alter `main`, GitHub Pages,
or any existing dashboard page.

## Initial implementation slice

- Additive PostgreSQL schema for departments, staff directory, work/personal phone
  classification, staff portal accounts, manager department assignments, CV sections,
  private personal details, certificates, private file metadata, report presets, and
  password-reset tokens.
- Server-side access policy helpers and tests for Admin, Manager, and Staff visibility.
- No employee directory rows, personal phone numbers, credentials, or certificate files
  are committed to this repository.

## Access policy baseline

- Admin: full staff administration and access to personal details.
- Manager: staff records and certificates only in assigned departments; personal
  contact information, DOB, home address and emergency contacts are hidden.
- Staff: own profile and own records; own personal details are visible only to the
  authenticated subject and Admin.

The policy is enforced by server-side helpers and must be applied by every route.
UI hiding alone is not an access control.

## Remaining implementation work

1. Integrate Staff Portal role resolution with authenticated sessions.
2. Add authenticated directory/profile/certificate CRUD routes and private file upload/download.
3. Add directory and profile UI with bookmarkable profile routes.
4. Add report generation/export and certificate expiry notification jobs.
5. Add password-reset delivery, account invitation and manager assignment UI.
6. Import the employee list through a private ignored runtime file after Admin confirms
   the target department/role mappings.
7. Add API integration tests, full regression coverage, deployment configuration,
   backup/restore automation and operational runbooks.

## Runtime data handling

Use a private import file under `server/private/` (ignored by Git) or an encrypted
out-of-repository transfer. Never put staff rows or passwords in a migration, fixture,
test snapshot, issue, or public GitHub commit.
