// Imports a Supabase backup (SQL Editor CSV or plain JSON) into PostgreSQL.
// Insert-only: existing rows are never changed. Dry run unless --apply is given.
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { getPool, closePool } from "./db.js";

export function parseBackup(text) {
  let body = text.replace(/^\uFEFF/, "").trim();
  if (!body.startsWith("{")) {
    body = body.slice(body.indexOf("\n") + 1).trim();
    if (body.startsWith('"') && body.endsWith('"')) body = body.slice(1, -1).replace(/""/g, '"');
  }
  const data = JSON.parse(body);
  return data.backup || data;
}

const TABLES = {
  worldlink_admins: ["user_id", "email", "role", "is_active", "created_at"],
  aop_dashboard_members: ["email", "name", "role", "added_by", "added_at"],
  daily_branch_reports: ["id", "report_date", "region", "unit_code", "branch_name", "metrics", "notes", "created_by", "created_at", "updated_at"],
  monthly_performance: ["id", "month_start", "region", "unit_code", "branch_name", "metrics", "notes", "created_by", "created_at", "updated_at"],
  aop_dashboard_docs: ["col", "id", "data", "updated_by", "updated_at"],
  aop_public_glance: ["id", "data", "updated_at"]
};
const USER_COLUMNS = ["user_id", "added_by", "created_by", "updated_by"];

export async function importBackup(pool, backup, { apply = false } = {}) {
  const client = await pool.connect();
  const summary = {};
  try {
    await client.query("BEGIN");
    const userIds = new Map();
    for (const user of backup.users || []) {
      const email = String(user.email || "").toLowerCase();
      if (!email) continue;
      await client.query("INSERT INTO app_users(id, email) VALUES ($1, $2) ON CONFLICT DO NOTHING", [user.id, email]);
      const found = await client.query("SELECT id FROM app_users WHERE lower(email) = $1", [email]);
      userIds.set(user.id, found.rows[0].id);
    }
    for (const [table, columns] of Object.entries(TABLES)) {
      const rows = backup[table] || [];
      let inserted = 0;
      for (const row of rows) {
        const used = columns.filter((column) => row[column] !== undefined);
        const values = used.map((column) => {
          if (USER_COLUMNS.includes(column)) return userIds.get(row[column]) ?? null;
          if (column === "email") return String(row[column]).toLowerCase();
          return column === "data" || column === "metrics" ? JSON.stringify(row[column]) : row[column];
        });
        const result = await client.query(
          `INSERT INTO ${table}(${used.join(",")}) VALUES (${used.map((_, i) => `$${i + 1}`).join(",")}) ON CONFLICT DO NOTHING`,
          values
        );
        inserted += result.rowCount;
      }
      summary[table] = { inBackup: rows.length, inserted, skippedExisting: rows.length - inserted };
    }
    await client.query(apply ? "COMMIT" : "ROLLBACK");
    return summary;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    const file = process.argv[2];
    if (!file) throw new Error("Usage: npm run import-supabase -- <backup file> [--apply]");
    const apply = process.argv.includes("--apply");
    console.table(await importBackup(getPool(), parseBackup(await readFile(file, "utf8")), { apply }));
    console.log(apply ? "Import saved." : "Dry run only: nothing was saved. Add --apply to save.");
  } catch (error) {
    process.stderr.write(`Import failed, nothing saved: ${error.message}\n`);
    process.exitCode = 1;
  } finally {
    await closePool();
  }
}
