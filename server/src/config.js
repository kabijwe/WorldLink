const DEFAULT_PORT = 8080;

function parsePort(value) {
  if (value === undefined || value === "") return DEFAULT_PORT;
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be an integer between 1 and 65535.");
  }
  return port;
}

export function loadConfig(env = process.env) {
  const environment = env.NODE_ENV?.trim() || "development";
  return Object.freeze({
    host: env.HOST?.trim() || "127.0.0.1",
    port: parsePort(env.PORT),
    environment,
    tlsCert: env.TLS_CERT?.trim() || "",
    tlsKey: env.TLS_KEY?.trim() || "",
    lanHost: env.LAN_HOST?.trim() || "0.0.0.0",
    lanPort: env.LAN_PORT ? parsePort(env.LAN_PORT) : 8443,
    cookieSecure: env.COOKIE_SECURE === "true" || (env.COOKIE_SECURE !== "false" && environment === "production")
  });
}
