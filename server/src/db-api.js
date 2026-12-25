// The database calls the pages make, checked here on the server. Mirrors the access rules that
// Supabase enforced: nothing outside this list of tables, columns and roles can be read or changed.
import { canWriteAopDocument, canUpdatePublicGlance } from "./auth.js";

const isAdmin = (u) => u?.role === "admin" || u?.role === "super_admin";
const hasLevel = (u) => ["admin", "super_admin", "editor", "technical", "viewer"].includes(u?.role);
const report = (dateColumn) => ({
  columns: ["id", dateColumn, "region", "unit_code", "branch_name", "metrics", "notes", "created_by", "created_at", "updated_at"],
  writable: [dateColumn, "region", "unit_code", "branch_name", "metrics", "notes"],
  json: ["metrics"], key: ["id"], order: "created_at DESC, id", owner: "created_by", touch: "updated_at",
  read: isAdmin, write: isAdmin
});
export const TABLES = {
  worldlink_admins: { columns: ["user_id", "email", "role", "is_active"], writable: [], key: ["user_id"], order: "email", read: (u) => !!u, own: "user_id", write: () => false },
  daily_branch_reports: report("report_date"),
  monthly_performance: report("month_start"),
  aop_dashboard_docs: { columns: ["col", "id", "data", "updated_at"], writable: ["col", "id", "data"], json: ["data"], key: ["col", "id"], order: "col, id", owner: "updated_by", touch: "updated_at", read: hasLevel, write: (u, row) => !!row && typeof row.col === "string" && typeof row.id === "string" && canWriteAopDocument(u, row.col, row.id) },
  aop_dashboard_members: { columns: ["email", "name", "role", "added_at"], writable: ["email", "name", "role"], key: ["email"], order: "email", owner: "added_by", read: isAdmin, write: isAdmin },
  aop_public_glance: { columns: ["id", "data", "updated_at"], writable: ["id", "data"], json: ["data"], key: ["id"], order: "id", touch: "updated_at", read: () => true, write: (u, row) => canUpdatePublicGlance(u, row?.id) }
};
class DbError extends Error { constructor(message, status = 400) { super(message); this.statusCode = status; this.publicMessage = message; } }
const deny = () => new DbError("Your access level can't do this.", 403);

