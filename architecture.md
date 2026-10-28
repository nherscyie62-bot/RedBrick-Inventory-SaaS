# RedBrick Inventory, Sales & Receivables SaaS

## Purpose

RedBrick is one configurable product serving multiple independent companies. RedBrick Solutions is the first tenant, not a special code path. Every business record, file, report and mutation must be tenant-aware.

## Current implementation

The first build slice is a modular monolith:

```text
React + Vite web app
        │ OpenAPI-generated hooks
        ▼
Express API server
        │ Drizzle ORM
        ▼
PostgreSQL
```

- Web: `artifacts/redbrick-inventory`
- API: `artifacts/api-server`
- Contract: `lib/api-spec/openapi.yaml`
- Database schema: `lib/db/src/schema/`
- Shared client/Zod types: generated from the OpenAPI contract

Replit development and preview use the provided PostgreSQL database through Drizzle.
Production is being prepared as a Vercel multi-service deployment: the Vite web app serves `/`, and the Express API serves `/api/*`.
The Vercel API uses Supabase PostgreSQL through the server-only pooled `POSTGRES_URL` (or `POSTGRES_PRISMA_URL`) synced by the Vercel integration; Replit continues using its own `DATABASE_URL`.
Vercel uses private Blob storage for new uploads while Replit uses App Storage. Existing Replit evidence files require an explicit migration before Vercel can serve them.

## Architectural decisions

1. **Tenant first.** Every tenant-owned table has a `tenant_id`; every API query includes the tenant scope.
2. **Configuration over forks.** Branding, modules, payment terms, templates and custom fields are tenant configuration.
3. **OpenAPI first.** Add the endpoint and schema to `lib/api-spec/openapi.yaml`, then run codegen before using new client types.
4. **Domain boundaries.** UI components do not own business posting logic. Domain services/API operations validate input, permission and transaction boundaries.
5. **Ledger first.** Inventory movement is the source of truth; balances are a maintained projection.
6. **Immutable postings.** Posted invoices, payments and stock movements are not edited or deleted. Corrections are reversals, cancellations or adjustments.
7. **No browser secrets.** Privileged database access, storage access and future provider keys remain server-side.

## Repository shape

```text
artifacts/redbrick-inventory/src/   web routes, shell, forms and UI
artifacts/api-server/src/routes/    thin validated API route modules
artifacts/api-server/src/lib/       tenant and domain helpers
lib/api-spec/openapi.yaml            API source of truth
lib/api-client-react/                generated React Query client
lib/api-zod/                         generated request/response schemas
lib/db/src/schema/                   Drizzle schema source
architecture.md                      system and security decisions
implementation-plan.md               phased delivery and acceptance gates
```

## Tenant and identity model

The target model is:

- authenticated profile;
- tenant membership;
- role/action permissions within that tenant;
- active tenant validated on the server;
- platform administration isolated from tenant administration.

The Phase 0 preview uses a seeded RedBrick tenant and profile so the product surface can be exercised before an auth provider is connected. This is not a substitute for production authentication.

When authentication is connected, database authorization must enforce the same model with tenant-scoped policies/RLS. Frontend visibility is never the security boundary.

## Core domains

- **Tenancy:** tenants, settings, features, memberships, roles and permissions.
- **Master data:** customers, products, categories, units, warehouses and payment terms.
- **Inventory:** ledger transactions, balances, transfers, adjustments and reconciliation.
- **Sales:** invoices, lines, statuses and document numbering.
- **Receivables:** payments, allocations and customer account entries.
- **Exceptions:** returns, defective stock, write-offs and promotional distributions.
- **Documents:** tenant-isolated attachments and branded templates.
- **Operations:** notifications, audit logs and idempotency keys.

## Critical operation contract

The following operations must be controlled server-side and transactional:

```text
post_invoice()
record_payment()
create_customer_return()
post_writeoff()
post_promotional_distribution()
transfer_stock()
adjust_stock()
generate_customer_statement()
```

Each operation requires typed input validation, tenant membership, action permission, idempotency protection, a database transaction and an audit event.

### Invoice posting

1. Validate actor, tenant, customer, warehouse, terms and draft status.
2. Lock the invoice and relevant inventory rows.
3. Verify stock unless negative inventory is enabled.
4. Calculate authoritative totals.
5. Create stock-out ledger entries and update balances.
6. Create receivable/account entries.
7. Set status and due date.
8. Write status history and audit log.
9. Commit once; rollback all changes on failure.

Returns, write-offs, promotions, payments, transfers and adjustments follow the same rule: no partial business state.

## Data integrity

- UUID internal IDs.
- Tenant-scoped unique business numbers/codes.
- PostgreSQL foreign keys and check constraints.
- UTC timestamps; tenant timezone for rendering.
- `numeric`, not floating point, for money.
- Indexed `tenant_id` plus common filters.
- Soft delete or reversal for posted records.
- Supporting documentation and approval validated before required write-offs post.

## Storage boundary

Future document storage uses tenant-scoped paths:

```text
{tenant_id}/{entity_type}/{entity_id}/{uuid}-{safe_filename}
```

Metadata belongs in PostgreSQL; file bytes belong in managed object storage. Downloads require a server-side permission check and signed access.

## Testing and release gates

- strict TypeScript, lint and formatting;
- generated contract stays in sync with routes;
- unit tests for money, due dates, permissions and status transitions;
- integration tests for atomic posting and idempotency;
- RLS positive/negative tests for tenant isolation;
- browser coverage for critical user workflows;
- accessibility and responsive checks;
- backups, restore procedure and structured error logging before production.

## Explicit MVP exclusions

Full general ledger, payroll, manufacturing, advanced warehouse automation, AI forecasting, native mobile apps, complex country tax engines, SMS/WhatsApp and subscription payment collection are extension points, not Phase 0/1 requirements.
