// Copies the data out of Supabase. It only reads there: sign-in, then GET requests. Nothing is changed or deleted.
import { createHash } from "node:crypto";
import { DATA_TABLES, insertRows, tableCounts, getSetting, setSetting } from "./tables.js";

const bad = (m, s = 400) => Object.assign(new Error(m), { statusCode: s });
export function canonical(v) {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(",")}}`;
  return JSON.stringify(v ?? null);
}
const DATES = /(_at)$/;
export function rowHash(row, strip) {
  const o = {};
  for (const [k, v] of Object.entries(row)) if (!strip.includes(k)) o[k] = DATES.test(k) && v ? new Date(v).getTime() : v;
  return createHash("sha256").update(canonical(o)).digest("hex");
}
async function call(base, path, { key, token, method = "GET", body } = {}) {
  let r;
  try { r = await fetch(base + path, { method, headers: { apikey: key, Authorization: `Bearer ${token || key}`, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(120000) }); }
  catch (e) { throw bad(`Supabase can't be reached from this server: ${e.cause?.code || e.message}`, 502); }
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch { /* not JSON */ }
  if (r.status === 404 && j?.code === "PGRST205") throw Object.assign(bad(`Supabase: ${j.message}`, 502), { noTable: true });
  if (!r.ok) { const m = j?.error_description || j?.msg || j?.message || `HTTP ${r.status}`; throw bad(path.startsWith("/auth") ? `Supabase did not accept the sign-in: ${m}` : `Supabase: ${m}`, path.startsWith("/auth") ? 400 : 502); }
  return j;
}
export async function readSupabase({ url, key, email, password }) {
  const base = String(url || "").replace(/\/+$/, "");
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(base) && !(process.env.NODE_ENV === "test" && /^http:\/\/127\.0\.0\.1:\d+$/.test(base))) throw bad("SUPABASE_URL must look like https://your-project.supabase.co");
  if (!key) throw bad("SUPABASE_KEY is missing.");
  const s = await call(base, "/auth/v1/token?grant_type=password", { key, method: "POST", body: { email, password } });
  const token = s.access_token; if (!token) throw bad("Supabase did not return a session.");
  const role = await call(base, "/rest/v1/rpc/aop_dashboard_role", { key, token, method: "POST", body: {} });
  if (role !== "admin") throw bad("That Supabase account is not an admin, so it can't see everything. Sign in with the admin account.");
  const out = {};
  for (const t of DATA_TABLES) {
    let absent = false;
    const rows = [], seen = new Set();
    for (let from = 0; ; from += t.page) {
      let page;
      try { page = await call(base, `/rest/v1/${t.name}?select=*&order=${t.order}&limit=${t.page}&offset=${from}`, { key, token }); }
      // the sign-in page figures are optional: the dashboard fills them in again by itself
      catch (e) { if (e.noTable && t.name === "aop_public_glance") { absent = true; break; } throw e; }
      for (const r of page) { const k = t.key.map((c) => r[c]).join("|"); if (!seen.has(k)) { seen.add(k); rows.push(r); } }
      if (page.length < t.page) break;
    }
    out[t.name] = absent ? null : rows; // null: Supabase has no such table
  }
  // sign out this one session; other devices stay signed in
  await call(base, "/auth/v1/logout?scope=local", { key, token, method: "POST" }).catch(() => {});
  return out;
}
export async function compareWith(db, source) {
  const res = {};
  for (const t of DATA_TABLES) {
    if (!source[t.name]) { res[t.name] = { absent: true, supabase: 0, here: Number((await db.query(`SELECT count(*) AS n FROM ${t.name}`)).rows[0].n), same: 0, differ: 0, missing: 0, extra: 0 }; continue; }
    const local = new Map((await db.query(`SELECT to_jsonb(x) AS j FROM ${t.name} x`)).rows.map(({ j }) => [t.key.map((c) => j[c]).join("|"), rowHash(j, t.strip)]));
    let same = 0, differ = 0, missing = 0;
    for (const r of source[t.name]) { const h = local.get(t.key.map((c) => r[c]).join("|")); if (h === undefined) missing++; else if (h === rowHash(r, t.strip)) same++; else differ++; }
    res[t.name] = { supabase: source[t.name].length, here: local.size, same, differ, missing, extra: local.size - same - differ };
  }
  return res;
}
export async function copyIn(pool, source) {
  if ((await getSetting(pool, "live"))?.on) throw bad("This server is already the live database. Copying again would overwrite newer work, so it is locked.", 409);
  if (!source.aop_dashboard_docs?.length) throw bad("Supabase returned no dashboard data, so nothing was changed here.");
  const before = await tableCounts(pool), client = await pool.connect();
  try {
    await client.query("BEGIN");
    const tables = DATA_TABLES.filter((t) => source[t.name]); // a table Supabase lacks is left as it is here
    for (const t of [...tables].reverse()) await client.query(`DELETE FROM ${t.name}`);
    for (const t of tables) await insertRows(client, t.name, source[t.name].map((r) => { const o = { ...r }; for (const s of t.strip) o[s] = null; return o; }));
    const check = await compareWith(client, source);
    const wrong = Object.entries(check).filter(([, c]) => c.differ || c.missing || c.extra);
    if (wrong.length) throw bad(`The copy did not match in ${wrong.map(([n]) => n).join(", ")}. Nothing was changed here.`, 500);
    await client.query("COMMIT");
    const info = { at: new Date().toISOString(), check, before };
    await setSetting(pool, "last_copy", info);
    return info;
  } catch (e) { await client.query("ROLLBACK"); throw e; } finally { client.release(); }
}
