import assert from "node:assert/strict";
import { once } from "node:events";
import { after, before, mock, test } from "node:test";
import express from "express";
import { effectivePermissions, modulesForProfile } from "./workspacePermissions";
import { apiErrorHandler } from "./apiErrorHandler";
import { requireModuleAccess } from "../middlewares/moduleAccess";

// A disconnected pool and in-memory transaction adapter: no real credentials,
// Clerk requests, production identity bypass, or business database mutations.
process.env.DATABASE_URL = "postgresql://test:test@127.0.0.1:1/test";
process.env.CLERK_SECRET_KEY = "sk_test_fixture_not_a_real_credential";
process.env.CLERK_PUBLISHABLE_KEY = `pk_test_${Buffer.from("clerk.qa.example$").toString("base64")}`;
const { db, pool, profilesTable, tenantMembershipsTable, auditLogsTable } = await import("@workspace/db");
const { resolveProfile } = await import("../middlewares/auth");
const { default: tenantRouter } = await import("../routes/tenant");
const { default: moduleLookupsRouter } = await import("../routes/moduleLookups");
const { default: invoicesRouter } = await import("../routes/invoices");
const { getClerkClient } = await import("./clerk");
const id = "00000000-0000-4000-8000-000000000002";
const ownerId = "00000000-0000-4000-8000-000000000001";
let state;
let transactions = 0;
let server;
let base;
let failTransaction = false;

function reset() {
  state = {
    profile: { id, authProviderId: "user_fixture", name: "Fixture Member", email: "member@example.test",
      role: "Workspace Member", permissions: effectivePermissions("Workspace Member", [], ["invoices"]) },
    membership: { id: ownerId, accessStatus: "active" },
    audits: [],
  };
}
function row(fields) {
  const values = { ...state.profile, profileId: id, accessStatus: state.membership.accessStatus };
  return fields ? Object.fromEntries(Object.keys(fields).map((key) => [key, values[key]])) : { ...values };
}
function adapter() {
  let authReads = 0;
  const tx = {
    select(fields) {
      let table;
      const query = {
        from(value) { table = value; return query; },
        innerJoin() { return query; }, leftJoin() { return query; }, where() { return query; }, limit() { return query; },
        orderBy() { return query; }, for() { return query; },
        then(resolve) {
          if (table === tenantMembershipsTable) return Promise.resolve(resolve([{ ...state.membership }]));
          if (table !== profilesTable) return Promise.resolve(resolve([]));
          if (fields?.profileId && !state.profile.authProviderId && authReads++ === 0) return Promise.resolve(resolve([]));
          return Promise.resolve(resolve([row(fields)]));
        },
      };
      return query;
    },
    update(table) {
      return { set(values) { return { where() {
        Object.assign(table === profilesTable ? state.profile : state.membership, values);
        const output = Promise.resolve([row()]);
        output.returning = (fields) => Promise.resolve([row(fields)]);
        return output;
      } }; } };
    },
    insert(table) {
      return { values(value) {
        if (table === auditLogsTable) state.audits.push(value);
        return Promise.resolve();
      } };
    },
  };
  return tx;
}

before(async () => {
  reset();
  mock.method(getClerkClient().invitations, "createInvitation", async () => ({ id: "inv_fixture" }));
  mock.method(db, "transaction", async (fn) => {
    transactions++;
    if (failTransaction) throw new Error("private connection detail");
    return fn(adapter());
  });
  mock.method(db, "select", (fields) => adapter().select(fields));
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    res.locals.identityRole = req.headers["x-test-role"] ?? "Tenant Owner";
    res.locals.identityPermissions = effectivePermissions(res.locals.identityRole, [], (req.headers["x-test-modules"] ?? "").split(",").filter(Boolean));
    res.locals.profileId = ownerId;
    req.log = { error() {}, warn() {} };
    next();
  });
  app.use(requireModuleAccess);
  app.use(moduleLookupsRouter);
  app.use(invoicesRouter);
  app.use(tenantRouter);
  app.use(apiErrorHandler);
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  mock.restoreAll();
  await new Promise((resolve) => server.close(resolve));
  await pool.end();
});
const patch = (body, role = "Tenant Owner") => fetch(`${base}/tenant/members/${id}/role`, {
  method: "PATCH", headers: { "Content-Type": "application/json", "x-test-role": role }, body: JSON.stringify(body),
});
const signIn = () => resolveProfile({ id: "user_fixture", firstName: "Fixture", lastName: "Member" }, "member@example.test", false, false);

