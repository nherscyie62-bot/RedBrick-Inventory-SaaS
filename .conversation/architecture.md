# RedBrick Inventory, Sales & Receivables SaaS

## 1. Purpose

This document defines the technical architecture for the RedBrick Inventory, Sales & Receivables SaaS platform described in the Master PRD v2.0.

The product is a single configurable application serving multiple independent companies (tenants). RedBrick Solutions is the first tenant, not a special code path. Every feature, business rule, document, report, file and API operation must be tenant-aware.

The architecture optimizes for:

- Strong tenant isolation enforced in PostgreSQL, not only in the UI.
- Correct, auditable inventory and receivables transactions.
- A modular monolith that is fast to build and easy to evolve.
- Configuration over customer-specific forks.
- Transactional business operations with immutable posted records.
- A practical path to future background workers and integrations.

## 2. Architectural Decisions

| Decision | Choice | Rationale |
|---|---|---|
| Application | Next.js + TypeScript | One full-stack application with server-rendered screens, server actions/API routes and a strong TypeScript ecosystem. |
| UI | Tailwind CSS + shadcn/ui | Accessible, reusable enterprise components without locking business behavior into a theme. |
| Identity | Supabase Auth | Managed authentication integrated with PostgreSQL sessions and RLS. |
| Database | Supabase PostgreSQL | Relational integrity, transactions, constraints, functions, RLS and reporting queries. |
| File storage | Supabase Storage | Tenant-isolated document and branding storage using Storage RLS. |
| Critical mutations | PostgreSQL functions and server-side application services | Prevent arbitrary CRUD from bypassing validation, atomicity or authorization. |
| Realtime | Supabase Realtime where useful | Useful for notifications and operational updates; not required for every list. |
| Scheduled work | Supabase Cron + Edge Functions initially | Sufficient for due-date alerts and low-stock notifications; extract a worker later if needed. |
| Migrations | Version-controlled SQL migrations | Database changes must be reproducible across environments. |
| Deployment | Vercel or Railway for the app; Supabase for backend services | Keeps the initial operational surface small while preserving a migration path. |

## 3. System Context

```text
┌──────────────────────────────────────────────────────────────┐
│ Browser / responsive enterprise web application              │
│ Next.js + TypeScript + Tailwind + shadcn/ui                 │
└───────────────┬──────────────────────────────────────────────┘
                │ authenticated requests
                ▼
┌──────────────────────────────────────────────────────────────┐
│ Next.js server boundary                                      │
│ route handlers / server actions / domain services            │
│ input validation / permission checks / idempotency            │
└───────────────┬──────────────────────┬───────────────────────┘
                │                      │
                ▼                      ▼
┌───────────────────────────┐  ┌────────────────────────────────┐
│ Supabase Auth             │  │ PostgreSQL via Supabase          │
│ users + sessions          │  │ tenant data + RLS + functions    │
└───────────────────────────┘  └───────────────┬─────────────────┘
                                               │
                                               ▼
                                ┌────────────────────────────────┐
                                │ Supabase Storage                 │
                                │ logos + attachments              │
                                │ Storage RLS + tenant paths       │
                                └────────────────────────────────┘

Scheduled jobs:
Supabase Cron → Edge Function / controlled database function
```

The browser must never receive a service-role key. Sensitive mutations must not be implemented as unrestricted client-side table writes.

## 4. Repository Structure

The initial project should use a modular monolith with explicit domain boundaries:

