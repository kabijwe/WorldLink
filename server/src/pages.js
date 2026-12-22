// Serves the existing dashboard from the repository, pointed at this server instead of Supabase.
// The files on disk are not modified, so the GitHub Pages copy keeps using Supabase.
import { readFile } from "node:fs/promises";

const SUPABASE_JS = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.min.js";
const FILES = {
  "/assets/worldlink-logo-blue.svg": ["../../assets/worldlink-logo-blue.svg", "image/svg+xml"],
  "/aop-dashboard.html": ["../../aop-dashboard.html", "text/html; charset=utf-8"],
  "/index.html": ["../../index.html", "text/html; charset=utf-8"],
  "/server-client.js": ["../public/server-client.js", "text/javascript; charset=utf-8"],
  "/assets/worldlink-logo.png": ["../../assets/worldlink-logo.png", "image/png"],
  "/assets/worldlink-logo-white.svg": ["../../assets/worldlink-logo-white.svg", "image/svg+xml"]
};
const POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://cdnjs.cloudflare.com https://cdn.jsdelivr.net",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdnjs.cloudflare.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "connect-src 'self' data: blob:",
  "frame-src 'self' blob: https://kabijwe.github.io",
  "frame-ancestors 'self'",
  "base-uri 'none'"
].join("; ");

export async function handlePage({ request, response, pathname }) {
  if (!Object.hasOwn(FILES, pathname) || !["GET", "HEAD"].includes(request.method)) return false;
  const [file, type] = FILES[pathname];
  let body = await readFile(new URL(file, import.meta.url));
  if (pathname === "/aop-dashboard.html") {
    const html = body.toString("utf8");
    if (!html.includes(SUPABASE_JS)) throw new Error("Dashboard changed: Supabase script address not found.");
    body = Buffer.from(html.replace(SUPABASE_JS, "/server-client.js"));
  }
  response.writeHead(200, {
    "Content-Type": type,
    "Content-Length": body.length,
    "Content-Security-Policy": POLICY,
    // "no-referrer" would make browsers send "Origin: null" on saves.
    "Referrer-Policy": "same-origin",
    "X-Frame-Options": "SAMEORIGIN"
  });
  response.end(request.method === "HEAD" ? undefined : body);
  return true;
}
