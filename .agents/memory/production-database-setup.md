---
name: Production database setup
description: Empty Railway business database policy and separation from authentication
---

Production must start with an empty database, not a copy of Replit development records. Create only essential workspace configuration needed to operate the app.

**Why:** The user explicitly selected “Start with an empty database.”

**How to apply:** Do not transfer development customers, products, invoices, payments, stock, or other business records without new permission.

The production business database is Railway Postgres, not Supabase Postgres. The authentication provider is a separate decision governed by the current MALO authentication policy.

**Why:** The user explicitly changed this hosting decision on 2026-11-04.

**How to apply:** Use only `DATABASE_URL` for application data and migrations. Run migrations against a new empty Railway database. Do not copy profiles or customer/stock/payment records from development; establish first-owner access through the current authentication policy.
