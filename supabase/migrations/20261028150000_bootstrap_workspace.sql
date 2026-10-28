-- The API uses its server-side Postgres connection. Browser Supabase roles
-- should not be able to access these business tables directly.
ALTER TABLE public."activity_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."audit_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."customers" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."idempotency_keys" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."products" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."profiles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."tenant_memberships" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."tenant_settings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."tenants" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."warehouses" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."inventory_balances" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."inventory_movements" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."invoice_lines" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."invoices" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."payment_allocations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."payments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."credit_note_applications" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."credit_notes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."storage_uploads" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."customer_return_lines" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."customer_returns" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."defective_inventory_balances" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."promotion_lines" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."promotions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."writeoff_attachments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."writeoff_lines" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."writeoffs" ENABLE ROW LEVEL SECURITY;

-- Bootstrap only the workspace required for first sign-in; no business
-- records are copied from the Replit development database.
INSERT INTO public."tenants" (
  id,
  legal_name,
  trading_name,
  short_code,
  currency,
  timezone
)
VALUES (
  '00000000-0000-0000-0000-000000000001',
  'RedBrick Solutions',
  'RedBrick Solutions',
  'RBS',
  'GHS',
  'Africa/Accra'
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public."tenant_settings" (tenant_id)
VALUES ('00000000-0000-0000-0000-000000000001')
ON CONFLICT (tenant_id) DO NOTHING;
