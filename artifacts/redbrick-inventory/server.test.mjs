import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { once } from "node:events";

test("production server provides assets, SPA fallback, health, and real 404s", async () => {
  const probe = createServer().listen(0, "127.0.0.1");
  await once(probe, "listening");
  const port = probe.address().port;
  await new Promise((resolve) => probe.close(resolve));
  const child = spawn(process.execPath, ["server.mjs"], {
    cwd: import.meta.dirname, env: { ...process.env, PORT: String(port) }, stdio: "ignore",
  });
  const base = `http://127.0.0.1:${port}`;
  try {
    let ready = false;
    for (let i = 0; i < 60; i++) {
      if (child.exitCode !== null) throw new Error("Production server exited unexpectedly");
      try { if ((await fetch(`${base}/healthz`)).ok) { ready = true; break; } } catch {}
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.ok(ready, "Server became ready");
    const home = await fetch(base);
    assert.equal(home.status, 200);
    const html = await home.text();
    assert.match(html, /MALO FOOD INDUSTRIES/);
    assert.match(html, /Preparing your workspace/);
    assert.match(html, /role="status"/);
    assert.match(html, /prefers-reduced-motion/);
    assert.equal(home.headers.get("cache-control"), "no-cache");
    const asset = html.match(/src="([^"]*\/assets\/[^"]+\.js)"/)?.[1];
    assert.ok(asset, "Built HTML points to the application bundle");
    const raw = await fetch(`${base}${asset}`, { headers: { "Accept-Encoding": "identity" } });
    assert.equal(raw.status, 200);
    assert.equal(raw.headers.get("content-encoding"), null);
    const originalBytes = (await raw.arrayBuffer()).byteLength;
    for (const encoding of ["br", "gzip"]) {
      const compressed = await fetch(`${base}${asset}`, { headers: { "Accept-Encoding": encoding } });
      assert.equal(compressed.status, 200);
      assert.equal(compressed.headers.get("content-encoding"), encoding);
      assert.match(compressed.headers.get("cache-control"), /max-age=31536000, immutable/);
      assert.ok(Number(compressed.headers.get("content-length")) < originalBytes);
      assert.equal((await compressed.arrayBuffer()).byteLength, originalBytes);
    }
    const route = await fetch(`${base}/invoices`, { headers: { Accept: "text/html" } });
    assert.equal(route.status, 200);
    assert.match(await route.text(), /<div id="root">/);
    assert.equal((await fetch(`${base}/assets/missing.js`)).status, 404);
    assert.equal((await fetch(`${base}/api/invoices`, { headers: { Accept: "text/html" } })).status, 404);
    const icon = await fetch(`${base}/favicon.svg`);
    assert.equal(icon.status, 200);
    assert.equal(icon.headers.get("x-content-type-options"), "nosniff");
    assert.equal((await fetch(base, { method: "POST" })).status, 405);
    assert.equal((await fetch(base, { method: "HEAD" })).status, 200);
  } finally {
    child.kill("SIGTERM");
    if (child.exitCode === null) await once(child, "exit");
  }
});
