// npm run restore -- /path/to/worldlink-….wlbk   (replaces everything in the database)
import { readFile } from "node:fs/promises";
import { getPool, closePool } from "../src/db.js";
import { restoreAll } from "../src/backup.js";
const file = process.argv[2];
if (!file) { console.error("Give the backup file: npm run restore -- /path/to/file.wlbk"); process.exit(1); }
try { const r = await restoreAll(getPool(), await readFile(file), process.env.BACKUP_PASSPHRASE); console.log(`Restored the backup made ${r.made}.`); }
catch (e) { console.error(e.message); process.exitCode = 1; } finally { await closePool(); }
