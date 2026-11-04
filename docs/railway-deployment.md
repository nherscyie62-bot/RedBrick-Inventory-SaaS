# MALO FOOD INDUSTRIES — Railway deployment

## Service layout

Use one Railway Postgres database, one API service, and one frontend service from this pnpm monorepo. Keep the **repository root** as the root directory for both app services; builds require shared `lib/` packages and the root lockfile.

Supabase supplies **Authentication only**. Business records live in Railway Postgres. No development business data is copied.

The frontend package is `@workspace/malo-inventory`. Its Replit-managed directory and immutable artifact ID retain their historical `artifacts/redbrick-inventory` identifier so existing preview links keep working. All customer-facing branding uses MALO. The `@workspace/` scope remains the workspace convention, not a legacy company name.

## Build and start settings

Install from the repository root using `pnpm install --frozen-lockfile`. Node 24 and pnpm 10 are specified in the root package.

| Setting | Express API | React frontend |
| --- | --- | --- |
| Build command | `pnpm --filter @workspace/api-server run build` | `pnpm --filter @workspace/malo-inventory run build` |
| Pre-deploy command | `pnpm --filter @workspace/db run migrate` | None |
| Start command | `pnpm --filter @workspace/api-server run start` | `pnpm --filter @workspace/malo-inventory run start` |
| Health check | `/api/healthz` | `/healthz` |

The frontend uses a Node HTTP server with `sirv`, not `vite preview`. It binds `0.0.0.0:$PORT`, serves `dist/public`, and supports SPA navigation without masking missing assets or `/api` requests.

Configure the commands in Railway's service settings. No deprecated Railway config-as-code files are added. Official guidance: https://docs.railway.com/reference/config-as-code and https://docs.railway.com/deployments/pre-deploy-command.

## Environment variable manifest — keys only

### API service — required

- `DATABASE_URL` — reference the Railway Postgres service's database URL. Never put it in frontend variables.
- `NODE_ENV` — production.
- `PORT` — supplied by Railway.
- `CORS_ORIGINS` — comma-separated exact public frontend origins, without paths or trailing slashes.
- `SUPABASE_URL` — existing Supabase **Auth** project.
- `SUPABASE_PUBLISHABLE_KEY` — Supabase public Auth key.
- `SUPABASE_SERVICE_ROLE_KEY` — server-only; needed for owner-managed invitations.
- `MALO_OWNER_EMAIL` — existing owner account; first sign-in bootstraps owner access in the empty business database.

### Frontend service — build-time

- `VITE_API_URL` — API's public origin only; do **not** append `/api`.
- `VITE_SUPABASE_URL` — same Auth project as the API.
- `VITE_SUPABASE_PUBLISHABLE_KEY` — public key from that Auth project.

### Frontend service — runtime / optional build settings

- `PORT` — supplied by Railway at runtime.
- `NODE_ENV` — production.
- `BASE_PATH` — optional; defaults to `/`.
- `RAILPACK_NODE_VERSION` — optional explicit runtime pin if overriding detection.

Vite variables are embedded at **build time**. Rebuild the frontend after changing API/Auth URLs or public keys. Never use a `VITE_`/`NEXT_PUBLIC_` prefix for service-role keys or database credentials.

Existing `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` remain supported for the Replit preview. The API also supports its existing public-key aliases (`SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`) and URL alias (`NEXT_PUBLIC_SUPABASE_URL`); prefer the canonical names above for new services.

### Optional API variables

- `LOG_LEVEL`
- `OBJECT_STORAGE_PROVIDER`
- `PRIVATE_OBJECT_DIR`
- `GOOGLE_APPLICATION_CREDENTIALS`
- `BLOB_READ_WRITE_TOKEN`
- `VERCEL_OIDC_TOKEN`
- `BLOB_STORE_ID`

Storage variables depend on the provider, not on the database. Existing adapters support Replit/GCS and Vercel Blob, not Railway local files or Railway buckets. Upload evidence must use a durable external provider with valid credentials before enabling uploads in Railway. GCS uses Application Default Credentials; `GOOGLE_APPLICATION_CREDENTIALS` points to a securely provisioned credential file, not its contents. Vercel storage keys are legacy optional storage credentials, never database connection selectors.

`DATABASE_URL` is the only application/migration database connection setting. `VERCEL`, `POSTGRES_URL`, `POSTGRES_PRISMA_URL`, and `SUPABASE_DATABASE_URL` do not select the application's database.

## Migration procedure

1. Add an **empty** Railway Postgres service.
2. Set the API's `DATABASE_URL` to a Railway service reference to that database.
3. Configure the API pre-deploy command above. On a first deployment it applies all three canonical SQL migrations.
4. The runner ignores non-migration files; uses a database advisory lock; applies each migration with its checksum-history insert in a transaction; skips matching applied migrations; and fails if an applied file changes.
5. The bootstrap creates MALO workspace settings only. It does not create test products, customers, invoices, stock, payments, users, or demo profiles.