```text
.
├── app/
│   ├── (auth)/
│   ├── (dashboard)/
│   │   ├── dashboard/
│   │   ├── customers/
│   │   ├── products/
│   │   ├── warehouses/
│   │   ├── inventory/
│   │   ├── invoices/
│   │   ├── payments/
│   │   ├── returns/
│   │   ├── writeoffs/
│   │   ├── promotions/
│   │   ├── reports/
│   │   ├── settings/
│   │   └── users/
│   └── api/
├── components/
│   ├── ui/
│   ├── forms/
│   ├── data-table/
│   └── documents/
├── lib/
│   ├── auth/
│   ├── db/
│   ├── permissions/
│   ├── tenant/
│   ├── validation/
│   ├── money/
│   └── idempotency/
├── modules/
│   ├── tenants/
│   ├── identity/
│   ├── customers/
│   ├── products/
│   ├── warehouses/
│   ├── inventory/
│   ├── sales/
│   ├── receivables/
│   ├── returns/
│   ├── writeoffs/
│   ├── promotions/
│   ├── reporting/
│   ├── documents/
│   └── notifications/
├── supabase/
│   ├── migrations/
│   ├── seed.sql
│   ├── functions/
│   └── tests/
├── public/
├── architecture.md
├── implementation-plan.md
└── replit.md
```

Rules:

1. UI components may call a module service, but must not contain posting logic.
2. Module services own input validation, permission requirements and orchestration.
3. PostgreSQL functions own atomic invariants for inventory and financial posting.
4. Reports read from stable views or query functions rather than reconstructing business rules in the browser.
5. Cross-domain dependencies point toward interfaces/services, not internal tables where practical.

## 5. Multi-Tenant Security Model

### 5.1 Tenant context

Every authenticated user has:

- A Supabase Auth user ID.
- A protected application profile.
- One or more tenant memberships.
- A role and action permissions within each membership.

The active tenant is selected only from memberships available to the authenticated user. It must be validated server-side on every request. An active tenant ID supplied by the browser is an input, not an authority.

### 5.2 Tenant ownership

Every business table contains `tenant_id` directly unless it is a global reference table. Tables that inherit tenant scope through a parent must still be accessed through tenant-scoped relationships and protected by policies.

Global/reference data:

- `auth.users` (managed by Supabase)
- system permission definitions
- immutable system metadata

Tenant-scoped data:

- all customers, products, warehouses, documents, invoices, payments and operational records
- memberships and tenant settings
- audit logs and notifications
- storage object metadata

### 5.3 RLS policy shape

RLS is enabled on every exposed tenant table. Policies use a `SECURITY DEFINER` helper such as:

- `app.current_tenant_id()`
- `app.has_tenant_membership(tenant_id)`
- `app.has_permission(tenant_id, permission_key)`

The helper must be owned by a non-login database role, have a locked search path, and avoid recursive policy evaluation.

Policy intent:

- `SELECT`: authenticated membership plus any row-level visibility rules.
- `INSERT`: authenticated membership and permission to create the entity.
- `UPDATE`: permission plus draft/editable status where relevant.
- `DELETE`: generally disabled for posted business records; soft deletion or reversal is used instead.

RLS is a second line of defense, not a replacement for domain validation. Critical functions must also validate tenant, membership, permission, status and source document.

### 5.4 Security domains

Platform administration and tenant administration are separate:

- Platform admins manage tenants, plans and support functions.
- Tenant admins manage only their own company configuration and users.
- Platform access does not imply routine visibility into tenant business data.
- Any support access must be explicit, time-bounded where possible, and audited.

## 6. Core Domain Model

### 6.1 Identity and tenancy

- `tenants`
- `tenant_settings`
- `tenant_features`
- `profiles`
- `tenant_memberships`
- `roles`
- `permissions`
- `role_permissions`
- `membership_roles`

### 6.2 Master data

- `customers`
- `customer_addresses`
- `products`
- `product_categories`
- `units_of_measure`
- `warehouses`
- `warehouse_users`
- `payment_terms`

### 6.3 Inventory

- `inventory_transactions`
- `inventory_transaction_lines`
- `inventory_balances`
- `stock_transfers`
- `stock_transfer_items`
- `stock_adjustments`

`inventory_transactions` is the source of truth. `inventory_balances` is a maintained projection/cache protected by the same posting transaction. A balance must be reproducible from posted ledger entries.

### 6.4 Sales and receivables

- `invoices`
- `invoice_items`
- `invoice_status_history`
- `payments`
- `payment_allocations`
- `customer_account_entries`

Invoice and payment totals use `numeric`, never floating point. Customer statements are generated from account entries and linked operational documents.

### 6.5 Exceptions and loss

