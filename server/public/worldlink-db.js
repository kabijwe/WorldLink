/* Stands in for the Supabase library on the office server. The pages call it exactly as before;
   every request goes to this server, which checks the person's access level. */
(function () {
  let csrf = "", user = null, asked = null; const cache = new Map();
  const fail = (message, status) => ({ data: null, error: { message, status } });
  async function post(path, body) {
    let r; try { r = await fetch(path, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf }, body: JSON.stringify(body || {}) }); }
    catch (e) { return { status: 0, body: { message: "The server can't be reached. Check the network and try again." } }; }
    let j = {}; try { j = await r.json(); } catch (e) { /* no body */ } return { status: r.status, body: j };
  }
  const text = { invalid_credentials: "Wrong email or password.", too_many_attempts: "Too many wrong attempts. Try again in 15 minutes.", unauthenticated: "Your sign-in has ended. Reload the page and sign in again.", password_change_required: "Set your new password first.", invalid_csrf: "Your sign-in has changed. Reload the page.", origin_not_allowed: "Open the page through its https address." };
  const say = (b, d) => b && (b.message || text[b.error]) || d;
  async function me(force) {
    if (asked && !force) return asked;
    asked = (async () => { try { const r = await fetch("/api/auth/me", { credentials: "same-origin" }); if (!r.ok) { user = null; csrf = ""; return null; } const j = await r.json(); user = j.user; csrf = j.csrfToken; if (user.mustResetPassword) { location.href = "/server#password"; } return user; } catch (e) { return null; } })();
    return asked;
  }
  const session = () => user && !user.mustResetPassword ? { user: { id: user.id, email: user.email }, access_token: "server" } : null;
  const auth = {
    async getSession() { await me(true); return { data: { session: session() }, error: null }; },
    async getUser() { await me(true); return { data: { user: session() ? session().user : null }, error: null }; },
    async signInWithPassword({ email, password }) {
      const r = await post("/api/auth/login", { email, password }); if (r.status !== 200) return { data: { user: null, session: null }, error: { message: say(r.body, "Could not sign in.") } };
      user = r.body.user; csrf = r.body.csrfToken; asked = Promise.resolve(user); cache.clear();
      if (user.mustResetPassword) { location.href = "/server#password"; return { data: { user: null, session: null }, error: { message: "Opening the page to set your new password…" } }; }
      mark(); return { data: { user: session().user, session: session() }, error: null };
    },
    async signOut() { await me(); await post("/api/auth/logout"); user = null; csrf = ""; asked = null; cache.clear(); return { error: null }; },
    onAuthStateChange() { return { data: { subscription: { unsubscribe() {} } } }; }
  };
  class Query {
    constructor(table) { this.q = { table, op: "select", filters: [], order: [] }; }
    select(columns) { if (this.q.op === "select") this.q.columns = columns || "*"; else this.back = true; return this; }
    insert(values) { this.q.op = "insert"; this.q.values = values; return this; }
    upsert(values) { this.q.op = "upsert"; this.q.values = values; return this; }
    update(values) { this.q.op = "update"; this.q.values = values; return this; }
    delete() { this.q.op = "delete"; return this; }
    eq(column, value) { this.q.filters.push({ op: "eq", column, value }); return this; }
    in(column, value) { this.q.filters.push({ op: "in", column, value }); return this; }
    order(column, o) { this.q.order.push({ column, ascending: !o || o.ascending !== false }); return this; }
    limit(n) { this.q.limit = n; return this; }
    range(a, b) { this.q.offset = a; this.q.limit = b - a + 1; return this; }
    maybeSingle() { this.one = "maybe"; return this; }
    single() { this.one = "one"; return this; }
    async run() {
      if (!csrf && this.q.table !== "aop_public_glance") await me();
      const read = this.q.op === "select", k = read && this.q.table === "aop_dashboard_docs" ? JSON.stringify([user && user.id, this.q]) : null, old = k && cache.get(k);
      const r = await post("/api/db", old ? { ...this.q, known: old.version } : this.q);
      if (r.status !== 200) return fail(say(r.body, "The server could not do this."), r.status);
      let data = r.body.data;
      if (r.body.same) data = JSON.parse(old.text); else if (k) cache.set(k, { version: r.body.version, text: JSON.stringify(data) });
      if (this.one && read) { if (data.length > 1) return fail("More than one row was found."); if (!data.length && this.one === "one") return fail("No row was found."); data = data[0] || null; }
      return { data: data === undefined ? null : data, error: null, status: 200 };
    }
    then(a, b) { return this.run().then(a, b); }
  }
  async function rpc(name) { await me(); const r = await post("/api/db", { op: "rpc", name }); return r.status === 200 ? { data: r.body.data, error: null } : fail(say(r.body, "The server could not do this.")); }
  window.supabase = { createClient: () => ({ auth, from: (t) => new Query(t), rpc }) };
  /* a way to the server page, for admins, in the menu */
  function mark() {
    const nav = document.getElementById("nav"); if (!nav || document.getElementById("navServer") || !user || !/admin/.test(user.role || "")) return;
    const a = document.createElement("a"); a.href = "/server"; a.id = "navServer"; a.innerHTML = '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="13" width="18" height="7" rx="2"/><path d="M7 7.5h.01M7 16.5h.01"/></svg><span>Server and data</span>';
    const adm = document.getElementById("navAdmin"); if (adm) adm.after(a); else nav.appendChild(a);
  }
  me().then(mark);
})();
