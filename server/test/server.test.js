import test from "node:test";
import assert from "node:assert/strict";
import { createAppServer } from "../src/server.js";

test("GET /healthz returns process liveness without claiming database readiness", async (t) => {
  const server = createAppServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve, reject) =>
    server.close((error) => error ? reject(error) : resolve())
  ));

  const address = server.address();
  const response = await fetch(`http://127.0.0.1:${address.port}/healthz`);
  const payload = await response.json();

  assert.equal(response.status, 200);
  assert.equal(payload.status, "ok");
  assert.equal(payload.scope, "process-liveness");
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
});

test("unknown and private paths are not served", async (t) => {
  const server = createAppServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve, reject) =>
    server.close((error) => error ? reject(error) : resolve())
  ));

  const address = server.address();
  for (const path of ["/nothing", "/server/.env", "/server/src/server.js", "/README.md", "/database/schema.json", "/assets/..%2fREADME.md", "/%2e%2e/etc/passwd", "/.git/config", "/vendor/nothing.js", "/supabase-setup.sql"]) {
    const response = await fetch(`http://127.0.0.1:${address.port}${path}`);
    assert.equal(response.status, 404, path);
  }
});

test("health endpoint rejects unsupported methods", async (t) => {
  const server = createAppServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve, reject) =>
    server.close((error) => error ? reject(error) : resolve())
  ));

  const address = server.address();
  const response = await fetch(`http://127.0.0.1:${address.port}/healthz`, {
    method: "POST"
  });
  assert.equal(response.status, 405);
  assert.equal(response.headers.get("allow"), "GET, HEAD");
});

test("login rejects requests without a same-origin Origin header", async (t) => {
  const server = createAppServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve, reject) =>
    server.close((error) => error ? reject(error) : resolve())
  ));

  const address = server.address();
  const response = await fetch(`http://127.0.0.1:${address.port}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "staff@example.invalid", password: "not-a-real-password" })
  });
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: "origin_not_allowed" });
});

test("database readiness reports unavailable when PostgreSQL is not reachable", async (t) => {
  const fakePool = { query: async () => { throw new Error("database offline"); } };
  const server = createAppServer({ pool: fakePool });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve, reject) =>
    server.close((error) => error ? reject(error) : resolve())
  ));

  const address = server.address();
  const response = await fetch(`http://127.0.0.1:${address.port}/api/health/ready`);
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { status: "not_ready" });
});

function sessionPool(role) {
  return {
    async query(sql) {
      if (sql.includes("SELECT s.user_id")) {
        return {
          rows: [{
            user_id: "00000000-0000-4000-8000-000000000001",
            csrf_token: "b".repeat(64),
            email: "member@example.invalid",
            display_name: "Test Member",
            is_active: true,
            must_reset_password: false,
            role
          }]
        };
      }
      if (sql.includes("UPDATE app_sessions")) return { rowCount: 1, rows: [] };
      if (sql.includes("SELECT u.id, u.email")) {
        return {
          rows: [{
            id: "00000000-0000-4000-8000-000000000001",
            email: "admin@example.invalid",
            display_name: "Test Admin",
            is_active: true,
            role: "admin"
          }]
        };
      }
      throw new Error("Unexpected SQL in test: " + sql);
    }
  };
}

test("admin user directory denies viewer role", async (t) => {
  const server = createAppServer({ pool: sessionPool("viewer") });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve, reject) =>
    server.close((error) => error ? reject(error) : resolve())
  ));

  const address = server.address();
  const response = await fetch(`http://127.0.0.1:${address.port}/api/admin/users`, {
    headers: { Cookie: "wl_session=" + "a".repeat(64) }
  });
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: "forbidden" });
});

test("admin user directory returns users only to an admin role", async (t) => {
  const server = createAppServer({ pool: sessionPool("admin") });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve, reject) =>
    server.close((error) => error ? reject(error) : resolve())
  ));

  const address = server.address();
  const response = await fetch(`http://127.0.0.1:${address.port}/api/admin/users`, {
    headers: { Cookie: "wl_session=" + "a".repeat(64) }
  });
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.users.length, 1);
  assert.equal(payload.users[0].email, "admin@example.invalid");
});

function aopReadPool(role, docs = []) {
  return {
    async query(sql) {
      if (sql.includes("SELECT s.user_id")) {
        return {
          rows: [{
            user_id: "00000000-0000-4000-8000-000000000001",
            csrf_token: "b".repeat(64),
            email: "member@example.invalid",
            display_name: "Test Member",
            is_active: true,
            must_reset_password: false,
            role
          }]
        };
      }
      if (sql.includes("UPDATE app_sessions")) return { rowCount: 1, rows: [] };
      if (sql.includes("FROM aop_dashboard_docs")) return { rows: docs };
      if (sql.includes("FROM aop_public_glance")) return { rows: [{ id: "nbu6", data: { paidSales: 18 } }] };
      throw new Error("Unexpected SQL in test: " + sql);
    }
  };
}

test("viewer can read AOP documents after authentication", async (t) => {
  const server = createAppServer({
    pool: aopReadPool("viewer", [{ col: "days", id: "day-1", data: { paidSales: 2 } }])
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve, reject) =>
    server.close((error) => error ? reject(error) : resolve())
  ));

  const address = server.address();
  const response = await fetch(`http://127.0.0.1:${address.port}/api/aop/docs?col=days`, {
    headers: { Cookie: "wl_session=" + "a".repeat(64) }
  });
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.docs[0].id, "day-1");
  assert.equal(payload.docs[0].data.paidSales, 2);
});

test("unassigned account cannot read protected AOP documents", async (t) => {
  const server = createAppServer({ pool: aopReadPool(null) });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve, reject) =>
    server.close((error) => error ? reject(error) : resolve())
  ));

  const address = server.address();
  const response = await fetch(`http://127.0.0.1:${address.port}/api/aop/docs`, {
    headers: { Cookie: "wl_session=" + "a".repeat(64) }
  });
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: "forbidden" });
});

test("public glance is readable without authentication", async (t) => {
  const server = createAppServer({ pool: aopReadPool(null) });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve, reject) =>
    server.close((error) => error ? reject(error) : resolve())
  ));

  const address = server.address();
  const response = await fetch(`http://127.0.0.1:${address.port}/api/aop/public-glance`);
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.glance.id, "nbu6");
});
