import { createServer as createHttpServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { loadConfig } from "./config.js";
import { getPool, checkDatabase, closePool } from "./db.js";
import {
  authenticate, createSession, getSession, revokeSession,
  parseCookies, sessionCookie, clearSessionCookie, csrfMatches,
  SESSION_COOKIE, hashPassword, verifyPassword, revokeOtherSessions, authorizationResult, canWriteAopDocument, canUpdatePublicGlance
} from "./auth.js";
import { handleDataRoute } from "./data-routes.js";
import { handlePage } from "./pages.js";

const MAX_BODY_BYTES = 2 * 1024 * 1024;
// EMT records carry the original workbook, so dashboard documents need more room.
const MAX_DOC_BYTES = 15 * 1024 * 1024;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_LIMIT = 5;
const loginAttempts = new Map();

function sendJson(response, status, data, extraHeaders = {}) {
  const body = JSON.stringify(data);
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
    ...extraHeaders
  });
  response.end(body);
}

async function readJson(request, maxBytes = MAX_BODY_BYTES) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of request) {
    bytes += chunk.length;
    if (bytes > maxBytes) {
      const error = new Error("Request body is too large.");
      error.statusCode = 413;
      throw error;
    }
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    const error = new Error("A valid JSON request body is required.");
    error.statusCode = 400;
    throw error;
  }
}

function requestIp(request) {
  return request.socket.remoteAddress || "unknown";
}

function allowLoginAttempt(ip, now = Date.now()) {
  const current = (loginAttempts.get(ip) || []).filter((time) => now - time < LOGIN_WINDOW_MS);
  if (current.length >= LOGIN_LIMIT) {
    loginAttempts.set(ip, current);
    return false;
  }
  current.push(now);
  loginAttempts.set(ip, current);
  if (loginAttempts.size > 5000) {
    for (const [key, times] of loginAttempts) {
      if (!times.length || now - times[times.length - 1] >= LOGIN_WINDOW_MS) loginAttempts.delete(key);
    }
  }
  return true;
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
    response.setHeader("X-Frame-Options", "DENY");
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");

    const url = new URL(request.url || "/", "http://localhost");
    try {
      if (await handlePage({ request, response, pathname: url.pathname })) return;

      if ((url.pathname === "/" || url.pathname === "/staff") && (request.method === "GET" || request.method === "HEAD")) {
        const html = await readFile(new URL("../public/index.html", import.meta.url));
        response.writeHead(200, {
          "Content-Type": "text/html; charset=utf-8",
          "Content-Length": html.length,
          "Cache-Control": "no-store",
          "Content-Security-Policy": "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'"
        });
        response.end(request.method === "HEAD" ? undefined : html);
        return;
      }

      if (url.pathname === "/assets/worldlink-logo-blue.svg" && (request.method === "GET" || request.method === "HEAD")) {
        const logo = await readFile(new URL("../../assets/worldlink-logo-blue.svg", import.meta.url));
        response.writeHead(200, {
          "Content-Type": "image/svg+xml; charset=utf-8",
          "Content-Length": logo.length,
          "Cache-Control": "public, max-age=86400",
          "X-Content-Type-Options": "nosniff"
        });
        response.end(request.method === "HEAD" ? undefined : logo);
        return;
      }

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
          const body = await readJson(request, col === "sites" ? MAX_DOC_BYTES : MAX_BODY_BYTES);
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
        if (!allowLoginAttempt(ip)) {
          sendJson(response, 429, { error: "too_many_attempts" }, { "Retry-After": "900" });
          return;
        }
        const body = await readJson(request);
        if (!body || typeof body !== "object" || Array.isArray(body)) {
          sendJson(response, 400, { error: "invalid_request" });
          return;
        }
        const user = await authenticate(getDatabase(), body.email, body.password);
        if (!user) {
          await audit(getDatabase(), null, "auth.login_failed", request, {
            email: typeof body.email === "string" ? body.email.slice(0, 254).toLowerCase() : ""
          });
          sendJson(response, 401, { error: "invalid_credentials" });
          return;
        }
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

      if (url.pathname.startsWith("/api/") && await handleDataRoute({ request, response, url, pool: getDatabase(), readJson, sendJson, originAllowed })) return;

      sendJson(response, 404, { error: "not_found" });
    } catch (error) {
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
  server.listen(config.port, config.host, () => {
    process.stdout.write(`WorldLink office server listening on http://${config.host}:${config.port}\n`);
  });

  const shutdown = (signal) => {
    process.stdout.write(`Received ${signal}; shutting down.\n`);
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
