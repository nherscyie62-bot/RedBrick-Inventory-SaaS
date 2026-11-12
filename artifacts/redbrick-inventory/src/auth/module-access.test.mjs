import assert from "node:assert/strict";
import test from "node:test";
import { canOpenPage, canUseModule, moduleForPage, moduleOptions } from "./module-access.ts";

const member = { role: "Workspace Member", moduleAccess: ["invoices"], permissions: ["settings.manage"] };
test("all twelve modules map to their real page, including legacy route spellings", () => {
  assert.equal(moduleOptions.length, 12);
  assert.equal(new Set(moduleOptions.map((module) => module.key)).size, 12);
  for (const module of moduleOptions) assert.equal(moduleForPage(`${module.href}?customerId=test`), module.key);
  assert.equal(moduleForPage("/workspace"), "dashboard");
  assert.equal(moduleForPage("/promotions"), "promotions");
});
test("navigation, shortcuts and direct-page policy use explicit module access", () => {
  assert.equal(canUseModule(member, "invoices"), true);
  assert.equal(canOpenPage(member, "/invoices"), true);
  assert.equal(canOpenPage(member, "/products"), false);
  assert.equal(canOpenPage(member, "/settings"), false);
  assert.equal(canOpenPage(undefined, "/invoices"), false);
  assert.equal(canOpenPage(member, "/invented"), false);
  assert.deepEqual(moduleOptions.filter((module) => canOpenPage(member, module.href)).map((module) => module.key), ["invoices"]);
});
test("no-module accounts and protected roles remain distinct", () => {
  assert.equal(canOpenPage({ ...member, moduleAccess: [] }, "/workspace"), false);
  assert.equal(canOpenPage({ ...member, role: "Workspace Admin", moduleAccess: [] }, "/settings"), true);
  for (const module of moduleOptions) assert.equal(canUseModule({ ...member, role: "Tenant Owner", moduleAccess: [] }, module.key), true);
});
