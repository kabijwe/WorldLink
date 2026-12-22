import { createServer as createHttpServer } from "node:http";
import { loadConfig } from "./config.js";

export function createAppServer() {
  return createHttpServer((request, response) => {
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Cache-Control", "no-store");

    if (request.url === "/healthz") {
      if (request.method !== "GET" && request.method !== "HEAD") {
        response.writeHead(405, { Allow: "GET, HEAD" });
        response.end();
        return;
      }

      const body = JSON.stringify({
        status: "ok",
        service: "worldlink-office-server",
        scope: "process-liveness"
      });

      response.writeHead(200, {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Length": Buffer.byteLength(body)
      });
      response.end(request.method === "HEAD" ? undefined : body);
      return;
    }

    response.writeHead(404, { "Content-Type": "application/json; charset=utf-8" });
    response.end(JSON.stringify({ error: "not_found" }));
  });
}

if (import.meta.url === new URL(process.argv[1], "file:").href) {
  const config = loadConfig();
  const server = createAppServer();

  server.listen(config.port, config.host, () => {
    process.stdout.write(
      `WorldLink office server listening on http://${config.host}:${config.port}\n`
    );
  });

  const shutdown = (signal) => {
    process.stdout.write(`Received ${signal}; shutting down.\n`);
    server.close((error) => {
      if (error) {
        process.stderr.write(`${error.message}\n`);
        process.exitCode = 1;
      }
    });
  };

  process.once("SIGINT", () => shutdown("SIGINT"));
  process.once("SIGTERM", () => shutdown("SIGTERM"));
}
