import assert from "node:assert/strict";
import test from "node:test";
import { accessErrorStatus, workspaceAccessProblem } from "./workspace-access.ts";

test("a signed-in but uninvited account gets an invitation explanation", () => {
  assert.match(workspaceAccessProblem({ status: 403 }).description, /owner to invite/);
  assert.match(workspaceAccessProblem({ status: 403 }).description, /MALO_OWNER_EMAIL/);
});

test("expired sessions and unverified emails get distinct access guidance", () => {
  assert.match(workspaceAccessProblem({ status: 401 }).title, /session/);
  assert.match(workspaceAccessProblem({ status: 403, data: { error: "A verified email address is required" } }).title, /Verify/);
});

test("service failures never masquerade as an invitation denial or expose raw errors", () => {
  assert.match(workspaceAccessProblem({ status: 500, message: "private database query" }).title, /connect/);
  assert.ok(!JSON.stringify(workspaceAccessProblem({ status: 503, message: "private database query" })).includes("private database query"));
  assert.equal(accessErrorStatus(new TypeError("network failed")), undefined);
});
