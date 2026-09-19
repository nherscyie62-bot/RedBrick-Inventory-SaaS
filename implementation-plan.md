# RedBrick Delivery Plan

## Product direction

Build RedBrick Solutions as a real tenant of a reusable platform. Never introduce customer-specific branches, hardcoded invoice prefixes, colors or business rules when configuration can express the behavior.

## Phase 0 — Foundation

### Goal

Create a secure runnable shell and the tenant-aware foundation used by every later feature.

### Current slice

- React/Vite application shell and responsive operations console.
- OpenAPI contract and generated React Query/Zod clients.
- PostgreSQL/Drizzle tenant, settings, profile, membership, customer, product, warehouse, activity, audit and idempotency tables.
- Seeded RedBrick tenant with live dashboard, master data and settings.
- Tenant-scoped API routes for context, settings, dashboard, customers, products and warehouses.
- Loading, error, empty and mutation feedback states in the web app.
- Architecture and phased delivery documentation.

### Acceptance gate

- A protected application shell exists.
- A tenant context can load from the API.
- Tenant data is explicitly scoped in every Phase 0 API query.
- Master data can be created through validated API mutations.
- A clean database can receive the schema through the normal push flow.

## Phase 1 — Core master data

- Connect production authentication and membership provisioning.
- Tenant onboarding and company settings.
- Branding/logo storage.
- User invitations and role/action permissions.
- Customer, product, category, unit and warehouse management.
- Configurable payment terms.
- Audit events for draft master-data changes.

## Phase 2 — Inventory engine

- Immutable inventory transaction ledger.
- Stock balance projection.
- Opening stock and authorized stock-in.
- Stock adjustments with reason and actor.
- Warehouse transfers.
- Reconciliation and stock history.
- Negative inventory tenant setting.
- Atomic posting and duplicate-submission protection.

## Phase 3 — Sales and payments

- Draft invoices and tenant numbering.
- Line calculations, discounts, taxes and due dates.
- Atomic invoice posting with stock deduction.
- Full and partial payments.
- Payment allocations and invoice statuses.
- Customer statements and account entries.

## Phase 4 — Exceptions and controls

- Partial returns linked to original invoices.
- Resellable vs defective classification.
- Write-offs/disposals with required attachments and approval.
- Promotional campaigns and giveaway postings.
- Reversal/cancellation flows.

## Phase 5 — Reporting and operations

- Sales, receivables, inventory, returns, write-off and promotion reports.
- KPI dashboard powered by bounded aggregate queries.
- Statements with running balances.
- CSV/PDF-ready exports.
- In-app and email notification foundation.
- Audit log viewer.

## Phase 6 — White-label and resale

- Custom fields engine.
- Configurable invoice/statement templates.
- Tenant branding across documents and shell.
- Feature/module flags in navigation and authorization.
- Plan/feature and subscription-ready data model.

## Phase 7 — Hardening

- Complete RLS matrix and cross-tenant negative tests.
- Critical workflow browser tests.
- Performance checks for dashboard and list pages.
- Structured logging and error monitoring.
- Backup/PITR and restore runbook.
- Accessibility and production deployment checklist.

## Working agreements

- Change the OpenAPI spec before consuming a new endpoint.
- Run codegen after every contract change.
- Do not write critical inventory or financial operations directly from the browser.
- Do not use floating-point money.
- Do not edit or delete posted business transactions.
- Every new critical operation documents permission, transaction boundary, audit behavior and idempotency.
