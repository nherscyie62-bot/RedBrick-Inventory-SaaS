---
name: Production database setup
description: Clean production data policy and Supabase connectivity constraint
---

Production must start with an empty database, not a copy of Replit development records. Create only essential workspace configuration needed to operate the app.

**Why:** The user explicitly selected “Start with an empty database.”

**How to apply:** Do not transfer development customers, products, invoices, payments, stock, or other business records without new permission.

Use a Supabase pooler URI for setup from this environment rather than the direct database endpoint.

**Why:** The direct endpoint resolved only to IPv6, while repeated PostgreSQL connections failed with ENOTFOUND even though an independent DNS lookup succeeded. No Supabase schema writes were performed.

**How to apply:** Request an updated URI through the secure secrets flow; never print credentials or a connection string. Confirm connectivity and inspect existing tables before creating schema.
