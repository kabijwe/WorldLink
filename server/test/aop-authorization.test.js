import test from "node:test";
import assert from "node:assert/strict";
import { canWriteAopDocument, canUpdatePublicGlance } from "../src/auth.js";

test("Admin and Editor can write all AOP collections", () => {
  for (const role of ["admin", "super_admin", "editor"]) {
    assert.equal(canWriteAopDocument({ role }, "days", "daily-2026-12-22"), true);
    assert.equal(canWriteAopDocument({ role }, "sites", "any-site"), true);
  }
});

test("Technical role is limited to technical KPIs, logs, and approved site prefixes", () => {
  const technical = { role: "technical" };
  assert.equal(canWriteAopDocument(technical, "kpis", "tech-mttr"), true);
  assert.equal(canWriteAopDocument(technical, "logs", "any-log"), true);
  assert.equal(canWriteAopDocument(technical, "sites", "tk-123"), true);
  assert.equal(canWriteAopDocument(technical, "sites", "achf-123"), true);
  assert.equal(canWriteAopDocument(technical, "kpis", "sales"), false);
  assert.equal(canWriteAopDocument(technical, "days", "daily-1"), false);
  assert.equal(canWriteAopDocument(technical, "sites", "branch-1"), false);
});

test("Viewer and unassigned accounts cannot write AOP documents", () => {
  assert.equal(canWriteAopDocument({ role: "viewer" }, "logs", "note-1"), false);
  assert.equal(canWriteAopDocument({ role: null }, "logs", "note-1"), false);
  assert.equal(canWriteAopDocument(null, "logs", "note-1"), false);
});

test("public glance can be updated by Admin, Editor and Technical only for nbu6", () => {
  for (const role of ["admin", "super_admin", "editor", "technical"]) {
    assert.equal(canUpdatePublicGlance({ role }, "nbu6"), true);
    assert.equal(canUpdatePublicGlance({ role }, "other"), false);
  }
  assert.equal(canUpdatePublicGlance({ role: "viewer" }, "nbu6"), false);
});
