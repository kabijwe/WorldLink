/**
 * WorldLink local-first database adapter.
 * Browser storage only; no network calls and no credentials.
 * API is deliberately backend-neutral so a Supabase/PostgreSQL adapter can
 * implement the same methods later without changing dashboard modules.
 */
const DEFAULT_COLLECTIONS = ["branches", "staff", "daily_reports", "monthly_reports", "activity_logs"];
const DB_VERSION = 1;
const DEFAULT_KEY = "worldlink.database.v1";

function clone(value) {
  if (typeof structuredClone === "function") return structuredClone(value);
  return JSON.parse(JSON.stringify(value));
}
function makeId() {
  return globalThis.crypto?.randomUUID?.() ??
    `wl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
function assertCollection(name, allowed) {
  if (!allowed.includes(name)) throw new Error(`Unknown collection: ${name}`);
}
function emptyState() {
  return { meta: { version: DB_VERSION, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
    collections: Object.fromEntries(DEFAULT_COLLECTIONS.map(name => [name, []])) };
}

export function createLocalDatabase(options = {}) {
  const storage = options.storage ?? globalThis.localStorage;
  const key = options.key ?? DEFAULT_KEY;
  const allowed = options.collections ?? DEFAULT_COLLECTIONS;
  if (!storage) throw new Error("Storage unavailable. Pass a Storage-compatible object.");
  let state;

  function persist() {
    state.meta.updatedAt = new Date().toISOString();
    storage.setItem(key, JSON.stringify(state));
  }
  function initialise() {
    const raw = storage.getItem(key);
    if (!raw) {
      state = emptyState();
      for (const name of allowed) state.collections[name] ??= [];
      persist();
      return;
    }
    let parsed;
    try { parsed = JSON.parse(raw); } catch { throw new Error("Database data is not valid JSON."); }
    if (!parsed || !parsed.meta || !parsed.collections) throw new Error("Unsupported database file format.");
    if (parsed.meta.version > DB_VERSION) throw new Error("Database was created by a newer version.");
    state = parsed;
    for (const name of allowed) state.collections[name] ??= [];
    state.meta.version = DB_VERSION;
    persist();
  }
  initialise();

  function rows(name) {
    assertCollection(name, allowed);
    return state.collections[name];
  }
  function get(name, id) {
    const found = rows(name).find(row => row.id === id);
    return found ? clone(found) : null;
  }
  function list(name, predicate = () => true) {
    return clone(rows(name).filter(predicate));
  }
  function insert(name, record) {
    if (!record || typeof record !== "object" || Array.isArray(record)) throw new Error("Record must be an object.");
    const item = { ...clone(record), id: record.id || makeId(), createdAt: record.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString() };
    if (rows(name).some(row => row.id === item.id)) throw new Error(`Duplicate id: ${item.id}`);
    rows(name).push(item); persist(); return clone(item);
  }
  function update(name, id, changes) {
    if (!changes || typeof changes !== "object" || Array.isArray(changes)) throw new Error("Changes must be an object.");
    const collection = rows(name), index = collection.findIndex(row => row.id === id);
    if (index < 0) return null;
    collection[index] = { ...collection[index], ...clone(changes), id, updatedAt: new Date().toISOString() };
    persist(); return clone(collection[index]);
  }
  function upsert(name, record) {
    if (!record?.id) return insert(name, record);
    return get(name, record.id) ? update(name, record.id, record) : insert(name, record);
  }
  function remove(name, id) {
    const collection = rows(name), index = collection.findIndex(row => row.id === id);
    if (index < 0) return false;
    collection.splice(index, 1); persist(); return true;
  }
  function clear(name) { rows(name).splice(0); persist(); }
  function exportData() { return JSON.stringify(clone(state), null, 2); }
  function importData(input, mode = "replace") {
    const incoming = typeof input === "string" ? JSON.parse(input) : clone(input);
    if (!incoming?.meta || !incoming?.collections || !Number.isInteger(incoming.meta.version))
      throw new Error("Invalid WorldLink database export.");
    if (incoming.meta.version > DB_VERSION) throw new Error("Export requires a newer database version.");
    for (const name of allowed) {
      if (incoming.collections[name] !== undefined && !Array.isArray(incoming.collections[name]))
        throw new Error(`Invalid collection: ${name}`);
    }
    if (mode !== "replace" && mode !== "merge") throw new Error("Import mode must be replace or merge.");
    const next = mode === "replace" ? emptyState() : clone(state);
    for (const name of allowed) {
      const records = incoming.collections[name] ?? [];
      if (mode === "replace") next.collections[name] = clone(records);
      else {
        const byId = new Map(next.collections[name].map(row => [row.id, row]));
        for (const row of records) {
          if (!row?.id) throw new Error(`Record without id in ${name}`);
          byId.set(row.id, { ...byId.get(row.id), ...clone(row) });
        }
        next.collections[name] = [...byId.values()];
      }
    }
    next.meta.version = DB_VERSION;
    next.meta.importedAt = new Date().toISOString();
    state = next; persist(); return stats();
  }
  function stats() {
    return { version: DB_VERSION, collections: Object.fromEntries(allowed.map(name => [name, rows(name).length])),
      updatedAt: state.meta.updatedAt };
  }
  function reset() { state = emptyState(); for (const name of allowed) state.collections[name] ??= []; persist(); return stats(); }

  return Object.freeze({ version: DB_VERSION, collections: [...allowed], get, list, insert, update, upsert,
    remove, clear, exportData, importData, stats, reset });
}
export { DEFAULT_COLLECTIONS, DB_VERSION, DEFAULT_KEY };