- `returns`
- `return_items`
- `writeoffs`
- `writeoff_items`
- `promotional_campaigns`
- `promotional_distributions`
- `promotional_items`

### 6.6 Configuration and documents

- `custom_field_definitions`
- `custom_field_values`
- `document_attachments`
- `invoice_templates`
- `notification_preferences`
- `notifications`

### 6.7 Audit and platform readiness

- `audit_logs`
- `idempotency_keys`
- `plans`
- `plan_features`
- `tenant_subscriptions`

Subscription billing may remain inactive in MVP, but the tenant feature model must not require a rewrite later.

## 7. Data Integrity Standards

All business tables follow these standards:

- UUID primary keys for internal IDs.
- `tenant_id NOT NULL` for tenant-scoped records.
- `created_at`, `updated_at`, and `created_by` where appropriate.
- UTC timestamps in storage.
- Tenant-scoped unique constraints for human-readable numbers.
- Foreign keys with deliberate delete behavior.
- Check constraints for positive quantities, non-negative money and valid status values.
- Indexes beginning with `tenant_id` for tenant-filtered access patterns.
- No hard delete for posted invoices, payments, inventory movements, returns, write-offs or promotions.
- Reversal/cancellation records preserve the original event and actor.

Money model:

- `numeric(19, 4)` for amounts and unit prices.
- Explicit currency code on financial documents.
- Tax and discount calculations are persisted on lines and totals for auditability.
- Rounding rules are centralized and tested.

Numbering model:

- Tenant-scoped sequences or a locked numbering function.
- Number allocation occurs at the appropriate draft/post boundary.
- Duplicate submission is prevented with an idempotency key and unique constraints.

## 8. Critical Transaction Workflows

### 8.1 Post invoice

`post_invoice()` must execute in one database transaction:

1. Validate authenticated user, tenant and `sales.invoice.post` permission.
2. Lock the draft invoice and its items.
3. Validate customer, warehouse, payment terms and line values.
4. Lock relevant inventory balance rows.
5. Verify available stock unless negative inventory is enabled for the tenant.
6. Calculate authoritative line and document totals.
7. Create one stock-out movement per stock-controlled line.
8. Update inventory balance projections.
9. Set invoice status, due date and posting timestamp.
10. Create receivable/customer account entries.
11. Write invoice status history and audit log.
12. Record the idempotency result and commit.

Any failure rolls back all inventory and financial changes.

### 8.2 Record payment

`record_payment()` validates the tenant and permission, locks the payment target and selected allocations, prevents over-allocation, creates payment/account entries, recalculates invoice status, and writes an audit record atomically.

### 8.3 Process return

`create_customer_return()` locks the original invoice items, calculates remaining returnable quantity, rejects over-returning, and creates either:

- a resellable stock-in movement, or
- a defective return record excluded from active stock.

Where configured, it also creates the financial credit/adjustment in the same transaction.

### 8.4 Post write-off

Write-offs may require approval and supporting documentation based on tenant settings. Final posting is blocked unless those requirements are satisfied. Posting creates an immutable stock-out movement and an audit event.

### 8.5 Post promotional distribution

Promotional distributions validate stock and approval rules, reduce active stock, and record promotional cost separately from sales revenue.

### 8.6 Stock transfer and adjustment

Transfers create paired ledger lines (stock-out from source, stock-in to destination) in one transaction. Adjustments require a reason and preserve before/after quantities.

## 9. Service Boundaries

The application exposes domain operations, not arbitrary CRUD for critical entities:

```text
post_invoice
record_payment
create_customer_return
post_writeoff
post_promotional_distribution
transfer_stock
adjust_stock
generate_customer_statement
```

Each operation has:

- a typed input schema;
- an authenticated actor and active tenant;
- an explicit permission;
- an idempotency strategy;
- server-side validation;
- a database transaction;
- an audit event;
- a typed result and safe error shape.

Read-heavy pages may use tenant-scoped queries and database views. Sensitive writes go through server actions/API routes and database functions.

## 10. File and Storage Architecture

Storage buckets:

