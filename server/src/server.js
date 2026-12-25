import { createServer as createHttpServer } from "node:http";
import { createServer as createHttpsServer } from "node:https";
import { readFileSync } from "node:fs";
import { isIP } from "node:net";
import { gzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { loadConfig } from "./config.js";
import { getPool, checkDatabase, closePool } from "./db.js";
import {
  authenticate, createSession, getSession, revokeSession,
  parseCookies, sessionCookie, clearSessionCookie, csrfMatches,
  SESSION_COOKIE, hashPassword, verifyPassword, revokeOtherSessions, authorizationResult, canWriteAopDocument, canUpdatePublicGlance
} from "./auth.js";
import { runDbRequest, TABLES } from "./db-api.js";
import { findPage } from "./app-pages.js";
import { ACTIONS, backupFile } from "./manage.js";
import { startJobs } from "./jobs.js";

const MAX_BODY_BYTES = 32 * 1024 * 1024; // one month of invoices or a stored file part
const MAX_LOGIN_BYTES = 16 * 1024;
const MAX_RESTORE_BYTES = 512 * 1024 * 1024;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_LIMIT = 5; // wrong attempts for one email from one address
const LOGIN_IP_LIMIT = 40; // wrong attempts from one address, any email
const loginAttempts = new Map();

function sendJson(response, status, data, extraHeaders = {}) {
  let body = Buffer.from(JSON.stringify(data));
  if (body.length > 1400 && response.wantsGzip) { body = gzipSync(body, { level: 5 }); extraHeaders = { ...extraHeaders, "Content-Encoding": "gzip", Vary: "Accept-Encoding" }; }
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": body.length,
    "Cache-Control": "no-store",
    ...extraHeaders
  });
  response.end(body);
}