export async function runDbRequest(pool, user, q) {
  if (!q || typeof q !== "object") throw new DbError("Invalid request.");
  if (q.op === "rpc") {
    if (q.name !== "aop_dashboard_role") throw new DbError("Unknown function.", 404);
    return { data: user ? (user.role === "super_admin" ? "admin" : user.role ?? null) : null };
  }
  const T = Object.hasOwn(TABLES, q.table) ? TABLES[q.table] : null;
  if (!T) throw new DbError("Unknown table.", 404);
  const col = (c) => { if (!T.columns.includes(c)) throw new DbError(`Unknown column ${String(c).slice(0, 40)}.`); return `"${c}"`; };
  const args = [], arg = (v) => `$${args.push(v)}`;
  const filters = Array.isArray(q.filters) ? q.filters : [];
  const where = () => {
    const parts = filters.map((f) => {
      if (f.op === "eq") return `${col(f.column)} = ${arg(f.value)}`;
      if (f.op === "in" && Array.isArray(f.value) && f.value.length <= 500) return f.value.length ? `${col(f.column)} IN (${f.value.map(arg).join(",")})` : "false";
      throw new DbError("Unsupported filter.");
    });
    if (T.own) parts.push(`${col(T.own)} = ${arg(user?.id ?? null)}`);
    return parts.length ? ` WHERE ${parts.join(" AND ")}` : "";
  };
  const values = (row) => {
    if (!row || typeof row !== "object" || Array.isArray(row)) throw new DbError("Invalid values.");
    const keys = Object.keys(row).filter((k) => !(k === T.touch));
    for (const k of keys) if (!T.writable.includes(k)) throw new DbError(`Column ${String(k).slice(0, 40)} can't be changed.`);
    return keys.map((k) => {
      const j = T.json?.includes(k);
      if (j && (row[k] === null || typeof row[k] !== "object" || Array.isArray(row[k]))) throw new DbError(`${k} must be an object.`);
      return { k, v: j ? JSON.stringify(row[k]) : k === "email" ? String(row[k]).trim().toLowerCase() : row[k], cast: j ? "::jsonb" : "" };
    });
  };

  if (q.op === "select") {
    if (!T.read(user)) throw deny();
    const cols = String(q.columns || "*").trim() === "*" ? T.columns.map(col) : String(q.columns).split(",").map((c) => col(c.trim()));
    let version = null;
    if (q.table === "aop_dashboard_docs") {
      const v = (await pool.query("SELECT count(*) AS n, coalesce(max(updated_at)::text,'') AS t FROM aop_dashboard_docs")).rows[0];
      version = `${v.n}|${v.t}`;
      if (q.known && q.known === version) return { same: true, version };
    }
    const w = where();
    const order = Array.isArray(q.order) && q.order.length
      ? q.order.map((o) => `${col(o.column)} ${o.ascending === false ? "DESC" : "ASC"}`).join(", ") + `, ${T.key.map((k) => `"${k}"`).join(", ")}` : T.order;
    const int = (v, d, max) => Number.isInteger(v) && v >= 0 ? Math.min(v, max) : d;
    const limit = int(q.limit, 1000, 1000), offset = int(q.offset, 0, 1e9);
    const r = await pool.query(`SELECT ${cols.join(", ")} FROM ${q.table}${w} ORDER BY ${order} LIMIT ${limit} OFFSET ${offset}`, args);
    return { data: r.rows, version };
  }

  if (!user) throw new DbError("Sign in first.", 401);
  if (q.op === "insert" || q.op === "upsert") {
    const rows = Array.isArray(q.values) ? q.values : [q.values];
    if (!rows.length || rows.length > 500) throw new DbError("Send between 1 and 500 rows.");
    for (const r of rows) if (!T.write(user, r)) throw deny();
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      for (const r of rows) {
        args.length = 0;
        const V = values(r), names = V.map((x) => `"${x.k}"`), marks = V.map((x) => arg(x.v) + x.cast);
        if (T.owner) { names.push(`"${T.owner}"`); marks.push(arg(user.id)); }
        let sql = `INSERT INTO ${q.table}(${names.join(", ")}) VALUES (${marks.join(", ")})`;
        if (q.op === "upsert") {
          const set = names.filter((n) => !T.key.includes(n.slice(1, -1)) && n !== '"added_by"').map((n) => `${n} = EXCLUDED.${n}`);
          if (T.touch) set.push(`"${T.touch}" = clock_timestamp()`);
          sql += ` ON CONFLICT (${T.key.map((k) => `"${k}"`).join(", ")}) DO ${set.length ? "UPDATE SET " + set.join(", ") : "NOTHING"}`;
        }
        await client.query(sql, args);
      }
      await client.query("COMMIT");
    } catch (e) { await client.query("ROLLBACK"); throw e; } finally { client.release(); }
    return { data: null };
  }
  if (q.op === "update" || q.op === "delete") {
    // the whole key must be given, so one request can never change many rows
    const keyed = Object.fromEntries(filters.filter((f) => f.op === "eq").map((f) => [f.column, f.value]));
    if (!T.key.every((k) => keyed[k] !== undefined && keyed[k] !== null)) throw new DbError("Choose one row to change.");
    if (!T.write(user, keyed)) throw deny();
    if (q.op === "delete") {
      const w = where();
      await pool.query(`DELETE FROM ${q.table}${w}`, args);
      return { data: null };
    }
    const V = values(q.values);
    if (V.some((x) => T.key.includes(x.k) && x.v !== keyed[x.k])) throw new DbError("The key of a row can't be changed.");
    if (!V.length) throw new DbError("Nothing to change.");
    const set = V.map((x) => `"${x.k}" = ${arg(x.v)}${x.cast}`);
    if (T.touch) set.push(`"${T.touch}" = clock_timestamp()`);
    await pool.query(`UPDATE ${q.table} SET ${set.join(", ")}${where()}`, args);
    return { data: null };
  }
  throw new DbError("Unsupported request.");
}
