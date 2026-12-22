// Sets the password of an existing (for example imported) account.
import { getPool, closePool } from "./db.js";
import { hashPassword } from "./auth.js";

try {
  const { USER_EMAIL, USER_PASSWORD } = process.env;
  if (!USER_EMAIL || !USER_PASSWORD || USER_PASSWORD.length < 12) {
    throw new Error("Set USER_EMAIL and USER_PASSWORD (at least 12 characters).");
  }
  const result = await getPool().query(
    "UPDATE app_users SET password_hash = $1, must_reset_password = false, updated_at = now() WHERE lower(email) = $2",
    [await hashPassword(USER_PASSWORD), USER_EMAIL.trim().toLowerCase()]
  );
  if (!result.rowCount) throw new Error("No account has that email.");
  console.log("Password set.");
} catch (error) {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
} finally {
  await closePool();
}
