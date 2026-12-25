// "Server and data" page: accounts, copy from Supabase, switch, backups. Admins only.
import { randomInt } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { hashPassword, newUserId } from "./auth.js";
import { backupNow, listBackups, restoreAll, readBackup } from "./backup.js";
import { readSupabase, compareWith, copyIn } from "./supabase-copy.js";
import { getSetting, setSetting, tableCounts } from "./tables.js";

const bad = (m, s = 400) => Object.assign(new Error(m), { statusCode: s });
const ROLES = ["admin", "editor", "technical", "viewer"];
export const temporaryPassword = () => { const a = "abcdefghjkmnpqrstuvwxyz23456789"; return Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => a[randomInt(a.length)]).join("")).join("-"); };
const mail = (v) => { const e = String(v || "").trim().toLowerCase(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) || e.length > 254) throw bad("Enter a valid email address."); return e; };
async function tx(pool, fn) { const c = await pool.connect(); try { await c.query("BEGIN"); const r = await fn(c); await c.query("COMMIT"); return r; } catch (e) { await c.query("ROLLBACK"); throw e; } finally { c.release(); } }
async function setRole(c, id, email, name, role, by) {
  if (role === "admin") {
    await c.query("INSERT INTO worldlink_admins(user_id, email, role, is_active) VALUES ($1, $2, 'admin', true) ON CONFLICT (user_id) DO UPDATE SET is_active = true, email = EXCLUDED.email", [id, email]);
    await c.query("DELETE FROM aop_dashboard_members WHERE email = $1", [email]);
  } else {
    await c.query("DELETE FROM worldlink_admins WHERE user_id = $1", [id]);
    await c.query("INSERT INTO aop_dashboard_members(email, name, role, added_by) VALUES ($1, $2, $3, $4) ON CONFLICT (email) DO UPDATE SET role = EXCLUDED.role, name = coalesce(EXCLUDED.name, aop_dashboard_members.name)", [email, name, role, by]);
  }
}
async function keepOneAdmin(c) { const n = Number((await c.query("SELECT count(*) AS n FROM worldlink_admins a JOIN app_users u ON u.id = a.user_id WHERE a.is_active AND u.is_active")).rows[0].n); if (!n) throw bad("There must always be one active admin."); }

