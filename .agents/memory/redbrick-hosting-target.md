---
name: MALO hosting target
description: Railway application hosting and Postgres with Supabase Authentication.
---

Use Railway for application hosting and Railway's built-in PostgreSQL for business data. Keep Supabase for Authentication. Do not deploy to Vercel.

**Why:** The user explicitly selected Railway Postgres and Supabase Auth on 2026-11-04, superseding the earlier Supabase database hosting plan.

**How to apply:** Prepare separate frontend/API Railway services against a new empty business database. Do not copy development records or replace the existing development connection as part of preparation. Deployments still require user action.
