import test from "node:test";
import assert from "node:assert/strict";
import { inviteWorkspaceAccount, WorkspaceInvitationError } from "./workspaceInvitation";

const existingAccountError = { status: 422, errors: [{ code: "form_identifier_exists" }] };
const verifiedAccount = () => ({
  id: "user_existing",
  primaryEmailAddress: {
    emailAddress: "person@example.test",
    verification: { status: "verified" },
  },
});

function fixture(options = {}) {
  const calls = [];
  const deps = {
    isOwner: options.isOwner ?? true,
    email: "person@example.test",
    createInvitation: async () => {
      calls.push(["invite"]);
      if (options.createError) throw options.createError;
      return { id: "inv_created_here" };
    },
    findUsers: async (email) => {
      calls.push(["lookup", email]);
      if (options.lookupError) throw options.lookupError;
      return options.users ?? [verifiedAccount()];
    },
    saveProfile: async (authProviderId) => {
      calls.push(["save", authProviderId]);
      if (options.saveError) throw options.saveError;
      return "profile_added";
    },
    revokeInvitation: async (id) => {
      calls.push(["revoke", id]);
      if (options.revokeError) throw options.revokeError;
    },
    onRevokeFailure: () => calls.push(["cleanup-failed"]),
  };
  return { deps, calls };
}

const hasStatus = (status) => (error) =>
  error instanceof WorkspaceInvitationError && error.status === status;

test("non-owners cannot invite or add an existing Clerk account", async () => {
  const { deps, calls } = fixture({ isOwner: false, createError: existingAccountError });
  await assert.rejects(inviteWorkspaceAccount(deps), hasStatus(403));
  assert.deepEqual(calls, []);
});

test("new accounts retain invitation-only signup and an unlinked MALO profile", async () => {
  const { deps, calls } = fixture();
  assert.deepEqual(await inviteWorkspaceAccount(deps), {
    id: "inv_created_here", email: deps.email, status: "pending",
  });
  assert.deepEqual(calls, [["invite"], ["save", null]]);
});

test("existing verified primary accounts receive active workspace access without another signup", async () => {
  const { deps, calls } = fixture({ createError: existingAccountError });
  assert.deepEqual(await inviteWorkspaceAccount(deps), {
    id: "profile_added", email: deps.email, status: "active",
  });
  assert.deepEqual(calls, [["invite"], ["lookup", deps.email], ["save", "user_existing"]]);
});

test("verified primary email matching ignores casing and surrounding whitespace", async () => {
  const account = verifiedAccount();
  account.primaryEmailAddress.emailAddress = " PERSON@EXAMPLE.TEST ";
  const { deps } = fixture({ createError: existingAccountError, users: [account] });
  assert.equal((await inviteWorkspaceAccount(deps)).status, "active");
});

for (const [label, users] of [
  ["unverified email", [{ ...verifiedAccount(), primaryEmailAddress: {
    emailAddress: "person@example.test", verification: { status: "unverified" },
  } }]],
  ["missing verification", [{ ...verifiedAccount(), primaryEmailAddress: {
    emailAddress: "person@example.test", verification: null,
  } }]],
  ["secondary email only", [{ ...verifiedAccount(), primaryEmailAddress: {
    emailAddress: "other@example.test", verification: { status: "verified" },
  } }]],
  ["missing primary email", [{ ...verifiedAccount(), primaryEmailAddress: null }]],
  ["no matching account", []],
  ["ambiguous identities", [verifiedAccount(), { ...verifiedAccount(), id: "user_other" }]],
]) {
  test(`existing-account access is refused for ${label}`, async () => {
    const { deps, calls } = fixture({ createError: existingAccountError, users });
    await assert.rejects(inviteWorkspaceAccount(deps), hasStatus(409));
    assert.equal(calls.some(([operation]) => operation === "save"), false);
  });
}

for (const code of ["invitation_exists", "resource_already_exists"]) {
  test(`${code} does not authorize a user or overwrite an existing invitation`, async () => {
    const { deps, calls } = fixture({ createError: { status: 422, errors: [{ code }] } });
    await assert.rejects(inviteWorkspaceAccount(deps), hasStatus(409));
    assert.deepEqual(calls, [["invite"]]);
  });
}

test("Clerk outages never turn into workspace grants", async () => {
  const { deps, calls } = fixture({ createError: new Error("provider unavailable") });
  await assert.rejects(inviteWorkspaceAccount(deps), hasStatus(502));
  assert.deepEqual(calls, [["invite"]]);
});

test("a failed existing-account lookup never saves a profile", async () => {
  const { deps, calls } = fixture({ createError: existingAccountError, lookupError: new Error("lookup failed") });
  await assert.rejects(inviteWorkspaceAccount(deps), hasStatus(502));
  assert.equal(calls.some(([operation]) => operation === "save"), false);
});

test("database failure revokes only the new invitation created by this request", async () => {
  const { deps, calls } = fixture({ saveError: new Error("db offline") });
  await assert.rejects(inviteWorkspaceAccount(deps), hasStatus(503));
  assert.deepEqual(calls, [["invite"], ["save", null], ["revoke", "inv_created_here"]]);
});

test("database failure for an existing account never revokes or deletes its identity", async () => {
  const { deps, calls } = fixture({ createError: existingAccountError, saveError: new Error("db offline") });
  await assert.rejects(inviteWorkspaceAccount(deps), hasStatus(503));
  assert.equal(calls.some(([operation]) => operation === "revoke"), false);
});

test("failed compensation is reported without masking the failed access grant", async () => {
  const { deps, calls } = fixture({ saveError: new Error("db offline"), revokeError: new Error("provider offline") });
  await assert.rejects(inviteWorkspaceAccount(deps), hasStatus(503));
  assert.deepEqual(calls.at(-1), ["cleanup-failed"]);
});

test("concurrent access changes remain conflicts and revoke only this request's new invite", async () => {
  const { deps, calls } = fixture({ saveError: new WorkspaceInvitationError(409, "Access changed") });
  await assert.rejects(inviteWorkspaceAccount(deps), hasStatus(409));
  assert.deepEqual(calls.at(-1), ["revoke", "inv_created_here"]);
});
