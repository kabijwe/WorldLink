// One encrypted file with everything: accounts, data and settings. AES-256-GCM, key from BACKUP_PASSPHRASE.
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";
import { gzipSync, gunzipSync } from "node:zlib";
import { mkdir, writeFile, readdir, unlink, copyFile, stat, rename } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { join } from "node:path";
import { BACKUP_TABLES, insertRows, setSetting } from "./tables.js";

const run = promisify(execFile), MAGIC = Buffer.from("WLBK1");
const key = (pass, salt) => { if (typeof pass !== "string" || pass.length < 12) throw new Error("BACKUP_PASSPHRASE must have at least 12 characters."); return scryptSync(pass, salt, 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }); };
export function seal(text, pass) {
  const salt = randomBytes(16), iv = randomBytes(12), c = createCipheriv("aes-256-gcm", key(pass, salt), iv);
  const body = Buffer.concat([c.update(gzipSync(text)), c.final()]);
  return Buffer.concat([MAGIC, salt, iv, c.getAuthTag(), body]);
}
export function unseal(buf, pass) {
  if (!Buffer.isBuffer(buf) || buf.length < 60 || !buf.subarray(0, 5).equals(MAGIC)) throw Object.assign(new Error("This is not a WorldLink backup file."), { statusCode: 400 });
  const d = createDecipheriv("aes-256-gcm", key(pass, buf.subarray(5, 21)), buf.subarray(21, 33)); d.setAuthTag(buf.subarray(33, 49));
  try { return gunzipSync(Buffer.concat([d.update(buf.subarray(49)), d.final()])).toString("utf8"); }
  catch { throw Object.assign(new Error("Wrong backup passphrase, or the file is damaged."), { statusCode: 400 }); }
}
export async function dumpAll(pool) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const parts = [], counts = {};
    for (const t of BACKUP_TABLES) {
      const r = await client.query(`SELECT to_jsonb(x)::text AS j FROM ${t} x`); // text keeps every number exact
      counts[t] = r.rowCount; parts.push(`${JSON.stringify(t)}:[${r.rows.map((x) => x.j).join(",")}]`);
    }
    await client.query("COMMIT");
    return { text: `{"format":1,"made":${JSON.stringify(new Date().toISOString())},"counts":${JSON.stringify(counts)},"tables":{${parts.join(",")}}}`, counts };
  } catch (e) { await client.query("ROLLBACK").catch(() => {}); throw e; } finally { client.release(); }
}
export function readBackup(buf, pass) {
  const o = JSON.parse(unseal(buf, pass));
  if (o.format !== 1 || !o.tables || !Array.isArray(o.tables.app_users) || !o.tables.app_users.length) throw Object.assign(new Error("The backup has no accounts in it, so it can't be restored."), { statusCode: 400 });
  return o;
}
export async function restoreAll(pool, buf, pass) {
  const o = readBackup(buf, pass);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (const t of [...BACKUP_TABLES].reverse()) await client.query(`DELETE FROM ${t}`);
    for (const t of BACKUP_TABLES) await insertRows(client, t, o.tables[t] || []);
    for (const t of BACKUP_TABLES) { const n = Number((await client.query(`SELECT count(*) AS n FROM ${t}`)).rows[0].n); if (n !== (o.tables[t] || []).length) throw new Error(`${t}: ${n} rows restored, ${(o.tables[t] || []).length} expected.`); }
    await client.query("COMMIT");
    return { made: o.made, counts: o.counts };
  } catch (e) { await client.query("ROLLBACK"); throw e; } finally { client.release(); }
}
const NAME = /^worldlink-\d{8}-\d{6}-[a-f0-9]{6}\.wlbk$/;
export async function listBackups(dir) {
  if (!dir) return [];
  let f = []; try { f = (await readdir(dir)).filter((n) => NAME.test(n)); } catch { return []; }
  const all = await Promise.all(f.map(async (n) => { const s = await stat(join(dir, n)); return { name: n, size: s.size, t: s.mtimeMs }; }));
  return all.sort((a, b) => b.name.slice(0, 25).localeCompare(a.name.slice(0, 25)) || b.t - a.t).map(({ name, size }) => ({ name, size }));
}
export async function backupNow(pool, env = process.env) {
  if (!env.BACKUP_DIR) throw Object.assign(new Error("BACKUP_DIR is not set in the server's .env file."), { statusCode: 400 });
  const { text, counts } = await dumpAll(pool), buf = seal(text, env.BACKUP_PASSPHRASE), now = new Date().toISOString();
  const name = `worldlink-${now.slice(0, 10).replaceAll("-", "")}-${now.slice(11, 19).replaceAll(":", "")}-${randomBytes(3).toString("hex")}.wlbk`, warnings = [];
  await mkdir(env.BACKUP_DIR, { recursive: true, mode: 0o700 });
  await writeFile(join(env.BACKUP_DIR, name + ".part"), buf, { mode: 0o600 }); await rename(join(env.BACKUP_DIR, name + ".part"), join(env.BACKUP_DIR, name));
  const keep = Math.max(3, Number(env.BACKUP_KEEP) || 30);
  for (const old of (await listBackups(env.BACKUP_DIR)).slice(keep)) await unlink(join(env.BACKUP_DIR, old.name));
  if (env.BACKUP_COPY_DIR) try { await copyFile(join(env.BACKUP_DIR, name), join(env.BACKUP_COPY_DIR, name)); for (const old of (await listBackups(env.BACKUP_COPY_DIR)).slice(keep)) await unlink(join(env.BACKUP_COPY_DIR, old.name)); } catch (e) { warnings.push(`Second copy failed: ${e.message}`); }
  if (env.BACKUP_GIT_DIR) try {
    // the encrypted file only, in a separate private repository
    const git = (...a) => run("git", ["-C", env.BACKUP_GIT_DIR, ...a], { timeout: 120000 });
    await copyFile(join(env.BACKUP_DIR, name), join(env.BACKUP_GIT_DIR, "worldlink-latest.wlbk"));
    await git("add", "worldlink-latest.wlbk"); await git("-c", "user.name=WorldLink server", "-c", "user.email=server@localhost", "commit", "-m", `Backup ${now}`); await git("push");
  } catch (e) { warnings.push(`Git copy failed: ${String(e.stderr || e.message).trim().split("\n").pop()}`); }
  const info = { at: now, name, size: buf.length, rows: Object.values(counts).reduce((a, b) => a + b, 0), warnings };
  await setSetting(pool, "last_backup", info);
  return info;
}
