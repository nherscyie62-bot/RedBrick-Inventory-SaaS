# Supabase production setup

The Vercel integration now syncs Supabase connection variables to the existing
Vercel project. The API reads the pooled `POSTGRES_URL` variable at runtime;
Replit development continues using its own `DATABASE_URL`.

## Initialize the empty production database

Run these SQL files, in order, in the Supabase SQL Editor:

1. `migrations/20261028143125_initial_schema.sql`
2. `migrations/20261028150000_bootstrap_workspace.sql`

This creates the app tables, enables row-level security on them, and creates
only the workspace tenant and its settings; the subsequent MALO migration sets its current branding. It intentionally does not copy
development customers, products, invoices, payments, inventory, or other
business records. The owner profile and membership are created on the owner's
first successful sign-in.

The API is the only application path to the database. Do not expose
`POSTGRES_URL`, `POSTGRES_PRISMA_URL`, or `SUPABASE_SECRET_KEY` to browser code.

## Automatic production migrations

`.github/workflows/supabase-migrations.yml` applies new migrations when files
under `supabase/migrations/` change on `main`. It can also be started manually
from GitHub Actions with **Run workflow**. It previews pending migrations
before applying them and serializes runs so two production migrations cannot
overlap.

Before the workflow can run, configure these values in the GitHub repository:

- Actions variable `SUPABASE_PROJECT_ID`: the project reference from the
  Supabase project URL.
- Actions environment secret `SUPABASE_ACCESS_TOKEN`: a Supabase personal
  access token scoped to this project. Grant the read permissions required by
  `supabase link` for Project Settings, API Keys, and API Key Secrets.
- Actions environment secret `SUPABASE_DB_PASSWORD`: the database password
  for this Supabase project.

Create a GitHub environment named `production` to scope the secrets. You can
also require an approval for jobs that target this environment in the
repository's environment protection settings. Never put these credentials in
the repository or in workflow YAML.

The workflow runs on pushes to `main`, not pull requests, so production
credentials are never exposed to untrusted PR code. It only applies migrations
that Supabase has not recorded as applied. If the SQL files were previously
run manually in the Dashboard, check Supabase migration history before the
first workflow run; the CLI needs its migration history to match the schema.

## Preview deployments

The Supabase integration currently targets both Vercel Preview and Production.
Before using previews against business data, enable Supabase Branching for
Vercel or configure a separate preview database. Do not let preview builds
write to the production database.
