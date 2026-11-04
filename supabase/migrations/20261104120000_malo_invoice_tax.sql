BEGIN;
CREATE TABLE IF NOT EXISTS public.invoice_tax_snapshots (
  invoice_id uuid PRIMARY KEY REFERENCES public.invoices(id),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id),
  breakdown jsonb NOT NULL,
  calculated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.invoice_tax_snapshots ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON public.invoice_tax_snapshots FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON public.invoice_tax_snapshots FROM authenticated;
  END IF;
END $$;

-- Posted monetary history cannot be rewritten, even through a future API bug.
CREATE OR REPLACE FUNCTION public.protect_posted_invoice_tax()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    PERFORM id FROM public.invoices WHERE id = OLD.invoice_id FOR UPDATE;
    IF EXISTS (SELECT 1 FROM public.invoices WHERE id = OLD.invoice_id AND status <> 'draft') THEN
      RAISE EXCEPTION 'Posted invoice tax snapshots are immutable';
    END IF;
  END IF;
  IF TG_OP <> 'DELETE' THEN
    PERFORM id FROM public.invoices WHERE id = NEW.invoice_id FOR UPDATE;
    IF EXISTS (SELECT 1 FROM public.invoices WHERE id = NEW.invoice_id AND status <> 'draft') THEN
      RAISE EXCEPTION 'Posted invoice tax snapshots are immutable';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS protect_posted_invoice_tax ON public.invoice_tax_snapshots;
CREATE TRIGGER protect_posted_invoice_tax BEFORE INSERT OR UPDATE OR DELETE
ON public.invoice_tax_snapshots FOR EACH ROW EXECUTE FUNCTION public.protect_posted_invoice_tax();

-- Preserve all invoice numbers and historical financial amounts.
UPDATE public.tenants SET trading_name = 'MALO FOOD INDUSTRIES',
  legal_name = 'MALO FOOD INDUSTRIES', short_code = 'MALO', logo_url = ''
WHERE id = '00000000-0000-0000-0000-000000000001';
UPDATE public.tenant_settings SET invoice_prefix = 'MALO'
WHERE tenant_id = '00000000-0000-0000-0000-000000000001';
ALTER TABLE public.tenant_settings ALTER COLUMN invoice_prefix SET DEFAULT 'MALO';
-- Clear only legacy demo contacts, never replace real customer/business details.
UPDATE public.tenant_settings SET email = ''
WHERE tenant_id = '00000000-0000-0000-0000-000000000001'
  AND email ILIKE '%redbrick%';
COMMIT;
