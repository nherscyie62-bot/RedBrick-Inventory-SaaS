import { createServer } from "node:http";
import { access, readFile } from "node:fs/promises";
import path from "node:path";
import sirv from "sirv";

const port = Number(process.env.PORT);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be a valid TCP port");
}
const root = path.join(import.meta.dirname, "dist/public");
await access(path.join(root, "index.html"));
const index = await readFile(path.join(root, "index.html"));
const staticFiles = sirv(root, {
  etag: true, gzip: true, brotli: true,
  setHeaders(res, pathname) {
    // Only fingerprinted build assets are immutable; HTML must pick up new builds.
    const asset = pathname.startsWith("/assets/");
    res.setHeader("Cache-Control", asset ? "public, max-age=31536000, immutable" : "no-cache");
  },
});
const server = createServer((req, res) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  const pathname = new URL(req.url || "/", "http://localhost").pathname;
  if (pathname === "/healthz") {
    res.setHeader("Content-Type", "application/json");
    res.end('{"status":"ok"}');
    return;
  }
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { Allow: "GET, HEAD" }); res.end(); return;
  }
  staticFiles(req, res, () => {
    // Real asset/API misses must not silently become successful HTML responses.
    if (!path.extname(pathname) && !pathname.startsWith("/api/") && req.headers.accept?.includes("text/html")) {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" });
      res.end(req.method === "HEAD" ? undefined : index);
    } else {
      res.writeHead(404); res.end("Not found");
    }
  });
});
server.listen(port, "0.0.0.0");
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
