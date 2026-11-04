---
name: MALO hosting target
description: Railway application hosting and Postgres with external Clerk Authentication.
---

Use Railway for application hosting and Railway's built-in PostgreSQL for business data. Use the owner's external Clerk instance for Authentication. Do not deploy to Vercel.

**Why:** The user selected Railway for hosting and later chose their own Clerk instance rather than Supabase Auth.

**How to apply:** Keep separate frontend/API Railway services against Railway Postgres. Do not copy development records or replace the existing development connection as part of preparation. Deployments still require user action.