- `tenant-assets` for logos and brand assets.
- `tenant-documents` for invoice attachments, return evidence and signed disposal forms.

Object path convention:

```text
{tenant_id}/{entity_type}/{entity_id}/{uuid}-{safe_filename}
```

Rules:

- Storage policies validate the first path segment against tenant membership.
- Database attachment metadata stores tenant, entity, object path, MIME type, size, checksum and uploader.
- Documents are never served through guessed public URLs.
- Signed URLs are generated only after permission checks.
- Required documents are validated before a write-off can be posted.

## 11. Reporting and Read Models

MVP reports are tenant-scoped query functions/views:

- sales by date/customer/product/salesperson/warehouse;
- receivables, due and overdue invoices;
- current stock, valuation, movement and low stock;
- returns by classification and reason;
- write-offs and promotional distributions;
- customer purchase history and statements;
- audit activity.

The dashboard should use a bounded set of aggregate queries and avoid loading full ledgers into the browser. If reporting volume grows, introduce materialized read models or a reporting worker without changing the source-of-truth transactions.

## 12. Notifications and Scheduled Work

Notification generation is event-oriented but can start with scheduled queries:

- due today;
- overdue;
- low stock/out of stock;
- payment received;
- approval pending.

Initial delivery:

1. Store an in-app notification.
2. Queue an email notification where tenant preferences allow it.
3. Record delivery status and failure reason.

SMS/WhatsApp belongs behind a provider abstraction and is not part of the initial implementation.

## 13. Environment and Secrets

Required server-side configuration:

- Supabase project URL.
- Supabase publishable/anon key for browser-safe client usage.
- Supabase service role key only in server/Edge Function environments.
- Application URL.
- Email provider configuration when enabled.

Secrets must be managed by the workspace/project secret store, never committed or exposed in client bundles.

Environments:

- Local/development Supabase project.
- Preview/staging environment.
- Production Supabase project.

Migrations are promoted in order. Production schema changes are never made manually outside migration history.

## 14. Testing and Quality Gates

Phase gates:

- TypeScript strict compilation.
- Lint and formatting.
- Unit tests for money, tax, due-date, permission and status-transition rules.
- Integration tests for posting transactions.
- RLS allow/deny tests for each important table.
- Cross-tenant negative tests.
- Duplicate submission/idempotency tests.
- Browser tests for critical workflows.
- Accessibility checks on forms and tables.

Minimum security scenarios:

1. Tenant A cannot select, insert, update or delete Tenant B data.
2. A user without `invoice.post` cannot post an invoice even if the UI is bypassed.
3. A posted invoice cannot be edited as a draft.
4. A defective return does not increase active stock.
5. A write-off cannot post without required approval/documentation.
6. A duplicate post request does not double-decrement stock.

## 15. Observability and Recovery

Log:

- request/correlation ID;
- tenant ID;
- actor ID;
- operation name;
- entity ID;
- duration;
- success/failure;
- safe error code.

Do not log secrets, full payment details or sensitive document contents.

Operational readiness includes:

- database backups/PITR appropriate to the production plan;
- documented restore procedure;
- migration rollback or forward-fix strategy;
- error monitoring;
- audit log retention policy;
- health check endpoint.

## 16. Explicit Non-Goals for MVP

- Full general ledger/accounting.
- Payroll.
- Manufacturing/MRP.
- Advanced warehouse automation.
- AI forecasting.
- Native mobile apps.
- Complex country-specific tax engines.
- Subscription payment collection.
- SMS/WhatsApp delivery.

These remain extension points, not reasons to overbuild the first release.

## 17. Architecture Acceptance Criteria

The architecture is considered implemented when:

- A second tenant can be provisioned without code changes.
- Every business read and write is tenant-scoped and RLS-protected.
- Critical inventory and receivable operations are transactional.
- Posted records are immutable except through explicit reversal/cancellation flows.
- Stock can be reconciled from the ledger.
- Storage paths and policies isolate tenant documents.
- Role/action permissions are enforced outside the UI.
- Audit records identify the actor, tenant, action and affected entity.
- The application can add a new tenant feature through configuration/feature flags.
