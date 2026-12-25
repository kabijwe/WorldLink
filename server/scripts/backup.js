import { getPool, closePool } from "../src/db.js";
import { backupNow } from "../src/backup.js";
try { const r = await backupNow(getPool()); console.log(`Saved ${r.name}: ${r.rows} rows, ${Math.round(r.size / 1024)} KB`); for (const w of r.warnings) console.error(w); }
catch (e) { console.error(e.message); process.exitCode = 1; } finally { await closePool(); }
