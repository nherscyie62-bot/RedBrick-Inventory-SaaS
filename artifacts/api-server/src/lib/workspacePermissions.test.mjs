import assert from "node:assert/strict";
import test from "node:test";
import {
  canAssignWorkspaceRole,
  canChangeWorkspaceMemberRole,
  canInviteWorkspaceAccount,
  canManageWorkspaceSettings,
  canManageWorkspaceTeam,
  canViewTaxAudit,
  normalizeWorkspaceRole,
  permissionsForWorkspaceRole,
} from "./workspacePermissions";

test("owner, admin, and member permissions preserve the requested boundaries", () => {
  assert.equal(canManageWorkspaceSettings("Tenant Owner"), true);
  assert.equal(canManageWorkspaceSettings("Workspace Admin"), true);
  assert.equal(canManageWorkspaceSettings("Workspace Member"), false);
  assert.equal(canManageWorkspaceTeam("Tenant Owner"), true);
  assert.equal(canManageWorkspaceTeam("Workspace Admin"), true);
  assert.equal(canManageWorkspaceTeam("Workspace Member"), false);
  assert.equal(canViewTaxAudit("Tenant Owner"), true);
  assert.equal(canViewTaxAudit("Workspace Admin"), false);
  assert.equal(canViewTaxAudit("Workspace Member"), false);
  assert.ok(permissionsForWorkspaceRole("Workspace Admin").includes("settings.manage"));
  assert.ok(permissionsForWorkspaceRole("Workspace Admin").includes("team.manage"));
  assert.ok(!permissionsForWorkspaceRole("Workspace Admin").includes("tax-audit.view"));
  assert.ok(!permissionsForWorkspaceRole("Workspace Member").includes("settings.manage"));
  assert.ok(!permissionsForWorkspaceRole("Workspace Member").includes("team.manage"));
});

test("only owners can grant Admin, while Admins may add Members", () => {
  assert.equal(canAssignWorkspaceRole("Tenant Owner", "Workspace Admin"), true);
  assert.equal(canAssignWorkspaceRole("Tenant Owner", "Workspace Member"), true);
  assert.equal(canAssignWorkspaceRole("Workspace Admin", "Workspace Member"), true);
  assert.equal(canAssignWorkspaceRole("Workspace Admin", "Workspace Admin"), false);
  assert.equal(canAssignWorkspaceRole("Workspace Member", "Workspace Member"), false);
  assert.equal(canAssignWorkspaceRole("Tenant Owner", "Tenant Owner"), false);
});

test("only the owner can change existing members to an assignable role", () => {
  assert.equal(canChangeWorkspaceMemberRole("Tenant Owner", "Workspace Admin"), true);
  assert.equal(canChangeWorkspaceMemberRole("Tenant Owner", "Workspace Member"), true);
  assert.equal(canChangeWorkspaceMemberRole("Tenant Owner", "Tenant Owner"), false);
  assert.equal(canChangeWorkspaceMemberRole("Workspace Admin", "Workspace Member"), false);
  assert.equal(canChangeWorkspaceMemberRole("Workspace Member", "Workspace Admin"), false);
});

test("invitation policy blocks self-invites and role escalation", () => {
  assert.equal(
    canInviteWorkspaceAccount(
      "Tenant Owner",
      "Workspace Admin",
      "owner@example.test",
      "admin@example.test",
    ),
    true,
  );
  assert.equal(
    canInviteWorkspaceAccount(
      "Workspace Admin",
      "Workspace Member",
      "admin@example.test",
      "member@example.test",
    ),
    true,
  );
  assert.equal(
    canInviteWorkspaceAccount(
      "Workspace Admin",
      "Workspace Admin",
      "admin@example.test",
      "other@example.test",
    ),
    false,
  );
  assert.equal(
    canInviteWorkspaceAccount(
      "Tenant Owner",
      "Workspace Admin",
      "OWNER@example.test ",
      " owner@example.test",
    ),
    false,
  );
});

test("unknown and legacy role labels resolve to the safe Member role", () => {
  assert.equal(normalizeWorkspaceRole("Tenant Admin"), "Workspace Member");
  assert.equal(normalizeWorkspaceRole("Clerk Admin"), "Workspace Member");
});
