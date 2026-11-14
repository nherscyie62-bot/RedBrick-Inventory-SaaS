import assert from "node:assert/strict";
import { once } from "node:events";
import { after, before, mock, test } from "node:test";
import express from "express";
import { effectivePermissions } from "./workspacePermissions";
import { apiErrorHandler } from "./apiErrorHandler";
import { requireModuleAccess } from "../middlewares/moduleAccess";

// Isolated fake database; this suite never connects to development or production.
process.env.DATABASE_URL = "postgresql://test:test@127.0.0.1:1/test";
const {
  db, pool, auditLogsTable, creditNoteApplicationsTable, customerReturnsTable,
  invoiceLinesTable, invoiceTaxSnapshotsTable, invoicesTable, paymentAllocationsTable,
} = await import("@workspace/db");
const { default: invoicesRouter } = await import("../routes/invoices");

const id = "00000000-0000-4000-8000-000000000010";
const tenantId = "00000000-0000-4000-8000-000000000001";
let invoice;
let lines;
let taxSnapshot;
let references;
let auditRows;
let transactionCount;
let failAudit;
let server;
let base;

function reset({ status = "draft", reference = null } = {}) {
  invoice = {
    id, tenantId, number: "MALO-00001", status, customerId: tenantId,
    warehouseId: "00000000-0000-4000-8000-000000000002",
    issueDate: "2026-11-01", dueDate: "2026-11-30", subtotal: 25,
    discountAmount: 0, total: 25, notes: "Draft fixture",
  };
  lines = [{ productId: "00000000-0000-4000-8000-000000000003", quantity: 1, unitPrice: 25, lineTotal: 25 }];
  taxSnapshot = { invoiceId: id, breakdown: { inclusiveTotal: 25, vatAmount: 3.04 } };
  references = new Set(reference ? [reference] : []);
  auditRows = [];
  transactionCount = 0;
  failAudit = false;
}

function transactionAdapter() {
  const tx = {
    select() {
      let table;
      const query = {
        from(value) { table = value; return query; },
        where() { return query; },
        limit() { return query; },
        for() { return query; },
        then(resolve, reject) {
          const rows = table === invoicesTable ? (invoice ? [invoice] : [])
            : table === invoiceLinesTable ? lines
              : table === invoiceTaxSnapshotsTable ? (taxSnapshot ? [taxSnapshot] : [])
                : references.has(table) ? [{ id: "linked-record" }] : [];
          return Promise.resolve(rows).then(resolve, reject);
        },
      };
      return query;
    },
    delete(table) {
      return {
        where() {
          const applyDelete = () => {
            if (table === invoiceTaxSnapshotsTable) { taxSnapshot = null; return []; }
            if (table === invoicesTable && invoice) {
              const deleted = { id: invoice.id, number: invoice.number };
              invoice = null;
              lines = [];
              return [deleted];
            }
            return [];
          };
          return {
            returning: async () => applyDelete(),
            then: (resolve, reject) => Promise.resolve(applyDelete()).then(resolve, reject),
          };
        },
      };
    },
    insert(table) {
      return {
        values(value) {
          if (table === auditLogsTable) {
            if (failAudit) throw new Error("private audit database error");
            auditRows.push(value);
          }
          return Promise.resolve();
        },
      };
    },
  };
  return tx;
}

before(async () => {
  reset();
  mock.method(db, "transaction", async (fn) => {
    transactionCount += 1;
    const previous = { invoice, lines: [...lines], taxSnapshot, auditRows: [...auditRows] };
    try {
      return await fn(transactionAdapter());
    } catch (error) {
      invoice = previous.invoice;
      lines = previous.lines;
      taxSnapshot = previous.taxSnapshot;
      auditRows = previous.auditRows;
      throw error;
    }
  });
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    const role = req.header("x-test-role") ?? "Tenant Owner";
    const modules = (req.header("x-test-modules") ?? "invoices").split(",").filter(Boolean);
    res.locals.identityRole = role;
    res.locals.identityPermissions = effectivePermissions(role, [], modules);
    res.locals.profileId = tenantId;
    req.log = { error() {}, warn() {} };
    next();
  });
  app.use(requireModuleAccess);
  app.use(invoicesRouter);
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

const remove = (invoiceId = id, headers = {}) => fetch(`${base}/invoices/${invoiceId}`, {
  method: "DELETE",
  headers,
});

test("an owner can delete a draft without touching stock or balances and the deletion is audited", async () => {
  reset();
  const response = await remove();
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { id, number: "MALO-00001" });
  assert.equal(invoice, null);
  assert.equal(lines.length, 0);
  assert.equal(taxSnapshot, null);
  assert.equal(auditRows[0].action, "invoice.draft.deleted");
  assert.equal(auditRows[0].beforeValue.lines.length, 1);
  assert.deepEqual(auditRows[0].afterValue, { deleted: true });
});

test("admins may delete drafts but workspace members may not", async () => {
  reset();
  assert.equal((await remove(id, { "x-test-role": "Workspace Admin" })).status, 200);
  reset();
  assert.equal((await remove(id, { "x-test-role": "Workspace Member" })).status, 403);
  assert.equal(transactionCount, 0);
  assert.notEqual(invoice, null);
});

test("posted invoices are immutable and cannot be deleted", async () => {
  reset({ status: "issued" });
  const response = await remove();
  assert.equal(response.status, 409);
  assert.match((await response.json()).error, /credit note and replacement invoice/i);
  assert.equal(invoice.status, "issued");
  assert.equal(taxSnapshot.invoiceId, id);
  assert.deepEqual(auditRows, []);
});

test("payment, credit, or return links block draft deletion", async () => {
  for (const table of [paymentAllocationsTable, creditNoteApplicationsTable, customerReturnsTable]) {
    reset({ reference: table });
    assert.equal((await remove()).status, 409, String(table));
    assert.notEqual(invoice, null);
    assert.notEqual(taxSnapshot, null);
    assert.deepEqual(auditRows, []);
  }
});

test("invoice-module grants are required before the deletion transaction", async () => {
  reset();
  const response = await remove(id, {
    "x-test-role": "Workspace Admin",
    "x-test-modules": "products",
  });
  assert.equal(response.status, 403);
  assert.equal(transactionCount, 0);
  assert.notEqual(invoice, null);
});

test("invalid IDs and audit failures leave the draft intact", async () => {
  reset();
  assert.equal((await remove("not-a-uuid")).status, 400);
  failAudit = true;
  const response = await remove();
  assert.equal(response.status, 500);
  assert.notEqual(invoice, null);
  assert.notEqual(taxSnapshot, null);
  assert.deepEqual(auditRows, []);
  assert.ok(!(await response.text()).includes("private audit database error"));
});
