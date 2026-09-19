# RedBrick Inventory, Sales & Receivables SaaS

## Delivery Plan

This plan converts the PRD into small, verifiable phases. Each phase ends with a usable system increment and an explicit acceptance gate.

## Product direction

Build the first tenant as a real tenant of the platform. Do not create RedBrick-specific branches, hardcoded branding, invoice prefixes or business rules. Configuration, feature flags and tenant-scoped data are the default extension mechanisms.

## Phase 0 — Foundation

### Goal

Create a secure, runnable application shell and the database/security foundations required by every later phase.

### Deliverables

- Next.js + TypeScript application with strict mode.
- Tailwind CSS and shadcn/ui base setup.
- Supabase client/server helpers with safe environment handling.
- SQL migration structure and local seed strategy.
- Tenant, profile, membership, role and permission tables.
- Tenant settings and feature flag tables.
- RLS helper functions and baseline policies.
- Auth screens and protected application shell.
- Active-tenant resolution.
- Audit and idempotency primitives.
- CI-quality scripts for typecheck, lint and tests.
- `architecture.md` and this implementation plan.

### Acceptance gate

- A user can sign in and reach a protected shell.
- A user can belong to one tenant and see its name/settings.
- A user cannot query another tenant's test row.
- Unauthorized users cannot perform protected actions.
- Migrations can be applied from a clean database.

## Phase 1 — Core Master Data

### Goal

Give tenant administrators the master data needed to operate inventory and sales.

### Deliverables

- Tenant onboarding and company settings.
- Branding settings and logo upload.
- User invitations/memberships and role assignment.
- Customers and customer detail.
- Products, categories, units and pricing.
- Warehouses and warehouse users.
- Configurable payment terms.
- Draft CRUD with validation and audit events.

### Acceptance gate

- A tenant admin can configure company identity, warehouse defaults and payment terms.
- Sales and inventory users can access only the records allowed by their permissions.
- Master data numbers/codes are tenant-scoped.

## Phase 2 — Inventory Engine

### Goal

Implement the ledger-first stock engine before sales posting depends on it.

### Deliverables

- Inventory transaction model and transaction types.
- Inventory balance projection.
- Opening stock.
- Stock receipts/authorized stock-in foundation.
- Stock adjustments with reasons.
- Warehouse-to-warehouse transfers.
- Stock history and reconciliation views.
- Negative inventory tenant setting.
- Transactional posting functions and idempotency.

### Acceptance gate

- Every stock movement creates an immutable ledger transaction.
- Balances reconcile from ledger entries.
- Transfers are atomic across source and destination.
- Tenant and permission boundaries are enforced in database tests.

## Phase 3 — Sales and Payments

### Goal

Connect invoicing to stock and receivables.

### Deliverables

- Draft invoice creation and editing.
- Tenant-configurable invoice numbering.
- Invoice line calculations, tax, discount and due dates.
- Atomic invoice posting and stock deduction.
- Negative-stock rule.
- Payment capture and allocation.
- Partial/full payment status changes.
- Customer account entries and statement foundation.
- Invoice detail/print view.

### Acceptance gate

- Posting an invoice deducts stock exactly once.
- Insufficient stock blocks posting unless explicitly enabled.
- Payments update allocation, balance and status atomically.
- Due and overdue invoices are queryable.

## Phase 4 — Exceptions and Controls

### Goal

Cover the inventory exceptions that make the system trustworthy in real operations.

### Deliverables

- Partial customer returns against original invoices.
- Resellable return stock-in.
- Defective/damaged return classification.
- Write-offs/disposals with required reason.
- Supporting document upload.
- Configurable approval requirement.
- Promotional campaigns and giveaway posting.
- Separate promotional reporting.
- Reversal/cancellation flows for authorized users.

### Acceptance gate

- Return quantity cannot exceed remaining returnable quantity.
- Defective returns do not enter active stock.
- Write-offs cannot post without configured documentation/approval.
- Giveaways reduce stock without sales revenue.
- Posted exception records are immutable.

## Phase 5 — Reporting and Operations

### Goal

Make the platform useful for daily management without weakening transaction integrity.

### Deliverables

- KPI dashboard.
- Sales reports.
- Receivables and overdue reports.
- Inventory and low-stock reports.
- Returns, write-off and promotion reports.
- Customer statements with running balances.
- CSV export and print/PDF-ready document views.
- In-app notifications and initial scheduled alerts.
- Audit log viewer.

### Acceptance gate

- Report totals agree with source transactions.
- Statements show invoices, payments, returns and adjustments in order.
- A manager can identify stock and receivable exceptions from the dashboard.

## Phase 6 — White-Label and Resale Readiness

### Goal

Turn tenant configuration into a deliberate product capability.

### Deliverables

- Custom fields engine.
- Configurable invoice and statement templates.
- Tenant branding across documents and shell.
- Feature/module flags in navigation and authorization.
- Plan/feature data model.
- Tenant onboarding checklist.
- Tenant-level notification preferences.

### Acceptance gate

- Two tenants can use different branding, modules, templates and payment terms.
- No source change is required to enable a supported tenant feature.
- Custom fields respect tenant scope and permissions.

## Phase 7 — Hardening and Production Readiness

### Goal

Prove that the platform is safe and operable beyond the first demo.

### Deliverables

- Complete RLS positive/negative test matrix.
- Critical workflow browser tests.
- Performance checks for common list/dashboard queries.
- Error monitoring and structured logs.
- Backup/PITR and restore runbook.
- Security review of storage, server actions and secrets.
- Accessibility pass.
- Production deployment checklist.

### Release gate

- Master MVP acceptance criteria from the PRD are verified.
- Cross-tenant isolation is proven with automated tests.
- Critical posting paths have no known duplicate/partial-commit failure.
- Recovery and operational ownership are documented.

## First build slice

Start with Phase 0 in this order:

1. Scaffold the application and environment contract.
2. Add Supabase server/browser clients.
3. Add the initial migration for tenants, profiles, memberships, roles, permissions, settings and feature flags.
4. Add RLS helper functions and deny-by-default policies.
5. Seed a development tenant, admin profile, roles and permissions.
6. Build login, protected layout and active-tenant context.
7. Add a small security test proving tenant isolation.

Do not begin invoice UI before the tenant/RLS foundation and inventory transaction model are in place.

## Working agreements

- No hardcoded tenant-specific behavior.
- No direct browser writes for critical business operations.
- No floating-point money.
- No editing/deleting posted transactions.
- Every migration is version controlled.
- Every new business operation documents its permission, transaction boundary, audit event and idempotency behavior.
