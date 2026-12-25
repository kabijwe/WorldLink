// Sets a new password for an existing admin, or creates the admin. Run through server/admin-password.sh
import { getPool, closePool } from "../src/db.js";
import { hashPassword } from "../src/auth.js";
import { createInitialAdmin } from "../src/create-admin.js";
const pool = getPool();
try {
  if (process.argv[2] === "list") {
    const r = await pool.query("SELECT u.email, u.is_active AND a.is_active AS on FROM worldlink_admins a JOIN app_users u ON u.id = a.user_id ORDER BY 1");
    for (const x of r.rows) console.log(`  ${x.email}${x.on ? "" : "  (turned off)"}`);
  } else {
    const email = (process.env.ADMIN_EMAIL || "").trim().toLowerCase(), password = process.env.ADMIN_PASSWORD || "", name = process.env.ADMIN_NAME || email;
    const u = (await pool.query("SELECT u.id, a.user_id AS admin FROM app_users u LEFT JOIN worldlink_admins a ON a.user_id = u.id WHERE u.email = $1", [email])).rows[0];
    if (!u) { await createInitialAdmin(pool, { email, password, name }); console.log(`Created the admin account ${email}.`); }
    else if (!u.admin) throw new Error("That person has an account but is not an admin. An admin can change this on the /server page.");
    else {
      const hash = await hashPassword(password), c = await pool.connect();
      try {
        await c.query("BEGIN");
        await c.query("UPDATE app_users SET password_hash = $2, is_active = true, must_reset_password = false, updated_at = now() WHERE id = $1", [u.id, hash]);
        await c.query("UPDATE worldlink_admins SET is_active = true WHERE user_id = $1", [u.id]);
        await c.query("DELETE FROM app_sessions WHERE user_id = $1", [u.id]);
        await c.query("COMMIT");
      } catch (e) { await c.query("ROLLBACK"); throw e; } finally { c.release(); }
      console.log(`New password set for ${email}.`);
    }
  }
} catch (e) { console.error(e.message); process.exitCode = 1; } finally { await closePool(); }
