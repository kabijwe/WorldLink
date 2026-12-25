import pg from "pg";

// dates stay as 2026-12-25 text, the way the pages expect them
pg.types.setTypeParser(1082, (value) => value);

let pool;

export function getPool(config = process.env) {
  if (pool) return pool;
  if (!config.DATABASE_URL) {
    throw new Error("DATABASE_URL is required for database operations.");
  }
  pool = new pg.Pool({
    connectionString: config.DATABASE_URL,
    max: Number(config.DB_POOL_MAX || 10),
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    application_name: "worldlink-office-server",
    ssl: config.DB_SSL === "true" ? { rejectUnauthorized: true } : undefined
  });
  pool.on("error", (error) => {
    process.stderr.write(`Unexpected PostgreSQL pool error: ${error.message}\n`);
  });
  return pool;
}

export async function checkDatabase(poolInstance = getPool()) {
  await poolInstance.query("SELECT 1");
  return true;
}

export async function closePool() {
  if (!pool) return;
  const current = pool;
  pool = undefined;
  await current.end();
}
