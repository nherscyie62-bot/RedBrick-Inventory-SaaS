# Supabase production setup

The Vercel integration now syncs Supabase connection variables to the existing
Vercel project. The API reads the pooled `POSTGRES_URL` variable at runtime;
Replit development continues using its own `DATABASE_URL`.

## Initialize the empty production database

Run these SQL files, in order, in the Supabase SQL Editor:

1. `migrations/20261028143125_initial_schema.sql`
2. `migrations/20261028150000_bootstrap_workspace.sql`

This creates the app tables, enables row-level security on them, and creates
only the RedBrick tenant and its settings. It intentionally does not copy
development customers, products, invoices, payments, inventory, or other
business records. The owner profile and membership are created on the owner's
first successful sign-in.

The API is the only application path to the database. Do not expose
`POSTGRES_URL`, `POSTGRES_PRISMA_URL`, or `SUPABASE_SECRET_KEY` to browser code.

## Preview deployments

The Supabase integration currently targets both Vercel Preview and Production.
Before using previews against business data, enable Supabase Branching for
Vercel or configure a separate preview database. Do not let preview builds
write to the production database.
