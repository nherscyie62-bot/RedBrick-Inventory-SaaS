import assert from "node:assert/strict";
import { once } from "node:events";
import { after, before, test } from "node:test";
import express from "express";
import { moduleForApiRequest, requireModuleAccess, workflowLookups } from "../middlewares/moduleAccess";
import { effectivePermissions, hasModuleAccess, modulesForProfile, workspaceModules } from "./workspacePermissions";
import { CreateTenantInvitationBody, UpdateTenantMemberRoleBody } from "@workspace/api-zod";

test("legacy defaults, explicit empty grants, and owner protection are distinct", () => {
  assert.deepEqual(modulesForProfile("Workspace Member", ["products.view"]), workspaceModules);
  assert.deepEqual(modulesForProfile("Workspace Member", effectivePermissions("Workspace Member", [], [])), []);
  assert.deepEqual(modulesForProfile("Tenant Owner", effectivePermissions("Tenant Owner", [], [])), workspaceModules);
  assert.equal(hasModuleAccess("", [], "invoices"), false);
});

test("role changes retain module grants and cannot inject privileged permissions", () => {
  const saved = effectivePermissions("Workspace Member", [], ["invoices"]);
  const promoted = effectivePermissions("Workspace Admin", [...saved, "tax-audit.view"]);
  const demoted = effectivePermissions("Workspace Member", promoted);
  assert.deepEqual(modulesForProfile("Workspace Admin", promoted), ["invoices"]);
  assert.deepEqual(modulesForProfile("Workspace Member", demoted), ["invoices"]);
  assert.ok(promoted.includes("team.manage"));
  assert.ok(!demoted.includes("team.manage"));
  assert.ok(!promoted.includes("tax-audit.view"));
});

test("contracts reject unknown modules, excessive inputs and invented roles", () => {
  for (const moduleAccess of [["settings"], ["team.manage"], ["tax-audit"], Array(13).fill("invoices"), null, "invoices"]) {
    assert.equal(UpdateTenantMemberRoleBody.safeParse({ role: "Workspace Member", moduleAccess }).success, false);
    assert.equal(CreateTenantInvitationBody.safeParse({ email: "test@example.test", redirectUrl: "https://example.test/sign-up", moduleAccess }).success, false);
  }
  assert.equal(UpdateTenantMemberRoleBody.safeParse({ role: "Tenant Owner", moduleAccess: [] }).success, false);
  assert.equal(UpdateTenantMemberRoleBody.safeParse({ role: "Workspace Member", moduleAccess: [] }).success, true);
});

test("supporting lookups never allow mutation, extra paths, or private tax audits", () => {
  assert.equal(moduleForApiRequest("/module-lookups/invoices/products", "GET"), "invoices");
  for (const path of [
    "/module-lookups/invoices/products/anything",
    "/module-lookups/invoices/invoices",
    "/module-lookups/payments/invoices/00000000-0000-4000-8000-000000000001/tax-audit",
    "/module-lookups/unknown/customers", "/module-lookups/payments/warehouses",
    "/module-lookups/payments/../products",
  ]) assert.equal(moduleForApiRequest(path, "GET"), null, path);
  for (const method of ["POST", "PATCH", "DELETE"]) {
    assert.equal(moduleForApiRequest("/module-lookups/invoices/products", method), null);
  }
});

let server;
let base;
before(async () => {
  const app = express();
  // Test-only identity fixture. This is not mounted in the application.
  app.use((req, res, next) => {
    res.locals.identityRole = req.headers["x-test-role"] ?? "Workspace Member";
    res.locals.identityPermissions = effectivePermissions(res.locals.identityRole, [], (req.headers["x-test-modules"] ?? "").split(",").filter(Boolean));
    next();
  });
  app.use(requireModuleAccess);
  app.use((_req, res) => res.json({ reachedBusinessHandler: true }));
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => new Promise((resolve) => server.close(resolve)));

for (const module of workspaceModules) {
  const path = module === "payments" ? "/payments" : `/${module}/example`;
  for (const method of ["GET", "POST", "PATCH", "DELETE"]) {
    test(`HTTP ${method} ${module}: allowed grant reaches handler; missing grant gets 403`, async () => {
      const allowed = await fetch(`${base}${path}`, { method, headers: { "x-test-modules": module } });
      assert.equal(allowed.status, 200);
      const denied = await fetch(`${base}${path}`, { method });
      assert.equal(denied.status, 403);
      assert.equal((await denied.json()).code, "MODULE_ACCESS_DENIED");
    });
  }
}

test("HTTP disallowed direct API does not become allowed through workflow lookups", async () => {
  const headers = { "x-test-modules": "invoices" };
  assert.equal((await fetch(`${base}/customers`, { headers })).status, 403);
  assert.equal((await fetch(`${base}/module-lookups/invoices/customers`, { headers })).status, 200);
  assert.equal((await fetch(`${base}/module-lookups/invoices/customers`, { method: "POST", headers })).status, 403);
  assert.equal((await fetch(`${base}/module-lookups/payments/invoices`, { headers })).status, 403);
  assert.equal((await fetch(`${base}/customer-statements`, { headers })).status, 403);
});

test("HTTP every defined lookup requires its parent module, and unknown routes fail closed", async () => {
  for (const [module, resources] of Object.entries(workflowLookups)) {
    for (const resource of resources) {
      const path = `${base}/module-lookups/${module}/${resource}`;
      assert.equal((await fetch(path, { headers: { "x-test-modules": module } })).status, 200);
      assert.equal((await fetch(path)).status, 403);
    }
  }
  assert.equal((await fetch(`${base}/unknown-module`)).status, 403);
  assert.equal((await fetch(`${base}/storage/uploads/request-url`, { method: "POST" })).status, 403);
  assert.equal((await fetch(`${base}/tenant/context`)).status, 200);
});
