# WorldLink Office Server

This directory contains the first, intentionally small foundation for the office-hosted application server. It does not yet replace dashboard data access or Supabase.

## Requirements

- Node.js 22 or newer
- No npm packages are required for this foundation

## Run locally

From the repository root:

```bash
cd server
cp .env.example .env
node src/server.js
```

The initial configuration binds to `127.0.0.1` only. Open `http://127.0.0.1:8080/healthz` to check process liveness.

To change the port:

```bash
PORT=9090 node src/server.js
```

Do not bind to `0.0.0.0` or expose the service to the office LAN until HTTPS, authentication, authorization, and firewall rules are implemented and reviewed.

## Tests

```bash
npm test
```

The health endpoint is a process-liveness check only. It does not mean PostgreSQL, authentication, file storage, or email services are connected or ready.

## Planned next steps

1. PostgreSQL migrations and repository layer.
2. Server-side authentication, sessions, CSRF protection, and RBAC.
3. Authorized file storage and audit logging.
4. Dashboard compatibility API and staged feature migration.
5. HTTPS deployment and operational backup/restore procedures.

Never commit a real `.env` file, database export, password, API token, or operational data.