export const ACTIONS = {
  async status({ pool, env }) {
    const people = (await pool.query(`SELECT u.id, m2.email, coalesce(u.display_name, m2.name) AS name, u.is_active, u.must_reset_password,
        CASE WHEN a.user_id IS NOT NULL AND a.is_active THEN 'admin' ELSE m.role END AS role,
        (SELECT max(last_seen_at) FROM app_sessions s WHERE s.user_id = u.id) AS seen
      FROM (SELECT email, NULL::text AS name FROM app_users UNION SELECT email, NULL FROM aop_dashboard_members) m2
      LEFT JOIN app_users u ON u.email = m2.email LEFT JOIN worldlink_admins a ON a.user_id = u.id LEFT JOIN aop_dashboard_members m ON m.email = m2.email ORDER BY m2.email`)).rows;
    return { counts: await tableCounts(pool), live: await getSetting(pool, "live"), lastCopy: await getSetting(pool, "last_copy"), lastBackup: await getSetting(pool, "last_backup"),
      backupJob: await getSetting(pool, "job_backup"), emailJob: await getSetting(pool, "job_fa_email"), backups: await listBackups(env.BACKUP_DIR),
      setup: { backup: !!env.BACKUP_DIR, second: !!env.BACKUP_COPY_DIR, git: !!env.BACKUP_GIT_DIR, email: !!env.RESEND_API_KEY, supabase: !!(env.SUPABASE_URL && env.SUPABASE_KEY) }, people };
  },
  async user_add({ pool, user, body }) {
    const email = mail(body.email), name = String(body.name || "").trim().slice(0, 120) || null, role = ROLES.includes(body.role) ? body.role : null;
    if (!role) throw bad("Choose an access level.");
    const password = temporaryPassword(), hash = await hashPassword(password);
    await tx(pool, async (c) => {
      if ((await c.query("SELECT 1 FROM app_users WHERE email = $1", [email])).rowCount) throw bad("This person already has an account.");
      const id = newUserId();
      await c.query("INSERT INTO app_users(id, email, display_name, password_hash, is_active, must_reset_password) VALUES ($1, $2, $3, $4, true, true)", [id, email, name, hash]);
      await setRole(c, id, email, name, role, user.id);
    });
    return { email, password };
  },
  async user_role({ pool, user, body }) {
    const email = mail(body.email); if (!ROLES.includes(body.role)) throw bad("Choose an access level.");
    await tx(pool, async (c) => { const u = (await c.query("SELECT id, display_name FROM app_users WHERE email = $1", [email])).rows[0]; if (!u) throw bad("Create the account first."); await setRole(c, u.id, email, u.display_name, body.role, user.id); await keepOneAdmin(c); });
    return { ok: true };
  },
  async user_reset({ pool, body }) {
    const email = mail(body.email), password = temporaryPassword(), hash = await hashPassword(password);
    await tx(pool, async (c) => { const r = await c.query("UPDATE app_users SET password_hash = $2, must_reset_password = true, updated_at = now() WHERE email = $1 RETURNING id", [email, hash]); if (!r.rowCount) throw bad("No such account."); await c.query("DELETE FROM app_sessions WHERE user_id = $1", [r.rows[0].id]); });
    return { email, password };
  },
  async user_active({ pool, user, body }) {
    const email = mail(body.email), on = body.on === true; if (email === user.email && !on) throw bad("You can't turn off your own account.");
    await tx(pool, async (c) => { const r = await c.query("UPDATE app_users SET is_active = $2, updated_at = now() WHERE email = $1 RETURNING id", [email, on]); if (!r.rowCount) throw bad("No such account."); if (!on) await c.query("DELETE FROM app_sessions WHERE user_id = $1", [r.rows[0].id]); await keepOneAdmin(c); });
    return { ok: true };
  },
  async copy_check({ pool, env, body }) { return { check: await compareWith(pool, await readSupabase({ url: env.SUPABASE_URL, key: env.SUPABASE_KEY, email: body.email, password: body.password })) }; },
  async copy_run({ pool, env, body }) {
    if ((await getSetting(pool, "live"))?.on) throw bad("This server is already the live database, so copying is locked.", 409);
    const src = await readSupabase({ url: env.SUPABASE_URL, key: env.SUPABASE_KEY, email: body.email, password: body.password });
    const had = Object.values(await tableCounts(pool)).some(Boolean); let backup = null;
    if (had) backup = (await backupNow(pool, env)).name; // what was here is kept before it is replaced
    return { ...(await copyIn(pool, src)), backup };
  },
  async live({ pool, user, body }) {
    const on = body.on === true;
    if (on && !(await getSetting(pool, "last_copy")) && !Object.values(await tableCounts(pool)).some(Boolean)) throw bad("Copy the data first.");
    await setSetting(pool, "live", { on, at: new Date().toISOString(), by: user.email }); return { ok: true };
  },
  async backup({ pool, env }) { return backupNow(pool, env); },
  async restore({ pool, env, body, raw }) {
    let buf = raw;
    if (!buf) { const b = (await listBackups(env.BACKUP_DIR)).find((x) => x.name === body.name); if (!b) throw bad("Choose a backup from the list."); buf = await readFile(join(env.BACKUP_DIR, b.name)); }
    const pass = body.passphrase || env.BACKUP_PASSPHRASE; readBackup(buf, pass); // opens before anything is touched
    const kept = env.BACKUP_DIR ? (await backupNow(pool, env)).name : null;
    return { ...(await restoreAll(pool, buf, pass)), kept };
  }
};
export async function backupFile(env, name) { const b = (await listBackups(env.BACKUP_DIR)).find((x) => x.name === name); return b ? readFile(join(env.BACKUP_DIR, b.name)) : null; }
