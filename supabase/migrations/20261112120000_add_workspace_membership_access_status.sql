ALTER TABLE public.tenant_memberships
  ADD COLUMN IF NOT EXISTS access_status text NOT NULL DEFAULT 'active';

ALTER TABLE public.tenant_memberships
  ADD CONSTRAINT tenant_memberships_access_status_check
  CHECK (access_status IN ('pending', 'active', 'revoked'));
