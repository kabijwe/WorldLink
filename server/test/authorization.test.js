import test from "node:test";
import assert from "node:assert/strict";
import { hasRole, authorizationResult } from "../src/auth.js";

test("role checks allow only explicitly listed roles", () => {
  assert.equal(hasRole({ role: "admin" }, ["admin", "editor"]), true);
  assert.equal(hasRole({ role: "viewer" }, ["admin", "editor"]), false);
  assert.equal(hasRole(null, ["admin"]), false);
});

test("authorization distinguishes unauthenticated and forbidden users", () => {
  assert.deepEqual(authorizationResult(null, ["admin"]), { allowed: false, status: 401 });
  assert.deepEqual(authorizationResult({ role: "viewer" }, ["admin"]), { allowed: false, status: 403 });
  assert.deepEqual(authorizationResult({ role: "admin" }, ["admin"]), { allowed: true, status: 200 });
});
