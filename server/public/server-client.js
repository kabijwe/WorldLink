// Stands in for supabase-js when the dashboard is served by the office server.
// Implements only the calls aop-dashboard.html makes.
(() => {
  let csrf = "";
  const api = async (path, method = "GET", body) => {
    try {
      const res = await fetch(path, {
        method, credentials: "same-origin",
        headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(csrf ? { "X-CSRF-Token": csrf } : {}) },
        body: body ? JSON.stringify(body) : undefined
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) return { data, error: null };
      const known = { invalid_credentials: "Invalid login credentials", too_many_attempts: "Too many attempts. Wait 15 minutes.", forbidden: "Your access level can't do this" };
      return { data: null, error: { message: known[data.error] || data.message || data.error || `Request failed (${res.status})` } };
    } catch {
      return { data: null, error: { message: "Could not reach the server" } };
    }
  };
  const asUser = (user) => ({ id: user.id, email: user.email });
  const docPath = (col, id) => `/api/aop/docs/${encodeURIComponent(col)}/${encodeURIComponent(id)}`;

  async function run({ table, action, payload, filters, range }) {
    if (table === "aop_dashboard_docs") {
      if (action === "upsert") return api(docPath(payload.col, payload.id), "PUT", { data: payload.data });
      if (action === "delete") return api(docPath(filters.col, filters.id), "DELETE");
      const [from, to] = range || [0, 999];
      const result = await api(`/api/aop/docs?limit=${to - from + 1}&offset=${from}`);
      return result.error ? result : { data: result.data.docs, error: null };
    }
    if (table === "aop_public_glance") {
      if (action === "upsert") return api("/api/aop/public-glance", "PUT", { data: payload.data });
      const result = await api("/api/aop/public-glance");
      return result.error ? result : { data: result.data.glance, error: null };
    }
    if (table === "aop_dashboard_members") {
      if (action === "upsert") return api("/api/aop/members", "PUT", payload);
      if (action === "update") return api("/api/aop/members", "PUT", { ...payload, email: filters.email });
      if (action === "delete") return api(`/api/aop/members?email=${encodeURIComponent(filters.email)}`, "DELETE");
      const result = await api("/api/aop/members");
      return result.error ? result : { data: result.data.members, error: null };
    }
    return { data: null, error: { message: `${table} is not available on this server` } };
  }

  const from = (table) => {
    const query = { table, action: "select", filters: {} };
    const builder = {
      select: () => builder,
      order: () => builder,
      maybeSingle: () => builder,
      range: (a, b) => { query.range = [a, b]; return builder; },
      eq: (column, value) => { query.filters[column] = value; return builder; },
      upsert: (payload) => { query.action = "upsert"; query.payload = payload; return builder; },
      update: (payload) => { query.action = "update"; query.payload = payload; return builder; },
      delete: () => { query.action = "delete"; return builder; },
      then: (ok, fail) => run(query).then(ok, fail)
    };
    return builder;
  };

  const me = async () => {
    const { data } = await api("/api/auth/me");
    if (data) csrf = data.csrfToken;
    return data?.user || null;
  };

  window.supabase = {
    createClient: () => ({
      from,
      rpc: async () => {
        const user = await me();
        return { data: user?.role === "super_admin" ? "admin" : user?.role || null, error: null };
      },
      auth: {
        getSession: async () => {
          const user = await me();
          return { data: { session: user ? { user: asUser(user) } : null }, error: null };
        },
        signInWithPassword: async ({ email, password }) => {
          const { data, error } = await api("/api/auth/login", "POST", { email, password });
          if (error) return { data: { user: null }, error };
          csrf = data.csrfToken;
          return { data: { user: asUser(data.user) }, error: null };
        },
        signOut: async () => {
          const { error } = await api("/api/auth/logout", "POST", {});
          csrf = "";
          return { error };
        }
      }
    })
  };
})();
