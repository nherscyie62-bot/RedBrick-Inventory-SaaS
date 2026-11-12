import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { once } from "node:events";

describe("isolated API HTTP boundaries", () => {
  let child;
  let base;

  before(async () => {
    const probe = createServer().listen(0, "127.0.0.1");
    await once(probe, "listening");
    const port = probe.address().port;
    await new Promise((resolve) => probe.close(resolve));
    base = `http://127.0.0.1:${port}`;
    child = spawn(process.execPath, ["dist/index.mjs"], {
      cwd: import.meta.dirname,
      // No real credentials, sessions or business database are inherited.
      // These syntactically valid Clerk fixtures cannot authenticate anyone.
      env: {
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        NODE_ENV: "production",
        PORT: String(port),
        DATABASE_URL: "postgresql://qa:qa@127.0.0.1:1/qa",
        MALO_OWNER_EMAIL: "owner@example.invalid",
        CORS_ORIGINS: "https://qa.frontend.example",
        CLERK_PUBLISHABLE_KEY: `pk_test_${Buffer.from("clerk.qa.example$").toString("base64")}`,
        CLERK_SECRET_KEY: "sk_test_qa_fixture_not_a_real_credential",
      },
      stdio: "ignore",
    });
    for (let attempt = 0; attempt < 60; attempt++) {
      if (child.exitCode !== null) throw new Error("Isolated API exited before becoming ready");
      try {
        if ((await fetch(`${base}/api/healthz`, { signal: AbortSignal.timeout(1000) })).ok) return;
      } catch {
        // Poll only while the newly spawned process is starting.
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error("Isolated API did not become ready");
  }, { timeout: 10000 });

  after(async () => {
    if (child && child.exitCode === null) {
      child.kill("SIGTERM");
      await once(child, "exit");
    }
  });

  test("public liveness endpoint responds without a database connection", async () => {
    const response = await fetch(`${base}/api/healthz`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: "ok" });
  });

  for (const route of [
    "/customers", "/products", "/inventory/balances", "/invoices",
    "/payments", "/credit-notes", "/invoices/qa/tax-audit",
    "/tenant/context", "/tenant/members", "/tenant/team",
  ]) {
    test(`anonymous GET ${route} is denied before accessing business data`, async () => {
      const response = await fetch(`${base}/api${route}`);
      assert.equal(response.status, 401);
      assert.deepEqual(await response.json(), { error: "Unauthorized" });
    });
  }

  for (const route of [
    "/invoices", "/payments", "/credit-notes", "/inventory/movements", "/returns", "/writeoffs", "/tenant/invitations",
  ]) {
    test(`anonymous POST ${route} cannot mutate records`, async () => {
      const response = await fetch(`${base}/api${route}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      assert.equal(response.status, 401);
      assert.deepEqual(await response.json(), { error: "Unauthorized" });
    });
  }

  test("anonymous PATCH /tenant/members/:profileId/role cannot change access", async () => {
    const response = await fetch(`${base}/api/tenant/members/00000000-0000-4000-8000-000000000001/role`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: "Workspace Admin" }),
    });
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), { error: "Unauthorized" });
  });

  for (const route of ["/tenant/members/00000000-0000-0000-0000-000000000001", "/tenant/invitations/inv_test"]) {
    test(`anonymous DELETE ${route} cannot change workspace access`, async () => {
      const response = await fetch(`${base}/api${route}`, { method: "DELETE" });
      assert.equal(response.status, 401);
      assert.deepEqual(await response.json(), { error: "Unauthorized" });
    });
  }

  test("allowed frontend receives explicit credentialed CORS headers", async () => {
    const response = await fetch(`${base}/api/healthz`, {
      headers: { Origin: "https://qa.frontend.example" },
    });
    assert.equal(response.headers.get("access-control-allow-origin"), "https://qa.frontend.example");
    assert.equal(response.headers.get("access-control-allow-credentials"), "true");
  });

  test("an unlisted frontend does not receive CORS access", async () => {
    const response = await fetch(`${base}/api/healthz`, {
      headers: { Origin: "https://untrusted.example" },
    });
    assert.equal(response.headers.get("access-control-allow-origin"), null);
  });

  test("allowed authorization preflight succeeds without an authenticated session", async () => {
    const response = await fetch(`${base}/api/invoices`, {
      method: "OPTIONS",
      headers: {
        Origin: "https://qa.frontend.example",
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "authorization,content-type",
      },
    });
    assert.equal(response.status, 204);
    assert.equal(response.headers.get("access-control-allow-origin"), "https://qa.frontend.example");
  });

  test("malformed JSON returns a structured JSON error, not an HTML document", async () => {
    const response = await fetch(`${base}/api/invoices`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: '{"broken":',
    });
    assert.equal(response.status, 400);
    assert.match(response.headers.get("content-type") ?? "", /application\/json/);
    const body = await response.json();
    assert.equal(typeof body.error, "string");
    assert.ok(body.error.length > 0);
  });

  test("oversized JSON retains HTTP 413 with a structured error", async () => {
    const response = await fetch(`${base}/api/invoices`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ notes: "x".repeat(110_000) }),
    });
    assert.equal(response.status, 413);
    assert.match(response.headers.get("content-type") ?? "", /application\/json/);
    assert.equal((await response.json()).error, "Request body is too large");
    assert.equal((await fetch(`${base}/api/healthz`)).status, 200);
  });
});
