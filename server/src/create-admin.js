import { fileURLToPath } from "node:url";
import { getPool, closePool } from "./db.js";
import { hashPassword, newUserId } from "./auth.js";

export async function createInitialAdmin(pool, { email, password, name }) {
  const normalizedEmail = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw new Error("ADMIN_EMAIL must be a valid email address.");
  }
  if (!name.trim() || name.length > 120) {
    throw new Error("ADMIN_NAME must contain 1 to 120 characters.");
  }
  const passwordHash = await hashPassword(password);
  const id = newUserId();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const existing = await client.query(
      "SELECT 1 FROM app_users WHERE lower(email) = $1",
      [normalizedEmail]
    );
    if (existing.rowCount) throw new Error("An account with ADMIN_EMAIL already exists.");
    await client.query(
      `INSERT INTO app_users(id, email, display_name, password_hash, is_active, must_reset_password)
       VALUES ($1, $2, $3, $4, true, false)`,
      [id, normalizedEmail, name.trim(), passwordHash]
    );
    await client.query(
      "INSERT INTO worldlink_admins(user_id, email, role, is_active) VALUES ($1, $2, 'super_admin', true)",
      [id, normalizedEmail]
    );
    await client.query("COMMIT");
    return id;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === new URL(`file://${process.argv[1]}`).pathname) {
  try {
    const { ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_NAME } = process.env;
    if (!ADMIN_EMAIL || !ADMIN_PASSWORD || !ADMIN_NAME) {
      throw new Error("Set ADMIN_EMAIL, ADMIN_PASSWORD, and ADMIN_NAME in the server environment.");
    }
    const id = await createInitialAdmin(getPool(), {
      email: ADMIN_EMAIL,
      password: ADMIN_PASSWORD,
      name: ADMIN_NAME
    });
    process.stdout.write(`Created initial administrator account ${id}.\n`);
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  } finally {
    await closePool();
  }
}