test("HTTP role and module edits persist through subsequent sign-in; audit records before/after", async () => {
  reset();
  const response = await patch({ role: "Workspace Admin", moduleAccess: ["payments"] });
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).moduleAccess, ["payments"]);
  const profile = await signIn();
  assert.equal(profile.role, "Workspace Admin");
  assert.deepEqual(modulesForProfile(profile.role, profile.permissions), ["payments"]);
  assert.deepEqual(state.audits[0].beforeValue.moduleAccess, ["invoices"]);
  assert.deepEqual(state.audits[0].afterValue.moduleAccess, ["payments"]);
  assert.equal(state.audits[0].actorId, ownerId);

  assert.equal((await patch({ role: "Workspace Member" })).status, 200);
  assert.deepEqual(modulesForProfile((await signIn()).role, state.profile.permissions), ["payments"]);
  assert.ok(!(await signIn()).permissions.includes("team.manage"));
});

test("module-only edits, empty grants and owner roster return saved access", async () => {
  reset();
  assert.equal((await patch({ role: "Workspace Member", moduleAccess: [] })).status, 200);
  assert.equal(state.audits[0].action, "workspace_member.modules_changed");
  assert.deepEqual(modulesForProfile((await signIn()).role, state.profile.permissions), []);
  const roster = await fetch(`${base}/tenant/members`);
  assert.deepEqual((await roster.json())[0].moduleAccess, []);
});

test("pending invitations keep grants when linking a verified identity and becoming active", async () => {
  reset();
  state.profile.authProviderId = null;
  state.membership.accessStatus = "pending";
  assert.equal((await patch({ role: "Workspace Member", moduleAccess: ["inventory"] })).status, 200);
  const profile = await signIn();
  assert.deepEqual(modulesForProfile(profile.role, profile.permissions), ["inventory"]);
  assert.equal(state.membership.accessStatus, "active");
  assert.equal(state.profile.authProviderId, "user_fixture");
});

test("revoked membership remains blocked despite saved modules", async () => {
  reset();
  state.membership.accessStatus = "revoked";
  assert.equal(await signIn(), null);
  state.profile.authProviderId = null;
  assert.equal(await signIn(), null);
  assert.equal(state.membership.accessStatus, "revoked");
});

test("Admin and Member cannot edit grants; invalid inputs never start a transaction", async () => {
  reset();
  const count = transactions;
  for (const role of ["Workspace Admin", "Workspace Member"]) {
    assert.equal((await patch({ role: "Workspace Admin", moduleAccess: ["reports"] }, role)).status, 403);
    assert.equal((await fetch(`${base}/tenant/members`, { headers: { "x-test-role": role } })).status, 403);
  }
  for (const body of [
    { role: "Workspace Member", moduleAccess: ["settings"] },
    { role: "Workspace Member", moduleAccess: ["invoices", "invoices"] },
    { role: "Tenant Owner", moduleAccess: [] },
  ]) assert.equal((await patch(body)).status, 400);
  assert.equal(transactions, count);
  assert.equal(state.audits.length, 0);
});

test("owner role and grants cannot be modified through the member endpoint", async () => {
  reset();
  state.profile.role = "Tenant Owner";
  assert.equal((await patch({ role: "Workspace Member", moduleAccess: [] })).status, 409);
  assert.equal(state.profile.role, "Tenant Owner");
  assert.equal(state.audits.length, 0);
});

