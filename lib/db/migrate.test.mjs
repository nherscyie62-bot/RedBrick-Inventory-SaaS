import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import pg from "pg";

test("fresh PostgreSQL migrations are complete, idempotent, and copy no business data", async () => {
  assert.notEqual(process.env.NODE_ENV, "production", "Never run this test against production");
  assert.equal(process.env.MALO_TEST_DATABASE, "1", "Explicit temporary-database opt-in required");
  const admin = new pg.Client({ connectionString: process.env.DATABASE_URL });
  const name = `malo_migration_test_${randomUUID().replaceAll("-", "")}`;
  assert.match(name, /^[a-z0-9_]+$/);
  await admin.connect();
  let target;
  let created = false;
  try {
    await admin.query(`CREATE DATABASE "${name}"`);
    created = true;
    const url = new URL(process.env.DATABASE_URL);
    url.pathname = `/${name}`;
    const env = { ...process.env, DATABASE_URL: url.toString() };
    const run = () => execFileSync(process.execPath, [new URL("./migrate.mjs", import.meta.url).pathname], { env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    const applied = run();
    assert.match(applied, /Applied: 20261104120000_malo_invoice_tax.sql/);
    assert.match(applied, /Applied: 20261104130000_writeoff_reversal_status.sql/);
    const unchanged = run();
    assert.match(unchanged, /Already applied: 20261104120000_malo_invoice_tax.sql/);
    assert.match(unchanged, /Already applied: 20261104130000_writeoff_reversal_status.sql/);
    target = new pg.Client({ connectionString: url.toString() });
    await target.connect();
    const history = await target.query("SELECT count(*)::int AS count FROM malo_schema_migrations");
    assert.equal(history.rows[0].count, 4);
    const writeoffStatus = await target.query("SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE conrelid='writeoffs'::regclass AND conname='writeoffs_valid_status'");
    assert.match(writeoffStatus.rows[0].definition, /reversed/);
    const tenants = await target.query("SELECT trading_name, legal_name FROM tenants");
    assert.deepEqual(tenants.rows, [{ trading_name: "MALO FOOD INDUSTRIES", legal_name: "MALO FOOD INDUSTRIES" }]);
    const records = await target.query("SELECT (SELECT count(*) FROM invoices)+(SELECT count(*) FROM customers)+(SELECT count(*) FROM products)+(SELECT count(*) FROM payments)+(SELECT count(*) FROM profiles) AS count");
    assert.equal(Number(records.rows[0].count), 0);
    const snapshot = await target.query("SELECT relrowsecurity FROM pg_class WHERE relname='invoice_tax_snapshots'");
    assert.equal(snapshot.rows[0].relrowsecurity, true);
    // Simulate drift in a migration history checksum and ensure failure is explicit.
    await target.query("UPDATE malo_schema_migrations SET sha256='invalid' WHERE name='20261104120000_malo_invoice_tax.sql'");
    assert.throws(run, /Applied migration was modified/);
  } finally {
    if (target) await target.end();
    if (created) await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`);
    await admin.end();
  }
});
