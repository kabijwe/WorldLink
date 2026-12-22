// Daily/monthly report and dashboard member routes. Sign-in is required; admins only.
import { getSession, parseCookies, csrfMatches, authorizationResult, SESSION_COOKIE } from "./auth.js";

const REPORTS = {
  daily: { table: "daily_branch_reports", date: "report_date" },
  monthly: { table: "monthly_performance", date: "month_start" }
};
const isObject = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);

export async function handleDataRoute({ request, response, url, pool, readJson, sendJson, originAllowed }) {
  const report = /^\/api\/reports\/(daily|monthly)(?:\/([0-9a-f-]{36}))?$/.exec(url.pathname);
  const member = url.pathname === "/api/aop/members";
  if (!report && !member) return false;

  const session = await getSession(pool, parseCookies(request.headers.cookie)[SESSION_COOKIE]);
  const access = authorizationResult(session?.user, ["admin", "super_admin"]);
  const reply = (status, data) => { sendJson(response, status, data); return true; };
  if (!access.allowed) return reply(access.status, { error: access.status === 401 ? "unauthenticated" : "forbidden" });
  if (request.method !== "GET" && (!originAllowed(request) || !csrfMatches(session.csrfToken, request.headers["x-csrf-token"]))) {
    return reply(403, { error: "invalid_origin_or_csrf" });
  }

  if (member) {
    if (request.method === "GET") {
      const result = await pool.query("SELECT email, name, role, added_at FROM aop_dashboard_members ORDER BY email");
      return reply(200, { members: result.rows });
    }
    if (request.method === "DELETE") {
      const email = String(url.searchParams.get("email") || "").toLowerCase();
      const result = await pool.query("DELETE FROM aop_dashboard_members WHERE email = $1", [email]);
      return reply(200, { deleted: result.rowCount > 0 });
    }
    if (request.method === "PUT") {
      const body = await readJson(request);
      const email = String(body?.email || "").trim().toLowerCase();
      if (!email.includes("@") || !["editor", "technical", "viewer"].includes(body.role)) return reply(400, { error: "invalid_member" });
      await pool.query(
        `INSERT INTO aop_dashboard_members(email, name, role, added_by) VALUES ($1, $2, $3, $4)
         ON CONFLICT (email) DO UPDATE SET role = EXCLUDED.role, name = COALESCE(EXCLUDED.name, aop_dashboard_members.name)`,
        [email, body.name || null, body.role, session.user.id]
      );
      return reply(200, { ok: true });
    }
    return reply(405, { error: "method_not_allowed" });
  }

  const [, kind, id] = report;
  const { table, date } = REPORTS[kind];
  if (request.method === "GET" && !id) {
    const day = url.searchParams.get("date");
    if (day && !/^\d{4}-\d{2}-\d{2}$/.test(day)) return reply(400, { error: "invalid_date" });
    const result = await pool.query(
      `SELECT id, to_char(${date}, 'YYYY-MM-DD') AS ${date}, region, unit_code, branch_name, metrics, notes, created_at
         FROM ${table} WHERE ($1::date IS NULL OR ${date} = $1::date)
        ORDER BY ${table}.${date} DESC, created_at DESC LIMIT 1000`,
      [day || null]
    );
    return reply(200, { reports: result.rows });
  }
  if ((request.method === "POST" && !id) || (request.method === "PUT" && id)) {
    const body = await readJson(request);
    if (!isObject(body) || !isObject(body.metrics) || !/^\d{4}-\d{2}-\d{2}$/.test(body[date] || "")) {
      return reply(400, { error: "invalid_report" });
    }
    const values = [body[date], body.branch_name || null, JSON.stringify(body.metrics), body.notes || null];
    const result = id
      ? await pool.query(
          `UPDATE ${table} SET ${date} = $1, branch_name = $2, metrics = $3::jsonb, notes = $4, updated_at = now() WHERE id = $5 RETURNING id`,
          [...values, id])
      : await pool.query(
          `INSERT INTO ${table}(${date}, branch_name, metrics, notes, created_by) VALUES ($1, $2, $3::jsonb, $4, $5) RETURNING id`,
          [...values, session.user.id]);
    if (!result.rowCount) return reply(404, { error: "not_found" });
    return reply(id ? 200 : 201, { id: result.rows[0].id });
  }
  return reply(405, { error: "method_not_allowed" });
}
