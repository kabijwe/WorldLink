// Runs only with DATABASE_URL set to a disposable database whose name contains "test".
import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const url = process.env.DATABASE_URL || "", skip = !/test/.test(url.split("/").pop()) && "needs a test database";
export function fakeSupabase(tables) {
  const log = [];
  const s = createServer(async (q, r) => {
    let b = ""; for await (const c of q) b += c; const u = new URL(q.url, "http://x"); log.push(`${q.method} ${u.pathname}`);
    const out = (c, j) => { r.writeHead(c, { "Content-Type": "application/json" }); r.end(JSON.stringify(j)); };
    if (u.pathname === "/auth/v1/token") { const p = JSON.parse(b); return p.password === "right-password" ? out(200, { access_token: p.email.startsWith("viewer") ? "V" : "A" }) : out(400, { error_description: "Invalid login credentials" }); }
    if (u.pathname === "/rest/v1/rpc/aop_dashboard_role") return out(200, /V$/.test(q.headers.authorization) ? "viewer" : "admin");
    if (u.pathname === "/auth/v1/logout") return out(200, {});
    const t = tables[u.pathname.slice(9)]; if (!t || q.method !== "GET") return out(404, { code: "PGRST205", message: `Could not find the table 'public${u.pathname.slice(8).replace("/", ".")}' in the schema cache` });
    const k = u.searchParams.get("order").split(","), sorted = [...t].sort((a, c) => k.map((x) => a[x]).join("|") < k.map((x) => c[x]).join("|") ? -1 : 1), o = +u.searchParams.get("offset"); out(200, sorted.slice(o, o + +u.searchParams.get("limit")));
  });
  return { s, log, start: () => new Promise((ok) => s.listen(0, "127.0.0.1", () => ok(`http://127.0.0.1:${s.address().port}`))) };
}
export function sample() {
  const uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`, ts = "2026-12-20T04:10:11.123456+00:00", docs = [];
  for (let i = 1; i <= 230; i++) docs.push({ col: "days", id: `d${String(i).padStart(4, "0")}`, data: { m: 6, d: i, inst: i / 7, t: { a: null, z: [1, "नेपाल 'q' \"x\""] } }, updated_by: uid(9), updated_at: ts });
  docs.push({ col: "sites", id: "fa-mail", data: { map: { fa_ram: "ram@example.com" } }, updated_by: null, updated_at: ts });
  return { daily_branch_reports: [{ id: uid(1), report_date: "2026-12-20", region: "Region 7", unit_code: "NBU-6", branch_name: "Region-7 NBU-6", metrics: { churn: 2 }, notes: null, created_by: uid(9), created_at: ts, updated_at: ts }],
    monthly_performance: [{ id: uid(2), month_start: "2026-12-01", region: "Region 7", unit_code: "NBU-6", branch_name: null, metrics: { a: 1.5 }, notes: "x", created_by: uid(9), created_at: ts, updated_at: ts }],
    aop_dashboard_docs: docs, aop_dashboard_members: [{ email: "tech@example.com", name: "Tech", role: "technical", added_by: uid(9), added_at: ts }, { email: "view@example.com", name: null, role: "viewer", added_by: null, added_at: ts }],
    aop_public_glance: [{ id: "nbu6", data: { tiles: [] }, updated_at: ts }] };
}

test("local app end to end", { skip }, async (t) => {
  process.env.NODE_ENV = "test";
  const { getPool, closePool } = await import("../src/db.js"), { runMigrations } = await import("../src/migrate.js"), { createInitialAdmin } = await import("../src/create-admin.js"), { createAppServer } = await import("../src/server.js"), { runDueJobs } = await import("../src/jobs.js"), { sendFaReports } = await import("../src/fa-report.js");
  const pool = getPool(); await runMigrations(pool);
  await pool.query("TRUNCATE app_users, worldlink_admins, daily_branch_reports, monthly_performance, aop_dashboard_docs, aop_dashboard_members, aop_public_glance, app_settings, app_sessions, app_audit_log CASCADE");
  await createInitialAdmin(pool, { email: "admin@example.com", password: "admin password 1", name: "Admin" });
  const src = sample(), fake = fakeSupabase(src), dir = await mkdtemp(join(tmpdir(), "wl-"));
  Object.assign(process.env, { SUPABASE_URL: await fake.start(), SUPABASE_KEY: "k", BACKUP_DIR: dir, BACKUP_PASSPHRASE: "a long passphrase" });
  const server = createAppServer({ config: { cookieSecure: false } }); await new Promise((ok) => server.listen(0, "127.0.0.1", ok)); const base = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => { server.closeAllConnections(); server.close(); fake.s.closeAllConnections(); fake.s.close(); await closePool(); });
  const client = () => { let cookie = "", csrf = ""; const c = { async post(p, b, h = {}) { const r = await fetch(base + p, { method: "POST", headers: { "Content-Type": "application/json", Origin: base, Cookie: cookie, "X-CSRF-Token": csrf, ...h }, body: b instanceof Buffer ? b : JSON.stringify(b || {}) }); const sc = r.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0]; const j = await r.json(); if (j.csrfToken) csrf = j.csrfToken; return { status: r.status, j }; }, db: (q, h) => c.post("/api/db", q, h), act: (n, b) => c.post("/api/manage/" + n, b), login: (email, password) => c.post("/api/auth/login", { email, password }) }; return c; };
  const admin = client(), anon = client();
  assert.equal((await admin.login("admin@example.com", "admin password 1")).status, 200);

  await t.test("nothing private is readable without signing in", async () => {
    for (const table of ["aop_dashboard_docs", "daily_branch_reports", "monthly_performance", "aop_dashboard_members", "worldlink_admins"]) assert.equal((await anon.db({ op: "select", table })).status, 401, table);
    assert.equal((await anon.db({ op: "select", table: "aop_public_glance" })).status, 200);
    assert.equal((await anon.act("status")).status, 401);
    assert.equal((await fetch(base + "/api/manage/file?name=x")).status, 401);
  });
  await t.test("copy refuses wrong passwords and accounts that can't see everything", async () => {
    assert.match((await admin.act("copy_run", { email: "a@b.co", password: "no" })).j.message, /did not accept/);
    assert.match((await admin.act("copy_run", { email: "viewer@b.co", password: "right-password" })).j.message, /not an admin/);
    assert.equal(+(await pool.query("select count(*) n from aop_dashboard_docs")).rows[0].n, 0);
  });
  await t.test("copy brings every record, checks it and only reads from Supabase", async () => {
    const r = await admin.act("copy_run", { email: "a@b.co", password: "right-password" }); assert.equal(r.status, 200, r.j.message);
    for (const [k, v] of Object.entries(r.j.check)) assert.deepEqual([v.supabase, v.here, v.same, v.differ, v.missing, v.extra], [src[k].length, src[k].length, src[k].length, 0, 0, 0], k);
    assert.ok(fake.log.every((l) => /^GET \/rest|^POST \/auth|^POST \/rest\/v1\/rpc\/aop_dashboard_role$/.test(l)));
    src.aop_dashboard_docs[0].data.inst = 99; src.aop_dashboard_docs.push({ col: "logs", id: "n1", data: { x: 1 }, updated_by: null, updated_at: "2026-12-21T00:00:00Z" });
    const c = (await admin.act("copy_check", { email: "a@b.co", password: "right-password" })).j.check.aop_dashboard_docs; assert.deepEqual([c.differ, c.missing, c.extra], [1, 1, 0]);
    const again = await admin.act("copy_run", { email: "a@b.co", password: "right-password" }); assert.equal(again.status, 200); assert.match(again.j.backup, /^worldlink-/);
  });
  await t.test("a Supabase without the sign-in page figures still copies, any other missing table stops it", async () => {
    const go = (n) => admin.act(n, { email: "a@b.co", password: "right-password" }), glance = src.aop_public_glance, daily = src.daily_branch_reports;
    delete src.aop_public_glance;
    assert.equal((await go("copy_check")).j.check.aop_public_glance.absent, true);
    const r = await go("copy_run"); assert.equal(r.status, 200, r.j.message); assert.equal(r.j.check.aop_dashboard_docs.same, src.aop_dashboard_docs.length); assert.equal(r.j.check.aop_public_glance.here, 1, "what was here is kept");
    delete src.daily_branch_reports; const n = async () => +(await pool.query("select count(*) n from daily_branch_reports")).rows[0].n;
    const x = await go("copy_run"); assert.equal(x.status, 502); assert.match(x.j.message, /daily_branch_reports/); assert.equal(await n(), 1);
    src.aop_public_glance = glance; src.daily_branch_reports = daily; assert.equal((await go("copy_run")).status, 200);
  });
  let tech = client(), view = client();
  await t.test("people get accounts, must change the temporary password, and keep their level", async () => {
    for (const [who, email, role] of [[tech, "tech@example.com", "technical"], [view, "view@example.com", "viewer"]]) {
      const p = (await admin.act("user_add", { email, role })).j.password; assert.match(p, /^[a-z2-9]{4}(-[a-z2-9]{4}){3}$/);
      const l = await who.login(email, p); assert.equal(l.j.user.mustResetPassword, true);
      assert.equal((await who.db({ op: "select", table: "aop_dashboard_docs" })).status, 403);
      assert.equal((await who.post("/api/auth/password", { currentPassword: p, newPassword: "a brand new password" })).status, 200);
      assert.equal((await who.db({ op: "rpc", name: "aop_dashboard_role" })).j.data, role);
    }
    assert.equal((await admin.act("user_role", { email: "admin@example.com", role: "viewer" })).status, 400, "last admin stays");
    assert.equal((await admin.act("user_active", { email: "admin@example.com", on: false })).status, 400);
  });
  await t.test("levels are enforced on the server", async () => {
    const put = (c, col, id) => c.db({ op: "upsert", table: "aop_dashboard_docs", values: { col, id, data: { v: 1 } } }).then((r) => r.status);
    assert.deepEqual([await put(tech, "kpis", "tech-m06"), await put(tech, "logs", "a"), await put(tech, "sites", "tk-0"), await put(tech, "sites", "achf-1")], [200, 200, 200, 200]);
    assert.deepEqual([await put(tech, "kpis", "m06"), await put(tech, "days", "d1"), await put(tech, "sites", "bill-m01"), await put(view, "logs", "b"), await put(view, "kpis", "tech-m06")], [403, 403, 403, 403, 403]);
    assert.equal((await tech.db({ op: "upsert", table: "aop_dashboard_docs", values: [{ col: "logs", id: "ok", data: {} }, { col: "days", id: "no", data: {} }] })).status, 403, "one bad row stops all");
    assert.equal((await tech.db({ op: "delete", table: "aop_dashboard_docs", filters: [{ op: "eq", column: "col", value: "logs" }] })).status, 400, "whole key needed");
    for (const table of ["daily_branch_reports", "aop_dashboard_members"]) assert.equal((await view.db({ op: "select", table })).status, 403);
    assert.equal((await tech.db({ op: "upsert", table: "aop_dashboard_members", values: { email: "tech@example.com", role: "editor" } })).status, 403);
    assert.equal((await view.act("status")).status, 403);
    assert.deepEqual((await view.db({ op: "select", table: "worldlink_admins" })).j.data, []);
    assert.equal((await admin.db({ op: "insert", table: "worldlink_admins", values: { user_id: "x" } })).status, 403);
    assert.equal((await admin.db({ op: "select", table: "app_users" })).status, 404);
    assert.equal((await admin.db({ op: "select", table: "aop_dashboard_docs", columns: 'id,(select password_hash from app_users limit 1)' })).status, 400);
    assert.equal((await admin.db({ op: "select", table: "aop_dashboard_docs", filters: [{ op: "eq", column: 'id" or 1=1 --', value: 1 }] })).status, 400);
    assert.equal((await admin.db({ op: "delete", table: "aop_dashboard_docs", filters: [{ op: "eq", column: "col", value: "logs" }, { op: "eq", column: "id", value: "a" }] }, { "X-CSRF-Token": "wrong" })).status, 403);
    assert.equal((await admin.db({ op: "upsert", table: "aop_dashboard_docs", values: { col: "logs", id: "x", data: {} } }, { Origin: "https://evil.example" })).status, 403);
  });
  await t.test("queries behave as the pages expect", async () => {
    const d = (await admin.db({ op: "select", table: "daily_branch_reports", columns: "id,report_date,metrics", filters: [{ op: "eq", column: "report_date", value: "2026-12-20" }], order: [{ column: "created_at", ascending: false }], limit: 1 })).j.data; assert.equal(d[0].report_date, "2026-12-20");
    assert.equal((await admin.db({ op: "update", table: "daily_branch_reports", values: { metrics: { churn: 5 } }, filters: [{ op: "eq", column: "id", value: d[0].id }] })).status, 200);
    assert.equal((await admin.db({ op: "select", table: "daily_branch_reports" })).j.data[0].metrics.churn, 5);
    assert.equal((await admin.db({ op: "select", table: "monthly_performance", filters: [{ op: "in", column: "month_start", value: ["2026-12-01", "2026-11-01"] }] })).j.data.length, 1);
    assert.equal((await admin.db({ op: "insert", table: "monthly_performance", values: { month_start: "2026-12-05", metrics: {} } })).status, 400);
    const a = (await admin.db({ op: "select", table: "aop_dashboard_docs", limit: 100, offset: 200 })).j; assert.ok(a.version);
    assert.equal((await admin.db({ op: "select", table: "aop_dashboard_docs", known: a.version })).j.same, true);
    await admin.db({ op: "upsert", table: "aop_dashboard_docs", values: { col: "logs", id: "new", data: { a: 1 } } }); assert.notEqual((await admin.db({ op: "select", table: "aop_dashboard_docs", known: a.version })).j.same, true);
  });
  await t.test("the switch locks copying", async () => {
    assert.equal((await admin.act("live", { on: true })).status, 200); assert.equal((await admin.act("copy_run", { email: "a@b.co", password: "right-password" })).status, 409);
  });
  await t.test("backups are encrypted and bring everything back", async () => {
    const before = (await pool.query("select md5(string_agg(col||id||data::text,'' order by col,id)) h, count(*) n from aop_dashboard_docs")).rows[0], b = (await admin.act("backup")).j, raw = await readFile(join(dir, b.name));
    assert.ok(!raw.includes("tech@example.com")); await pool.query("DELETE FROM aop_dashboard_docs"); await pool.query("UPDATE app_users SET display_name = 'changed'");
    assert.equal((await admin.act("restore", { name: b.name, passphrase: "the wrong passphrase" })).status, 400); assert.equal(+(await pool.query("select count(*) n from aop_dashboard_docs")).rows[0].n, 0);
    const r = await admin.act("restore", { name: b.name }); assert.equal(r.status, 200, r.j.message);
    assert.deepEqual((await pool.query("select md5(string_agg(col||id||data::text,'' order by col,id)) h, count(*) n from aop_dashboard_docs")).rows[0], before);
    assert.equal((await admin.act("status")).status, 401, "signed out after a restore"); assert.equal((await admin.login("admin@example.com", "admin password 1")).status, 200);
  });
  await t.test("daily jobs run once a day, and mails wait for the switch", async () => {
    let n = 0, m = 0; const jobs = { backupNow: async () => { n++; return {}; }, sendFaReports: async () => { m++; return {}; } }, env = { BACKUP_DIR: dir, RESEND_API_KEY: "k" }, at = (h) => Date.parse(`2026-12-26T${h}:00+05:45`);
    await runDueJobs(pool, env, at("07:59"), jobs); assert.deepEqual([n, m], [0, 0]); await runDueJobs(pool, env, at("08:01"), jobs); await runDueJobs(pool, env, at("09:00"), jobs); assert.deepEqual([n, m], [0, 1]);
    await runDueJobs(pool, env, at("21:00"), jobs); await runDueJobs(pool, env, at("23:00"), jobs); assert.deepEqual([n, m], [1, 1]);
    await admin.act("live", { on: false }); await runDueJobs(pool, env, at("08:00") + 864e5, jobs); assert.equal(m, 1);
  });
  await t.test("report email goes to the saved address", async () => {
    const sent = []; const r = await sendFaReports(pool, { RESEND_API_KEY: "k" }, async (u, o) => { sent.push(JSON.parse(o.body)); return { ok: true }; });
    assert.equal(sent[0].to[0], "ram@example.com"); assert.match(sent[0].html, /DAILY REPORT CARD/); assert.deepEqual(r.sent, ["fa_ram"]);
    assert.equal((await pool.query("select data->'map'->>'fa_ram' e from aop_dashboard_docs where id='fa-mail'")).rows[0].e, "ram@example.com");
  });
  await t.test("wrong passwords lock that email only", async () => {
    const c = client(); for (let i = 0; i < 5; i++) assert.equal((await c.login("view@example.com", "bad bad bad bad")).status, 401); assert.equal((await c.login("view@example.com", "a brand new password")).status, 429); assert.equal((await c.login("tech@example.com", "a brand new password")).status, 200);
  });
  await t.test("pages use this server and no outside code", async () => {
    for (const p of ["/", "/aop-dashboard.html", "/admin.html", "/admin-calculator.html", "/data-entry.html"]) {
      const r = await fetch(base + p), h = await r.text(); assert.equal(r.status, 200); assert.ok(!/cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com/.test(h), p); assert.match(r.headers.get("content-security-policy"), /frame-ancestors 'self'/);
      for (const v of new Set(h.match(/\/vendor\/[\w./-]+/g) || [])) assert.equal((await fetch(base + v)).status, 200, v);
    }
    const h = await (await fetch(base + "/aop-dashboard.html")).text(); assert.ok(!/on your Supabase project|in Supabase first/.test(h)); assert.match(h, /CALC_URL=true\|\|/);
  });
});