test("real workflow lookup router forwards only approved read-only datasets", async () => {
  reset();
  const headers = { "x-test-role": "Workspace Member", "x-test-modules": "invoices,payments,writeoffs" };
  for (const route of [
    "/module-lookups/invoices/customers", "/module-lookups/invoices/products",
    "/module-lookups/invoices/warehouses", "/module-lookups/payments/invoices",
    "/module-lookups/writeoffs/balances",
  ]) {
    const response = await fetch(`${base}${route}`, { headers });
    assert.equal(response.status, 200, route);
    const rows = await response.json();
    assert.ok(Array.isArray(rows));
  }
  const response = await fetch(`${base}/module-lookups/payments/invoices/${id}`, { headers });
  assert.equal(response.status, 404);
  assert.equal((await fetch(`${base}/products`, { headers })).status, 403);
  assert.equal((await fetch(`${base}/module-lookups/invoices/products`, { method: "POST", headers })).status, 403);
  assert.equal((await fetch(`${base}/invoices/${id}/tax-audit`, { headers })).status, 403);
});

test("database failures produce a safe API error and no successful access change", async () => {
  reset();
  failTransaction = true;
  try {
    const response = await patch({ role: "Workspace Member", moduleAccess: ["reports"] });
    assert.equal(response.status, 500);
    const body = await response.json();
    assert.match(body.error, /temporarily unavailable/);
    assert.ok(!JSON.stringify(body).includes("private connection"));
    assert.equal(state.audits.length, 0);
    assert.deepEqual(modulesForProfile(state.profile.role, state.profile.permissions), ["invoices"]);
  } finally { failTransaction = false; }
});

test("owner invitations store selected modules and retain them when the invitation is accepted", async () => {
  reset();
  state.profile.authProviderId = null;
  state.membership.accessStatus = "revoked";
  const response = await fetch(`${base}/tenant/invitations`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "member@example.test", redirectUrl: `${base}/sign-up`,
      role: "Workspace Admin", moduleAccess: ["inventory", "invoices"] }),
  });
  assert.equal(response.status, 201);
  assert.equal((await response.json()).status, "pending");
  assert.equal(state.membership.accessStatus, "pending");
  assert.deepEqual(modulesForProfile(state.profile.role, state.profile.permissions), ["inventory", "invoices"]);
  assert.equal(state.audits[0].action, "workspace_member.access_granted");
  assert.deepEqual(modulesForProfile((await signIn()).role, state.profile.permissions), ["inventory", "invoices"]);
});

test("inviting an already pending teammate cannot overwrite their role or modules", async () => {
  reset();
  state.profile.authProviderId = null;
  state.membership.accessStatus = "pending";
  const response = await fetch(`${base}/tenant/invitations`, {
    method: "POST", headers: { "Content-Type": "application/json", "x-test-role": "Workspace Admin", "x-test-modules": "reports" },
    body: JSON.stringify({ email: "member@example.test", redirectUrl: `${base}/sign-up`, role: "Workspace Member" }),
  });
  assert.equal(response.status, 409);
  assert.deepEqual(modulesForProfile(state.profile.role, state.profile.permissions), ["invoices"]);
  assert.equal(state.audits.length, 0);
});

test("Admin invitations cannot customize modules, and defaults never exceed the inviter's grants", async () => {
  reset();
  state.membership.accessStatus = "revoked";
  state.profile.authProviderId = null;
  const invite = (moduleAccess) => fetch(`${base}/tenant/invitations`, {
    method: "POST", headers: { "Content-Type": "application/json", "x-test-role": "Workspace Admin", "x-test-modules": "payments" },
    body: JSON.stringify({ email: "member@example.test", redirectUrl: `${base}/sign-up`, role: "Workspace Member",
      ...(moduleAccess === undefined ? {} : { moduleAccess }) }),
  });
  assert.equal((await invite(["reports"])).status, 403);
  assert.equal((await invite(undefined)).status, 201);
  assert.deepEqual(modulesForProfile(state.profile.role, state.profile.permissions), ["payments"]);
});
