// Daily work inside the server: backup and the FA report emails, on Nepal time.
import { backupNow } from "./backup.js";
import { sendFaReports } from "./fa-report.js";
import { getSetting, setSetting } from "./tables.js";

export const nepal = (t = Date.now()) => { const s = new Date(t + 5.75 * 3600e3).toISOString(); return { day: s.slice(0, 10), minutes: +s.slice(11, 13) * 60 + +s.slice(14, 16) }; };
const at = (s, d) => { const m = /^(\d{1,2}):(\d{2})$/.exec(s || ""); return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : d; };
export async function runDueJobs(pool, env = process.env, now = Date.now(), jobs = { backupNow, sendFaReports }) {
  const { day, minutes } = nepal(now), done = [];
  await pool.query("DELETE FROM app_sessions WHERE expires_at < now()");
  const once = async (name, time, fn) => {
    if (minutes < time) return;
    const st = (await getSetting(pool, `job_${name}`)) || {};
    if (st.day === day && (st.ok || st.tries >= 3)) return;
    const tries = st.day === day ? st.tries + 1 : 1;
    await setSetting(pool, `job_${name}`, { day, tries, ok: false, at: new Date(now).toISOString() }); // noted first: a crash can't send mails in a loop
    try { const result = await fn(); await setSetting(pool, `job_${name}`, { day, tries, ok: true, at: new Date(now).toISOString(), result }); done.push(name); }
    catch (e) { await setSetting(pool, `job_${name}`, { day, tries, ok: false, at: new Date(now).toISOString(), error: e.message }); process.stderr.write(`Job ${name} failed: ${e.message}\n`); }
  };
  if (env.BACKUP_DIR) await once("backup", at(env.BACKUP_TIME, 21 * 60), () => jobs.backupNow(pool, env));
  // emails only once this server is the live one, so staff never get two
  if (env.RESEND_API_KEY && (await getSetting(pool, "live"))?.on) await once("fa_email", at(env.FA_EMAIL_TIME, 8 * 60), () => jobs.sendFaReports(pool, env));
  return done;
}
export function startJobs(pool, env = process.env) {
  let busy = false;
  const tick = async () => { if (busy) return; busy = true; try { await runDueJobs(pool, env); } catch (e) { process.stderr.write(`Jobs: ${e.message}\n`); } finally { busy = false; } };
  const t = setInterval(tick, 60_000); t.unref(); setTimeout(tick, 5_000).unref();
  return () => clearInterval(t);
}
