-- ============================================================================
-- MALO / RedBrick Inventory — reset business data, KEEP users
-- ============================================================================
-- KEEPS:   tenants, tenant_settings (company profile), profiles,
--          tenant_memberships, malo_schema_migrations (migration history)
-- WIPES:   customers, products, warehouses, inventory, invoices (+ lines, tax
--          snapshots), payments (+ allocations), credit notes, returns,
--          defective stock, write-offs (+ attachment rows), promotions,
--          activity items, audit logs, idempotency keys, storage upload rows
-- NOT TOUCHED: Clerk accounts, and files already uploaded to object storage
--          (GCS / Vercel Blob) — those must be deleted there separately.
--
-- SAFE BY DEFAULT: this script ends with ROLLBACK, so the first run is a dry
-- run that only prints before/after counts. When the numbers look right,
-- change the final ROLLBACK to COMMIT and run it again.
--
-- BEFORE RUNNING FOR REAL: take a Railway Postgres backup.
--
-- Usage (psql, single transaction, stop on first error):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f reset-production-data.sql
-- ============================================================================

BEGIN;

-- Show which database this is, so you can confirm it is production.
SELECT current_database() AS database, current_user AS db_user, now() AS run_at;

-- Snapshot the rows that must survive, to verify them after the wipe.
CREATE TEMP TABLE _keep_before ON COMMIT DROP AS
SELECT 'tenants' AS t, count(*) AS n FROM tenants
UNION ALL SELECT 'tenant_settings',    count(*) FROM tenant_settings
UNION ALL SELECT 'profiles',           count(*) FROM profiles
UNION ALL SELECT 'tenant_memberships', count(*) FROM tenant_memberships;

-- Counts of what is about to be deleted.
SELECT 'BEFORE' AS phase, t, n FROM (
  SELECT 'customers' AS t, count(*) AS n FROM customers
  UNION ALL SELECT 'products',                    count(*) FROM products
  UNION ALL SELECT 'warehouses',                  count(*) FROM warehouses
  UNION ALL SELECT 'inventory_balances',          count(*) FROM inventory_balances
  UNION ALL SELECT 'inventory_movements',         count(*) FROM inventory_movements
  UNION ALL SELECT 'invoices',                    count(*) FROM invoices
  UNION ALL SELECT 'invoice_lines',               count(*) FROM invoice_lines
  UNION ALL SELECT 'invoice_tax_snapshots',       count(*) FROM invoice_tax_snapshots
  UNION ALL SELECT 'payments',                    count(*) FROM payments
  UNION ALL SELECT 'payment_allocations',         count(*) FROM payment_allocations
  UNION ALL SELECT 'credit_notes',                count(*) FROM credit_notes
  UNION ALL SELECT 'credit_note_applications',    count(*) FROM credit_note_applications
  UNION ALL SELECT 'customer_returns',            count(*) FROM customer_returns
  UNION ALL SELECT 'customer_return_lines',       count(*) FROM customer_return_lines
  UNION ALL SELECT 'defective_inventory_balances',count(*) FROM defective_inventory_balances
  UNION ALL SELECT 'writeoffs',                   count(*) FROM writeoffs
  UNION ALL SELECT 'writeoff_lines',              count(*) FROM writeoff_lines
  UNION ALL SELECT 'writeoff_attachments',        count(*) FROM writeoff_attachments
  UNION ALL SELECT 'promotions',                  count(*) FROM promotions
  UNION ALL SELECT 'promotion_lines',             count(*) FROM promotion_lines
  UNION ALL SELECT 'activity_items',              count(*) FROM activity_items
  UNION ALL SELECT 'audit_logs',                  count(*) FROM audit_logs
  UNION ALL SELECT 'idempotency_keys',            count(*) FROM idempotency_keys
  UNION ALL SELECT 'storage_uploads',              count(*) FROM storage_uploads
) x ORDER BY t;

-- One statement, no CASCADE: if any table that references these is missing
-- from this list, Postgres refuses and the whole transaction fails safely.
TRUNCATE TABLE
  payment_allocations,
  payments,
  credit_note_applications,
  credit_notes,
  customer_return_lines,
  customer_returns,
  defective_inventory_balances,
  writeoff_attachments,
  writeoff_lines,
  writeoffs,
  promotion_lines,
  promotions,
  invoice_tax_snapshots,
  invoice_lines,
  invoices,
  inventory_movements,
  inventory_balances,
  storage_uploads,
  activity_items,
  audit_logs,
  idempotency_keys,
  customers,
  products,
  warehouses;

-- Keep the company profile, but the default warehouse no longer exists.
UPDATE tenant_settings SET default_warehouse_id = NULL;

-- Verify users and company records are exactly as before; abort if not.
DO $$
DECLARE
  bad record;
BEGIN
  FOR bad IN
    SELECT b.t, b.n AS before_n, a.n AS after_n
    FROM _keep_before b
    JOIN (
      SELECT 'tenants' AS t, count(*) AS n FROM tenants
      UNION ALL SELECT 'tenant_settings',    count(*) FROM tenant_settings
      UNION ALL SELECT 'profiles',           count(*) FROM profiles
      UNION ALL SELECT 'tenant_memberships', count(*) FROM tenant_memberships
    ) a USING (t)
    WHERE b.n <> a.n
  LOOP
    RAISE EXCEPTION 'Protected table % changed (% -> %). Aborting.',
      bad.t, bad.before_n, bad.after_n;
  END LOOP;
END $$;

-- What remains.
SELECT 'AFTER (kept)' AS phase, 'tenants' AS t, count(*) AS n FROM tenants
UNION ALL SELECT 'AFTER (kept)', 'tenant_settings',    count(*) FROM tenant_settings
UNION ALL SELECT 'AFTER (kept)', 'profiles',           count(*) FROM profiles
UNION ALL SELECT 'AFTER (kept)', 'tenant_memberships', count(*) FROM tenant_memberships
UNION ALL SELECT 'AFTER (wiped)', 'customers',         count(*) FROM customers
UNION ALL SELECT 'AFTER (wiped)', 'products',          count(*) FROM products
UNION ALL SELECT 'AFTER (wiped)', 'invoices',          count(*) FROM invoices
UNION ALL SELECT 'AFTER (wiped)', 'payments',          count(*) FROM payments;

-- >>> DRY RUN. Change ROLLBACK to COMMIT only after reviewing the output. <<<
ROLLBACK;
-- COMMIT;
