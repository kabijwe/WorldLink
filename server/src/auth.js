import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import argon2 from "argon2";

const SESSION_COOKIE = "wl_session";
const SESSION_TTL_SECONDS = 8 * 60 * 60;
const TOKEN_PATTERN = /^[a-f0-9]{64}$/;

function hashToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

function safeEqualText(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const aa = Buffer.from(a);
  const bb = Buffer.from(b);
  return aa.length === bb.length && timingSafeEqual(aa, bb);
}

export function parseCookies(header = "") {
  const result = Object.create(null);
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index < 1) continue;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (key && !Object.hasOwn(result, key)) {
      try { result[key] = decodeURIComponent(value); } catch { result[key] = ""; }
    }
  }
  return result;
}

export function sessionCookie(token, { secure = true, maxAge = SESSION_TTL_SECONDS } = {}) {
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;
}

export function clearSessionCookie({ secure = true } = {}) {
  return sessionCookie("", { secure, maxAge: 0 });
}

export async function verifyPassword(password, passwordHash) {
  if (typeof password !== "string" || typeof passwordHash !== "string" || !passwordHash) return false;
  try {
    return await argon2.verify(passwordHash, password);
  } catch {
    return false;
  }
}

export async function hashPassword(password) {
  if (typeof password !== "string" || password.length < 12 || password.length > 256) {
    throw new Error("Password must be between 12 and 256 characters.");
  }
  return argon2.hash(password, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
}

export async function authenticate(pool, email, password) {
  if (typeof email !== "string" || typeof password !== "string" ||
      email.length > 254 || password.length > 256) return null;
  const normalizedEmail = email.trim().toLowerCase();
  const result = await pool.query(
    `SELECT u.id, u.email, u.display_name, u.password_hash, u.is_active,
            u.must_reset_password,
            CASE
              WHEN EXISTS (SELECT 1 FROM worldlink_admins a WHERE a.user_id = u.id AND a.is_active)
                THEN COALESCE((SELECT a.role FROM worldlink_admins a WHERE a.user_id = u.id AND a.is_active LIMIT 1), 'admin')
              ELSE COALESCE((
                SELECT m.role FROM aop_dashboard_members m
                WHERE lower(m.email) = lower(u.email)
              ), NULL)
            END AS role
       FROM app_users u
      WHERE lower(u.email) = $1
      LIMIT 1`,
    [normalizedEmail]
  );
  const user = result.rows[0];
  if (!user || !user.is_active || !await verifyPassword(password, user.password_hash)) return null;
  return {
    id: user.id,
    email: user.email,
    name: user.display_name || user.email,
    role: user.role,
    mustResetPassword: user.must_reset_password
  };
}

export async function createSession(pool, userId) {
  const token = randomBytes(32).toString("hex");
  const csrfToken = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000);
  await pool.query(
    "INSERT INTO app_sessions(token_hash, user_id, csrf_token, expires_at) VALUES ($1, $2, $3, $4)",
    [hashToken(token), userId, csrfToken, expiresAt]
  );
  return { token, csrfToken, expiresAt };
}

export async function getSession(pool, token) {
  if (typeof token !== "string" || !TOKEN_PATTERN.test(token)) return null;
  const result = await pool.query(
    `SELECT s.user_id, s.csrf_token, s.expires_at,
            u.email, u.display_name, u.is_active, u.must_reset_password,
            CASE
              WHEN EXISTS (SELECT 1 FROM worldlink_admins a WHERE a.user_id = u.id AND a.is_active)
                THEN COALESCE((SELECT a.role FROM worldlink_admins a WHERE a.user_id = u.id AND a.is_active LIMIT 1), 'admin')
              ELSE COALESCE((
                SELECT m.role FROM aop_dashboard_members m
                WHERE lower(m.email) = lower(u.email)
              ), NULL)
            END AS role
       FROM app_sessions s
       JOIN app_users u ON u.id = s.user_id
      WHERE s.token_hash = $1 AND s.expires_at > now() AND u.is_active = true
      LIMIT 1`,
    [hashToken(token)]
  );
  const row = result.rows[0];
  if (!row) return null;
  await pool.query("UPDATE app_sessions SET last_seen_at = now() WHERE token_hash = $1", [hashToken(token)]);
  return {
    user: {
      id: row.user_id,
      email: row.email,
      name: row.display_name || row.email,
      role: row.role,
      mustResetPassword: row.must_reset_password
    },
    csrfToken: row.csrf_token
  };
}

export async function revokeOtherSessions(pool, userId, currentToken) {
  if (typeof currentToken !== "string" || !TOKEN_PATTERN.test(currentToken)) return;
  await pool.query("DELETE FROM app_sessions WHERE user_id = $1 AND token_hash <> $2", [userId, hashToken(currentToken)]);
}

export async function revokeSession(pool, token) {
  if (typeof token !== "string" || !TOKEN_PATTERN.test(token)) return;
  await pool.query("DELETE FROM app_sessions WHERE token_hash = $1", [hashToken(token)]);
}

export function hasRole(user, allowedRoles) {
  return Boolean(user && Array.isArray(allowedRoles) && allowedRoles.includes(user.role));
}

export function canWriteAopDocument(user, col, id) {
  if (!user) return false;
  if (user.role === "admin" || user.role === "super_admin" || user.role === "editor") return true;
  if (user.role !== "technical") return false;
  return (col === "kpis" && id.startsWith("tech-")) ||
    col === "logs" ||
    (col === "sites" && (id.startsWith("tk-") || id.startsWith("achf-")));
}

export function canUpdatePublicGlance(user, id = "nbu6") {
  return id === "nbu6" && Boolean(user) && ["admin", "super_admin", "editor", "technical"].includes(user.role);
}

export function authorizationResult(user, allowedRoles) {
  if (!user) return { allowed: false, status: 401 };
  if (!hasRole(user, allowedRoles)) return { allowed: false, status: 403 };
  return { allowed: true, status: 200 };
}

export function csrfMatches(expected, supplied) {
  return safeEqualText(expected, supplied);
}

export function newUserId() {
  return randomUUID();
}

export { SESSION_COOKIE, SESSION_TTL_SECONDS };
