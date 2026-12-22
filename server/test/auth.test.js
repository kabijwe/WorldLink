import test from "node:test";
import assert from "node:assert/strict";
import {
  parseCookies, sessionCookie, clearSessionCookie, csrfMatches,
  hashPassword, verifyPassword
} from "../src/auth.js";

test("parses cookies without throwing on malformed encoded values", () => {
  const parsed = parseCookies("wl_session=abc%2F123; theme=dark; broken=%E0%A4%A");
  assert.equal(parsed.wl_session, "abc/123");
  assert.equal(parsed.theme, "dark");
  assert.equal(parsed.broken, "");
});

test("session cookies are HttpOnly, SameSite Strict, and Secure by default", () => {
  const cookie = sessionCookie("abc123");
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Strict/);
  assert.match(cookie, /Secure/);
  assert.match(cookie, /Path=\//);
});

test("session cookie can be cleared", () => {
  assert.match(clearSessionCookie(), /Max-Age=0/);
});

test("CSRF tokens must match exactly", () => {
  assert.equal(csrfMatches("a".repeat(64), "a".repeat(64)), true);
  assert.equal(csrfMatches("a".repeat(64), "b".repeat(64)), false);
  assert.equal(csrfMatches("a", undefined), false);
});

test("password hashes use Argon2 and verify only the correct password", async () => {
  const hash = await hashPassword("A-long-test-password-123!");
  assert.match(hash, /^\$argon2id\$/);
  assert.equal(await verifyPassword("A-long-test-password-123!", hash), true);
  assert.equal(await verifyPassword("wrong-password", hash), false);
});

test("password policy rejects short and oversized values", async () => {
  await assert.rejects(() => hashPassword("short"), /between 12 and 256/);
  await assert.rejects(() => hashPassword("x".repeat(257)), /between 12 and 256/);
});
