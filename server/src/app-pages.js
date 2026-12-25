// Serves the same pages that GitHub Pages serves, pointed at this server instead of Supabase.
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { dirname, join, extname, sep, resolve } from "node:path";

const require = createRequire(import.meta.url);
const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const PUBLIC = fileURLToPath(new URL("../public/", import.meta.url));
const PAGES = new Set(["index.html", "admin.html", "admin-calculator.html", "data-entry.html", "aop-dashboard.html", "pp-sw.js", "robots.txt"]);
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".txt": "text/plain; charset=utf-8" };
const pkg = (name) => dirname(require.resolve(`${name}/package.json`));
export const VENDOR = {
  "xlsx.js": ["xlsx", "dist/xlsx.full.min.js"], "jspdf.js": ["jspdf", "dist/jspdf.umd.min.js"], "jszip.js": ["jszip", "dist/jszip.min.js"],
  "pptxgen.js": ["pptxgenjs", "dist/pptxgen.bundle.js"], "leaflet.js": ["leaflet", "dist/leaflet.js"], "leaflet.css": ["leaflet", "dist/leaflet.css"],
  ...Object.fromEntries(["layers.png", "layers-2x.png", "marker-icon.png", "marker-icon-2x.png", "marker-shadow.png"].map((f) => [`images/${f}`, ["leaflet", `dist/images/${f}`]]))
};
// [what to find, what to put]; every page is checked against these in the tests
export const REWRITES = [
  [/https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js@2[^'"]*/g, "/vendor/worldlink-db.js"],
  [/https:\/\/cdnjs\.cloudflare\.com\/ajax\/libs\/xlsx\/[\d.]+\/xlsx\.full\.min\.js/g, "/vendor/xlsx.js"],
  [/https:\/\/cdnjs\.cloudflare\.com\/ajax\/libs\/jspdf\/[\d.]+\/jspdf\.umd\.min\.js/g, "/vendor/jspdf.js"],
  [/https:\/\/cdnjs\.cloudflare\.com\/ajax\/libs\/jszip\/[\d.]+\/jszip\.min\.js/g, "/vendor/jszip.js"],
  [/https:\/\/cdnjs\.cloudflare\.com\/ajax\/libs\/leaflet\/[\d.]+\/leaflet\.min\.(js|css)/g, "/vendor/leaflet.$1"],
  [/https:\/\/cdn\.jsdelivr\.net\/npm\/pptxgenjs@[\d.]+\/dist\/pptxgen\.bundle\.js/g, "/vendor/pptxgen.js"],
  ["location.hostname.endsWith('github.io')||", "true||"],
  ["It runs on your Supabase project; set it up once using the steps in <b>supabase/FA-DAILY-EMAIL.md</b> in the GitHub repo.", "It runs on this server. The settings are in the server's .env file."],
  [" Run aop-dashboard-roles.sql in Supabase first.", ""]
];
export function rewritePage(html) { for (const [a, b] of REWRITES) html = html.replaceAll(a, b); return html; }

const CSP = "default-src 'self'; script-src 'self' 'unsafe-inline' blob:; worker-src 'self' blob:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: blob: https:; connect-src 'self' data: blob: https://nominatim.openstreetmap.org; frame-src 'self' blob: data:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'";
export async function findPage(pathname) {
  let p; try { p = decodeURIComponent(pathname); } catch { return null; }
  if (p.includes("\0") || p.includes("..") || p.includes("\\")) return null;
  p = p.replace(/^\/+/, "") || "index.html";
  let file = null;
  if (p === "server" || p === "server/") { file = join(PUBLIC, "server.html"); }
  else if (p === "vendor/worldlink-db.js") file = join(PUBLIC, "worldlink-db.js");
  else if (p === "vendor/server.js") file = join(PUBLIC, "server.js");
  else if (p.startsWith("vendor/")) { const v = Object.hasOwn(VENDOR, p.slice(7)) ? VENDOR[p.slice(7)] : null; if (v) file = join(pkg(v[0]), v[1]); }
  else if (PAGES.has(p)) file = join(ROOT, p);
  else if (/^assets\/[\w.-]+$/.test(p) && resolve(ROOT, p).startsWith(join(ROOT, "assets") + sep)) file = join(ROOT, p);
  if (!file) return null;
  let body; try { body = await readFile(file); } catch (e) { if (e.code === "ENOENT") return null; throw e; }
  const ext = extname(file), html = ext === ".html";
  if (html || p === "pp-sw.js") body = Buffer.from(rewritePage(body.toString("utf8")));
  return { body, type: TYPES[ext] || "application/octet-stream", csp: html ? CSP : null, cache: p.startsWith("vendor/") && !/worldlink-db|server\.js/.test(p) || p.startsWith("assets/") ? "public, max-age=86400" : "no-cache" };
}