async function readBody(request, max) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of request) {
    bytes += chunk.length;
    if (bytes > max) {
      const error = new Error("Request body is too large.");
      error.statusCode = 413;
      throw error;
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function readJson(request, max = MAX_BODY_BYTES) {
  const raw = await readBody(request, max);
  try {
    return JSON.parse(raw.toString("utf8"));
  } catch {
    const error = new Error("A valid JSON request body is required.");
    error.statusCode = 400;
    throw error;
  }
}

// Behind Tailscale or another proxy on this machine, the visitor's address is in X-Forwarded-For.
// The header is believed only when the connection itself comes from this machine.
export function requestIp(request) {
  const direct = String(request.socket.remoteAddress || "").replace(/^::ffff:/, "");
  if (direct === "127.0.0.1" || direct === "::1") {
    const last = String(request.headers["x-forwarded-for"] || "").split(",").pop().trim();
    if (isIP(last)) return last;
  }
  return isIP(direct) ? direct : "0.0.0.0";
}

const recent = (key, now) => (loginAttempts.get(key) || []).filter((time) => now - time < LOGIN_WINDOW_MS);
const loginKeys = (ip, email) => [`${ip}|${String(email || "").trim().toLowerCase().slice(0, 254)}`, ip];
function loginBlocked(ip, email, now = Date.now()) {
  const [one, all] = loginKeys(ip, email);
  return recent(one, now).length >= LOGIN_LIMIT || recent(all, now).length >= LOGIN_IP_LIMIT;
}
function loginFailed(ip, email, now = Date.now()) {
  for (const key of loginKeys(ip, email)) loginAttempts.set(key, [...recent(key, now), now]);
  if (loginAttempts.size > 5000) for (const key of loginAttempts.keys()) if (!recent(key, now).length) loginAttempts.delete(key);
}

function originAllowed(request) {
  const origin = request.headers.origin;
  if (!origin) return false;
  try {
    const parsed = new URL(origin);
    return parsed.host === request.headers.host &&
      (parsed.protocol === "https:" || parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1");
  } catch {
    return false;
  }
}

function audit(pool, actorId, action, request, details = {}) {
  return pool.query(
    "INSERT INTO app_audit_log(actor_user_id, action, details, ip_address) VALUES ($1, $2, $3::jsonb, $4)",
    [actorId || null, action, JSON.stringify(details), requestIp(request)]
  );
}

export function createAppServer({ pool: suppliedPool, config = loadConfig() } = {}) {
  const getDatabase = () => suppliedPool || getPool();
  return createHttpServer(async (request, response) => {
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Referrer-Policy", "no-referrer");
    response.setHeader("X-Frame-Options", "SAMEORIGIN");
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");

    response.wantsGzip = /\bgzip\b/.test(request.headers["accept-encoding"] || "");
    try {
      const url = new URL(request.url || "/", "http://localhost");
      if (url.pathname === "/healthz") {
        if (request.method !== "GET" && request.method !== "HEAD") {
          sendJson(response, 405, { error: "method_not_allowed" }, { Allow: "GET, HEAD" });
          return;
        }
        sendJson(response, 200, {
          status: "ok",
          service: "worldlink-office-server",
          scope: "process-liveness"
        });
        return;
      }

      if (url.pathname === "/api/health/ready") {
        if (request.method !== "GET") {
          sendJson(response, 405, { error: "method_not_allowed" }, { Allow: "GET" });
          return;
        }
        try {
          await checkDatabase(getDatabase());
          sendJson(response, 200, { status: "ready" });
        } catch {
          sendJson(response, 503, { status: "not_ready" });
        }
        return;
      }

      if (url.pathname === "/api/aop/public-glance" && request.method === "GET") {
        if (!await getSession(getDatabase(), parseCookies(request.headers.cookie)[SESSION_COOKIE])) { sendJson(response, 401, { error: "unauthenticated" }); return; }
        const result = await getDatabase().query(
          "SELECT id, data, updated_at FROM aop_public_glance WHERE id = 'nbu6' LIMIT 1"
        );
        sendJson(response, 200, { glance: result.rows[0] || null });
        return;
      }

      if (url.pathname === "/api/aop/docs" && request.method === "GET") {
        const token = parseCookies(request.headers.cookie)[SESSION_COOKIE];
        const session = await getSession(getDatabase(), token);
        const authorization = authorizationResult(session?.user, ["admin", "super_admin", "editor", "technical", "viewer"]);
        if (!authorization.allowed) {
          sendJson(response, authorization.status, {
            error: authorization.status === 401 ? "unauthenticated" : "forbidden"
          });
          return;
        }
        const col = url.searchParams.get("col");
        const allowedCollections = ["days", "months", "kpis", "logs", "sites"];
        if (col && !allowedCollections.includes(col)) {
          sendJson(response, 400, { error: "invalid_collection" });
          return;
        }
        const limitValue = url.searchParams.get("limit");
        const offsetValue = url.searchParams.get("offset");
        const limit = limitValue === null ? 500 : Number(limitValue);
        const offset = offsetValue === null ? 0 : Number(offsetValue);
        if (!Number.isInteger(limit) || limit < 1 || limit > 1000 ||
            !Number.isInteger(offset) || offset < 0) {
          sendJson(response, 400, { error: "invalid_pagination" });
          return;
        }
        const result = col
          ? await getDatabase().query(
              "SELECT col, id, data, updated_by, updated_at FROM aop_dashboard_docs WHERE col = $1 ORDER BY id LIMIT $2 OFFSET $3",
              [col, limit, offset]
            )
          : await getDatabase().query(
              "SELECT col, id, data, updated_by, updated_at FROM aop_dashboard_docs ORDER BY col, id LIMIT $1 OFFSET $2",
              [limit, offset]
            );
        sendJson(response, 200, {
          docs: result.rows,
          limit,
          offset,
          hasMore: result.rows.length === limit
        });
        return;
      }

      const aopDocMatch = /^\/api\/aop\/docs\/([^/]+)\/([^/]+)$/.exec(url.pathname);
      if (aopDocMatch && (request.method === "PUT" || request.method === "DELETE")) {
        if (!originAllowed(request)) {
          sendJson(response, 403, { error: "origin_not_allowed" });
          return;
        }
        const token = parseCookies(request.headers.cookie)[SESSION_COOKIE];
        const session = await getSession(getDatabase(), token);
        if (!session) {
          sendJson(response, 401, { error: "unauthenticated" });
          return;
        }
        const csrfToken = request.headers["x-csrf-token"];
        if (!csrfMatches(session.csrfToken, csrfToken)) {
          sendJson(response, 403, { error: "invalid_csrf" });
          return;
        }
        let col, id;
        try {
          col = decodeURIComponent(aopDocMatch[1]);
          id = decodeURIComponent(aopDocMatch[2]);
        } catch {
          sendJson(response, 400, { error: "invalid_document_key" });
          return;
        }
        const allowedCollections = ["days", "months", "kpis", "logs", "sites"];
        if (!allowedCollections.includes(col) || !id || id.length > 60) {
          sendJson(response, 400, { error: "invalid_document_key" });
          return;
        }
        if (!canWriteAopDocument(session.user, col, id)) {
          sendJson(response, 403, { error: "forbidden" });
          return;
        }

        if (request.method === "PUT") {
          const body = await readJson(request);
          if (!body || typeof body !== "object" || Array.isArray(body) ||
              !body.data || typeof body.data !== "object" || Array.isArray(body.data)) {
            sendJson(response, 400, { error: "invalid_document_data" });
            return;
          }
          const result = await getDatabase().query(
            `INSERT INTO aop_dashboard_docs(col, id, data, updated_by, updated_at)
             VALUES ($1, $2, $3::jsonb, $4, now())
             ON CONFLICT (col, id) DO UPDATE
               SET data = EXCLUDED.data, updated_by = EXCLUDED.updated_by, updated_at = now()
             RETURNING col, id, data, updated_by, updated_at`,
            [col, id, JSON.stringify(body.data), session.user.id]
          );
          await audit(getDatabase(), session.user.id, "aop.document_upsert", request, { col, id });
          sendJson(response, 200, { doc: result.rows[0] });
          return;
        }

        const result = await getDatabase().query(
          "DELETE FROM aop_dashboard_docs WHERE col = $1 AND id = $2 RETURNING col, id",
          [col, id]
        );
        await audit(getDatabase(), session.user.id, "aop.document_delete", request, { col, id });
        sendJson(response, 200, { deleted: result.rowCount > 0 });
        return;
      }

      if (url.pathname === "/api/aop/public-glance" && request.method === "PUT") {
        if (!originAllowed(request)) {
          sendJson(response, 403, { error: "origin_not_allowed" });
          return;
        }
        const token = parseCookies(request.headers.cookie)[SESSION_COOKIE];
        const session = await getSession(getDatabase(), token);
        if (!session) {
          sendJson(response, 401, { error: "unauthenticated" });
          return;
        }
        if (!csrfMatches(session.csrfToken, request.headers["x-csrf-token"])) {
          sendJson(response, 403, { error: "invalid_csrf" });
          return;
        }
        if (!canUpdatePublicGlance(session.user, "nbu6")) {
          sendJson(response, 403, { error: "forbidden" });
          return;
        }
        const body = await readJson(request);
        if (!body || typeof body !== "object" || Array.isArray(body) ||
            !body.data || typeof body.data !== "object" || Array.isArray(body.data)) {
          sendJson(response, 400, { error: "invalid_glance_data" });
          return;
        }
        const result = await getDatabase().query(
          `INSERT INTO aop_public_glance(id, data, updated_at)
           VALUES ('nbu6', $1::jsonb, now())
           ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()
           RETURNING id, data, updated_at`,
          [JSON.stringify(body.data)]
        );
        await audit(getDatabase(), session.user.id, "aop.public_glance_upsert", request, { id: "nbu6" });
        sendJson(response, 200, { glance: result.rows[0] });
        return;
      }

      if (url.pathname === "/api/admin/users" && request.method === "GET") {
        const token = parseCookies(request.headers.cookie)[SESSION_COOKIE];
        const session = await getSession(getDatabase(), token);
        const authorization = authorizationResult(session?.user, ["admin", "super_admin"]);
        if (!authorization.allowed) {
          sendJson(response, authorization.status, {
            error: authorization.status === 401 ? "unauthenticated" : "forbidden"
          });
          return;
        }
        const result = await getDatabase().query(
          `SELECT u.id, u.email, u.display_name, u.is_active, u.must_reset_password, u.created_at,
                  CASE
                    WHEN EXISTS (SELECT 1 FROM worldlink_admins a WHERE a.user_id = u.id AND a.is_active)
                      THEN COALESCE((SELECT a.role FROM worldlink_admins a WHERE a.user_id = u.id AND a.is_active LIMIT 1), 'admin')
                    ELSE COALESCE((
                      SELECT m.role FROM aop_dashboard_members m
                      WHERE lower(m.email) = lower(u.email)
                    ), NULL)
                  END AS role
             FROM app_users u
            ORDER BY lower(u.email)`
        );
        sendJson(response, 200, { users: result.rows });
        return;
      }

      if (url.pathname === "/api/auth/login" && request.method === "POST") {
        if (!originAllowed(request)) {
          sendJson(response, 403, { error: "origin_not_allowed" });
          return;
        }
        const ip = requestIp(request);
        const body = await readJson(request, MAX_LOGIN_BYTES);
        if (!body || typeof body !== "object" || Array.isArray(body)) {
          sendJson(response, 400, { error: "invalid_request" });
          return;
        }
        if (loginBlocked(ip, body.email)) {
          sendJson(response, 429, { error: "too_many_attempts" }, { "Retry-After": "900" });
          return;
        }
        const user = await authenticate(getDatabase(), body.email, body.password);
        if (!user) {
          loginFailed(ip, body.email);
          await audit(getDatabase(), null, "auth.login_failed", request, {
            email: typeof body.email === "string" ? body.email.slice(0, 254).toLowerCase() : ""
          });
          sendJson(response, 401, { error: "invalid_credentials" });
          return;
        }
        loginAttempts.delete(loginKeys(ip, body.email)[0]);
        const session = await createSession(getDatabase(), user.id);
        await audit(getDatabase(), user.id, "auth.login", request);
        sendJson(response, 200, { user, csrfToken: session.csrfToken }, {
          "Set-Cookie": sessionCookie(session.token, { secure: config.cookieSecure })
        });
        return;
      }

      if (url.pathname === "/api/auth/me" && request.method === "GET") {
        const token = parseCookies(request.headers.cookie)[SESSION_COOKIE];
        const session = await getSession(getDatabase(), token);
        if (!session) {
          sendJson(response, 401, { error: "unauthenticated" });
          return;
        }
        sendJson(response, 200, { user: session.user, csrfToken: session.csrfToken });
        return;
      }

      if (url.pathname === "/api/auth/logout" && request.method === "POST") {
        if (!originAllowed(request)) {
          sendJson(response, 403, { error: "origin_not_allowed" });
          return;
        }
        const token = parseCookies(request.headers.cookie)[SESSION_COOKIE];
        const session = await getSession(getDatabase(), token);
        if (!session || !csrfMatches(session.csrfToken, request.headers["x-csrf-token"])) {
          sendJson(response, 403, { error: "invalid_session_or_csrf" });
          return;
        }
        await revokeSession(getDatabase(), token);
        await audit(getDatabase(), session.user.id, "auth.logout", request);
        sendJson(response, 200, { ok: true }, {
          "Set-Cookie": clearSessionCookie({ secure: config.cookieSecure })
        });
        return;
      }

      if (url.pathname === "/api/auth/password" && request.method === "POST") {
        if (!originAllowed(request)) {
          sendJson(response, 403, { error: "origin_not_allowed" });
          return;
        }
        const token = parseCookies(request.headers.cookie)[SESSION_COOKIE];
        const session = await getSession(getDatabase(), token);
        if (!session || !csrfMatches(session.csrfToken, request.headers["x-csrf-token"])) {
          sendJson(response, 403, { error: "invalid_session_or_csrf" });
          return;
        }
        const body = await readJson(request);
        if (!body || typeof body !== "object" || Array.isArray(body)) {
          sendJson(response, 400, { error: "invalid_request" });
          return;
        }
        if (typeof body.newPassword !== "string" || body.newPassword.length < 12 || body.newPassword.length > 256) {
          sendJson(response, 400, { error: "password_policy" });
          return;
        }
        const current = await getDatabase().query(
          "SELECT password_hash FROM app_users WHERE id = $1 AND is_active = true",
          [session.user.id]
        );
        if (!current.rows[0] || !await verifyPassword(body.currentPassword, current.rows[0].password_hash)) {
          sendJson(response, 401, { error: "invalid_credentials" });
          return;
        }
        const passwordHash = await hashPassword(body.newPassword);
        await getDatabase().query(
          "UPDATE app_users SET password_hash = $1, must_reset_password = false, updated_at = now() WHERE id = $2",
          [passwordHash, session.user.id]
        );
        await revokeOtherSessions(getDatabase(), session.user.id, token);
        await audit(getDatabase(), session.user.id, "auth.password_changed", request);
        sendJson(response, 200, { ok: true, message: "Password updated. Sign in again on other devices." });
        return;
      }

      if (url.pathname === "/api/db" && request.method === "POST") {
        const session = await getSession(getDatabase(), parseCookies(request.headers.cookie)[SESSION_COOKIE]);
        const body = await readJson(request, session ? MAX_BODY_BYTES : MAX_LOGIN_BYTES);
        const write = body?.op !== "select" && body?.op !== "rpc";
        if (session?.user.mustResetPassword) { sendJson(response, 403, { error: "password_change_required" }); return; }
        if (!session) { sendJson(response, 401, { error: "unauthenticated" }); return; }
        if (write && !originAllowed(request)) { sendJson(response, 403, { error: "origin_not_allowed" }); return; }
        if (write && !csrfMatches(session.csrfToken, request.headers["x-csrf-token"])) { sendJson(response, 403, { error: "invalid_csrf" }); return; }
        const result = await runDbRequest(getDatabase(), session?.user || null, body);
        if (write && body.table !== "aop_public_glance") {
          const first = Array.isArray(body.values) ? body.values[0] : body.values;
          const keys = Object.fromEntries((TABLES[body.table]?.key || []).map((k) => [k, String(first?.[k] ?? (body.filters || []).find((f) => f.column === k)?.value ?? "").slice(0, 254)]));
          await audit(getDatabase(), session.user.id, `db.${body.op}`, request, { table: body.table, ...keys });
        }
        sendJson(response, 200, result);
        return;
      }

      const manage = /^\/api\/manage\/([a-z_]{1,20})$/.exec(url.pathname);
      if (manage) {
        const session = await getSession(getDatabase(), parseCookies(request.headers.cookie)[SESSION_COOKIE]);
        const authorization = authorizationResult(session?.user, ["admin", "super_admin"]);
        if (!authorization.allowed) { sendJson(response, authorization.status, { error: authorization.status === 401 ? "unauthenticated" : "forbidden" }); return; }
        if (session.user.mustResetPassword) { sendJson(response, 403, { error: "password_change_required" }); return; }
        if (manage[1] === "file" && request.method === "GET") {
          const name = url.searchParams.get("name"), file = await backupFile(process.env, name);
          if (!file) { sendJson(response, 404, { error: "not_found" }); return; }
          await audit(getDatabase(), session.user.id, "manage.backup_download", request, { name });
          response.writeHead(200, { "Content-Type": "application/octet-stream", "Content-Disposition": `attachment; filename="${name}"`, "Content-Length": file.length });
          response.end(file); return;
        }
        const action = Object.hasOwn(ACTIONS, manage[1]) ? ACTIONS[manage[1]] : null;
        if (!action || request.method !== "POST") { sendJson(response, 404, { error: "not_found" }); return; }
        if (!originAllowed(request)) { sendJson(response, 403, { error: "origin_not_allowed" }); return; }
        if (!csrfMatches(session.csrfToken, request.headers["x-csrf-token"])) { sendJson(response, 403, { error: "invalid_csrf" }); return; }
        let body = {}, raw = null;
        if (manage[1] === "restore" && request.headers["content-type"] === "application/octet-stream") { raw = await readBody(request, MAX_RESTORE_BYTES); body.passphrase = decodeURIComponent(String(request.headers["x-backup-passphrase"] || "")); }
        else body = (await readJson(request, MAX_LOGIN_BYTES)) || {};
        const result = await action({ pool: getDatabase(), env: process.env, user: session.user, body, raw });
        if (manage[1] !== "status") await audit(getDatabase(), null, `manage.${manage[1]}`, request, { by: session.user.email, ...(typeof body.email === "string" ? { email: body.email.slice(0, 254) } : {}) });
        sendJson(response, 200, result);
        return;
      }

      if (!url.pathname.startsWith("/api/") && (request.method === "GET" || request.method === "HEAD")) {
        const page = await findPage(url.pathname);
        if (page) {
          const zip = response.wantsGzip && /text|svg/.test(page.type), body = zip ? gzipSync(page.body, { level: 6 }) : page.body;
          response.writeHead(200, { "Content-Type": page.type, "Content-Length": body.length, "Cache-Control": page.cache, Vary: "Accept-Encoding", ...(zip ? { "Content-Encoding": "gzip" } : {}), ...(page.csp ? { "Content-Security-Policy": page.csp } : {}) });
          response.end(request.method === "HEAD" ? undefined : body);
          return;
        }
      }

      sendJson(response, 404, { error: "not_found" });
    } catch (error) {
      if (response.headersSent) { response.destroy(); return; }
      if (/^(22|23)\d{3}$/.test(error.code || "")) error = Object.assign(new Error("The value was not accepted by the database."), { statusCode: 400, cause: error });
      const status = Number.isInteger(error.statusCode) ? error.statusCode : 500;
      if (status === 500) process.stderr.write(`Request failed: ${error.message}\n`);
      sendJson(response, status, {
        error: status === 500 ? "internal_error" : "bad_request",
        ...(status !== 500 ? { message: error.message } : {})
      });
    }
  });
}

const isMain = process.argv[1] &&
  fileURLToPath(import.meta.url) === new URL(`file://${process.argv[1]}`).pathname;

if (isMain) {
  const config = loadConfig();
  const server = createAppServer({ config });
  const stopJobs = startJobs(getPool());
  let lan = null;
  if (config.tlsCert && config.tlsKey) {
    lan = createHttpsServer({ cert: readFileSync(config.tlsCert), key: readFileSync(config.tlsKey) }, server.listeners("request")[0]);
    lan.listen(config.lanPort, config.lanHost, () => process.stdout.write(`Office network: https://${config.lanHost}:${config.lanPort}\n`));
  }
  server.listen(config.port, config.host, () => {
    process.stdout.write(`WorldLink office server listening on http://${config.host}:${config.port}\n`);
  });

  const shutdown = (signal) => {
    process.stdout.write(`Received ${signal}; shutting down.\n`);
    stopJobs();
    lan?.close(); lan?.closeIdleConnections();
    server.closeIdleConnections();
    server.close(async (error) => {
      if (error) {
        process.stderr.write(`${error.message}\n`);
        process.exitCode = 1;
      }
      await closePool();
    });
  };
  process.once("SIGINT", () => shutdown("SIGINT"));
  process.once("SIGTERM", () => shutdown("SIGTERM"));
}
