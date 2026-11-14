import assert from "node:assert/strict";
import { once } from "node:events";
import { after, before, mock, test } from "node:test";
import express from "express";
import { effectivePermissions } from "./workspacePermissions";
import { apiErrorHandler } from "./apiErrorHandler";
import { requireModuleAccess } from "../middlewares/moduleAccess";

// Isolated fake database; never connects to the development or production DB.
process.env.DATABASE_URL = "postgresql://test:test@127.0.0.1:1/test";
const {
  db, pool, productsTable, auditLogsTable, inventoryBalancesTable,
  inventoryMovementsTable, invoiceLinesTable, customerReturnLinesTable,
  defectiveInventoryBalancesTable, writeoffLinesTable, promotionLinesTable,
} = await import("@workspace/db");
const { default: productsRouter } = await import("../routes/products");

const id = "00000000-0000-4000-8000-000000000010";
const referenceTables = [
  inventoryBalancesTable,
  inventoryMovementsTable,
  invoiceLinesTable,
  customerReturnLinesTable,
  defectiveInventoryBalancesTable,
  writeoffLinesTable,
  promotionLinesTable,
];
let product;
let references;
let auditRows;
let transactionCount;
let failAudit;
let server;
let base;

function reset({ status = "active", stockOnHand = 0, reference = null } = {}) {
  product = {
    id, tenantId: "00000000-0000-4000-8000-000000000001",
    sku: "SKU-TEST", name: "Test product", category: "Test", unit: "case",
    sellingPrice: 25, stockOnHand, reorderLevel: 2, status,
  };
  references = new Set(reference ? [reference] : []);
  auditRows = [];
  transactionCount = 0;
  failAudit = false;
}

function transactionAdapter() {
  const tx = {
    select(fields) {
      let table;
      const query = {
        from(value) { table = value; return query; },
        where() { return query; },
        limit() { return query; },
        for() { return query; },
        then(resolve, reject) {
          const rows = table === productsTable
            ? (product ? [product] : [])
            : references.has(table) ? [{ id: "reference-fixture" }] : [];
          return Promise.resolve(rows).then(resolve, reject);
        },
      };
      return query;
    },
    delete(table) {
      return {
        where() {
          return { returning: async () => {
            if (table !== productsTable || !product) return [];
            const deleted = product;
            product = null;
            return [deleted];
          } };
        },
      };
    },
    update(table) {
      let values;
      return {
        set(value) { values = value; return this; },
        where() {
          return {
            returning: async () => {
              if (table !== productsTable || !product) return [];
              product = { ...product, ...values };
              return [product];
            },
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
    const beforeDelete = product;
    const beforeAudit = [...auditRows];
    try {
      return await fn(transactionAdapter());
    } catch (error) {
      product = beforeDelete;
      auditRows = beforeAudit;
      throw error;
    }
  });
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    const role = req.header("x-test-role") ?? "Tenant Owner";
    const modules = (req.header("x-test-modules") ?? "").split(",").filter(Boolean);
    res.locals.identityRole = role;
    res.locals.identityPermissions = effectivePermissions(role, [], modules);
    res.locals.profileId = "00000000-0000-4000-8000-000000000001";
    req.log = { error() {}, warn() {} };
    next();
  });
  app.use(requireModuleAccess);
  app.use(productsRouter);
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

const remove = (productId = id, headers = {}) => fetch(`${base}/products/${productId}`, {
  method: "DELETE",
  headers,
});
const updateProduct = (data, productId = id, headers = {}) => fetch(`${base}/products/${productId}`, {
  method: "PATCH",
  headers: { "content-type": "application/json", ...headers },
  body: JSON.stringify(data),
});

test("an unused product is permanently deleted without changing its status and is audited", async () => {
  reset({ status: "active" });
  const response = await remove();
  assert.equal(response.status, 200);
  assert.equal((await response.json()).status, "active");
  assert.equal(product, null);
  assert.equal(auditRows[0].action, "product.deleted");
  assert.deepEqual(auditRows[0].beforeValue, { sku: "SKU-TEST", name: "Test product", status: "active" });
  assert.deepEqual(auditRows[0].afterValue, { deleted: true });
});

test("deleting an inactive but unused product does not reactivate it", async () => {
  reset({ status: "inactive" });
  const response = await remove();
  assert.equal(response.status, 200);
  assert.equal((await response.json()).status, "inactive");
  assert.equal(product, null);
});

test("on-hand stock blocks deletion without changing the product", async () => {
  reset({ stockOnHand: 4 });
  const response = await remove();
  assert.equal(response.status, 409);
  assert.equal((await response.json()).code, "PRODUCT_HAS_HISTORY");
  assert.equal(product.stockOnHand, 4);
  assert.equal(product.status, "active");
  assert.deepEqual(auditRows, []);
});

test("archiving a stocked product changes availability but preserves its stock", async () => {
  reset({ stockOnHand: 4 });
  const response = await updateProduct({
    name: product.name,
    category: product.category,
    unit: product.unit,
    sellingPrice: product.sellingPrice,
    reorderLevel: product.reorderLevel,
    status: "inactive",
  });
  assert.equal(response.status, 200);
  assert.equal(product.status, "inactive");
  assert.equal(product.stockOnHand, 4);
  assert.equal(auditRows[0].action, "product.updated");
});

test("each stock or transaction reference blocks deletion and preserves status", async () => {
  for (const table of referenceTables) {
    reset({ status: "active", reference: table });
    const response = await remove();
    assert.equal(response.status, 409, String(table));
    assert.equal(product.status, "active");
    assert.deepEqual(auditRows, []);
  }
});

test("the product module is enforced before the delete transaction", async () => {
  reset();
  const response = await remove(id, { "x-test-role": "Workspace Member", "x-test-modules": "invoices" });
  assert.equal(response.status, 403);
  assert.equal(transactionCount, 0);
  assert.notEqual(product, null);
});

test("invalid IDs and missing products fail safely", async () => {
  reset();
  assert.equal((await remove("not-a-uuid")).status, 400);
  const existing = product;
  product = null;
  assert.equal((await remove()).status, 404);
  product = existing;
  assert.equal(product.status, "active");
});

test("an audit failure rolls back deletion and returns a safe error", async () => {
  reset();
  failAudit = true;
  const response = await remove();
  assert.equal(response.status, 500);
  assert.equal(product.status, "active");
  assert.deepEqual(auditRows, []);
  assert.ok(!(await response.text()).includes("private audit database error"));
});
