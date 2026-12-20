import test from "node:test";
import assert from "node:assert/strict";
import { createLocalDatabase, DEFAULT_COLLECTIONS, DB_VERSION } from "./local-db.js";

function memoryStorage() {
  const data = new Map();
  return { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value),
    removeItem: key => data.delete(key) };
}

test("initialises all collections and persists across instances", () => {
  const storage = memoryStorage(), db = createLocalDatabase({ storage });
  assert.equal(db.version, DB_VERSION);
  assert.deepEqual(db.collections, DEFAULT_COLLECTIONS);
  db.insert("branches", { id: "BTDI", name: "Baitadi" });
  assert.equal(createLocalDatabase({ storage }).get("branches", "BTDI").name, "Baitadi");
});
test("supports CRUD and prevents duplicate ids", () => {
  const db = createLocalDatabase({ storage: memoryStorage() });
  const row = db.insert("daily_reports", { id: "r1", reportDate: "2026-12-20", metrics: { paidSales: 4 } });
  assert.equal(db.get("daily_reports", "r1").metrics.paidSales, 4);
  assert.throws(() => db.insert("daily_reports", { id: "r1" }), /Duplicate id/);
  assert.equal(db.update("daily_reports", "r1", { notes: "checked" }).notes, "checked");
  assert.equal(db.remove("daily_reports", row.id), true);
  assert.equal(db.get("daily_reports", "r1"), null);
});
test("exports, replaces and merges validated data", () => {
  const db = createLocalDatabase({ storage: memoryStorage() });
  db.insert("staff", { id: "s1", displayName: "Demo User" });
  const dump = db.exportData();
  db.reset(); assert.equal(db.stats().collections.staff, 0);
  db.importData(dump); assert.equal(db.stats().collections.staff, 1);
  db.importData({ meta: { version: 1 }, collections: { staff: [{ id: "s2", displayName: "Second" }] } }, "merge");
  assert.equal(db.stats().collections.staff, 2);
  assert.throws(() => db.importData({ nope: true }), /Invalid WorldLink/);
});
test("rejects unknown collections and unsupported future versions", () => {
  const db = createLocalDatabase({ storage: memoryStorage() });
  assert.throws(() => db.list("customers"), /Unknown collection/);
  assert.throws(() => db.importData({ meta: { version: 99 }, collections: {} }), /newer database version/);
});
