// Every table that holds the business data, in an order that respects foreign keys.
export const DATA_TABLES = [
  { name: "daily_branch_reports", key: ["id"], order: "id", strip: ["created_by"], page: 500 },
  { name: "monthly_performance", key: ["id"], order: "id", strip: ["created_by"], page: 500 },
  { name: "aop_dashboard_docs", key: ["col", "id"], order: "col,id", strip: ["updated_by"], page: 100 },
  { name: "aop_dashboard_members", key: ["email"], order: "email", strip: ["added_by"], page: 500 },
  { name: "aop_public_glance", key: ["id"], order: "id", strip: [], page: 100 }
];
export const ACCOUNT_TABLES = ["app_users", "worldlink_admins"];
export const BACKUP_TABLES = [...ACCOUNT_TABLES, ...DATA_TABLES.map((t) => t.name), "app_settings"];

export async function insertRows(client, table, rows, size = 100) {
  if (!BACKUP_TABLES.includes(table)) throw new Error(`Unknown table ${table}`);
  for (let i = 0; i < rows.length; i += size) {
    const texts = rows.slice(i, i + size).map((r) => typeof r === "string" ? r : JSON.stringify(r));
    await client.query(
      `INSERT INTO ${table} SELECT * FROM jsonb_populate_recordset(NULL::${table}, $1::jsonb)`,
      [`[${texts.join(",")}]`]
    );
  }
}
export async function getSetting(db, key) {
  const r = await db.query("SELECT value FROM app_settings WHERE key = $1", [key]);
  return r.rows[0]?.value ?? null;
}
export async function setSetting(db, key, value) {
  await db.query(
    `INSERT INTO app_settings(key, value, updated_at) VALUES ($1, $2::jsonb, now())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    [key, JSON.stringify(value)]
  );
}
export async function tableCounts(db) {
  const out = {};
  for (const { name } of DATA_TABLES) out[name] = Number((await db.query(`SELECT count(*) AS n FROM ${name}`)).rows[0].n);
  return out;
}