Do **not** run the runner against an already-populated database lacking `malo_schema_migrations`. It deliberately does not auto-baseline an unknown schema. Take a backup and perform a reviewed baseline first. Never modify an applied SQL migration: add a new migration instead.

To verify from the workspace against a disposable database on the development Postgres server:

```sh
MALO_TEST_DATABASE=1 node --test lib/db/migrate.test.mjs
```

This creates and removes only its own uniquely named test database. Do not run that test against production.

## Cross-domain authentication and launch checklist

- Frontend requests retain the generated `/api` paths and prepend `VITE_API_URL`; when unset, Replit's same-origin proxy still works.
- Supabase bearer tokens are supplied through the existing Auth provider. Cross-domain API calls do not depend on shared-domain cookies.
- Set `CORS_ORIGINS` to the frontend's public origin(s). Do not use a wildcard. Command-line/server requests without an Origin header remain supported.
- Update the Supabase Auth Site URL and allowed redirect URLs for the final frontend domain, including password-reset/invitation callbacks used by the app. Keep self-signup disabled for this invite-only product.
- Use the same Supabase project for public and service-role keys. The previous verification attempt reported an invalid admin key; verify/replace it securely before testing invitations.
- Existing Supabase invitation metadata has read-only compatibility support; new invitations use MALO metadata.
- Confirm owner sign-in, member invitation, invoice posting, payment receipts, statements, and authorized tax-audit export after deployment.
- Choose/configure persistent evidence storage separately. An app/database deployment alone does not make uploads production-ready.

## Railway project setup

A private **MALO** project has been created, with the `production` environment. The following configuration is **staged only**, not running:

- `Postgres`: Railway PostgreSQL template with a persistent volume and Railway-generated credentials.
- `api-server`: API build/start commands, `/api/healthz`, and the database migration pre-deploy command.
- `malo-inventory`: frontend build command `PORT=3000 BASE_PATH=/ pnpm --filter @workspace/malo-inventory run build`, production start command without a hardcoded runtime port, and `/healthz`.
- All services are staged in `iad`, matching the database region.

Project ID: `b41add36-e9cf-47db-8fda-26fb6199efbd`.
Environment ID: `511addf2-22a4-4291-b865-b1384ebf5f9c`.

### Finish in Railway before deploying code

1. Open the MALO project's production environment.
2. Securely add these **shared variables** in Railway's environment settings, using keys from the same Supabase Auth project:
   - `SUPABASE_PUBLISHABLE_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
3. Review and apply the staged configuration in Railway. This provisions PostgreSQL and starts billable infrastructure; the two app services still have no source.
4. Generate a public Railway domain for **both** app services in Settings → Networking before deploying their code. If Railway cannot generate domains until the services exist, do this immediately after applying the staged resources.
5. Confirm these references resolve before uploading/building code:

| Service | Variable | Railway reference |
| --- | --- | --- |
| API | `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` |
| API | `CORS_ORIGINS` | `https://${{malo-inventory.RAILWAY_PUBLIC_DOMAIN}}` |
| API | `SUPABASE_PUBLISHABLE_KEY` | `${{shared.SUPABASE_PUBLISHABLE_KEY}}` |
| API | `SUPABASE_SERVICE_ROLE_KEY` | `${{shared.SUPABASE_SERVICE_ROLE_KEY}}` |
| Frontend | `VITE_API_URL` | `https://${{api-server.RAILWAY_PUBLIC_DOMAIN}}` |
| Frontend | `VITE_SUPABASE_URL` | `${{api-server.SUPABASE_URL}}` |
| Frontend | `VITE_SUPABASE_PUBLISHABLE_KEY` | `${{shared.SUPABASE_PUBLISHABLE_KEY}}` |

The existing non-secret Supabase URL and owner email were copied into the staged API configuration. Secret values were not read or transferred. Shared-key references remain unresolved until those shared variables are added. Domain references remain unresolved until public domains are generated. Do not deploy with unresolved references.

### Upload from this workspace

The Railway CLI is installed. The connected Railway integration authorizes service configuration, but **does not log the terminal CLI in**. In the workspace Shell, run:

```sh
railway login --browserless
railway link --project b41add36-e9cf-47db-8fda-26fb6199efbd --environment production
```

After the variables/domains above are configured and Postgres is healthy, trigger the deployments yourself from the repository root:

```sh
railway up --service api-server
# Wait for API build, migration, and health check success before continuing.
railway up --service malo-inventory
```

`.railwayignore` excludes local environment files, workspace metadata, attachments, dependencies, and build output from CLI uploads. Source code and the canonical SQL migrations remain included.

Finally, update Supabase Auth redirect URLs to the frontend's generated domain and verify sign-in/invitations. No Git push or live deployment has been triggered by the agent, and the development database is unchanged.
