# MALO FOOD INDUSTRIES — Railway deployment

## Service layout

Use one Railway Postgres database, one API service, and one frontend service from this pnpm monorepo. Keep the **repository root** as the root directory for both app services; builds require shared `lib/` packages and the root lockfile.

Clerk supplies sign-in and invitation emails. Business records and MALO roles live in Railway Postgres. No development business data is copied.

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

The frontend build generates Brotli and gzip versions of JavaScript/CSS assets.
Use the documented `start` command so the production server can negotiate these
files and cache fingerprinted assets immutably, while HTML remains revalidated.
The branded startup screen is included in the initial HTML and continues during
sign-in/session and workspace loading; it never adds a forced waiting period.
Startup-delivery changes require a fresh frontend build/deployment, not an API
restart. Browser/device sign-in timing still needs to be measured separately
from server response time.

Configure the commands in Railway's service settings. No deprecated Railway config-as-code files are added. Official guidance: https://docs.railway.com/reference/config-as-code and https://docs.railway.com/deployments/pre-deploy-command.

## Environment variable manifest — keys only

### API service — required

- `DATABASE_URL` — reference the Railway Postgres service's database URL. Never put it in frontend variables.
- `NODE_ENV` — production.
- `PORT` — supplied by Railway.
- `CORS_ORIGINS` — comma-separated exact public frontend origins, without paths or trailing slashes.
- `CLERK_SECRET_KEY` — server-only key from the external Clerk instance.
- `CLERK_PUBLISHABLE_KEY` — public key for that same Clerk instance; used to verify the app configuration.
- `MALO_OWNER_EMAIL` — existing owner account; first sign-in bootstraps owner access in the empty business database.

### Frontend service — build-time

- `VITE_API_URL` — API's public origin only; do **not** append `/api`.
- `VITE_CLERK_PUBLISHABLE_KEY` — public key from the same external Clerk instance as the API.

### Frontend service — runtime / optional build settings

- `PORT` — supplied by Railway at runtime.
- `NODE_ENV` — production.
- `BASE_PATH` — optional; defaults to `/`.
- `RAILPACK_NODE_VERSION` — optional explicit runtime pin if overriding detection.

Vite variables are embedded at **build time**. Rebuild the frontend after changing API/Auth URLs or public keys. Never use a `VITE_`/`NEXT_PUBLIC_` prefix for service-role keys or database credentials.

Supabase Auth is no longer used by the application. Do not add Supabase Auth keys to Railway. Keep `DATABASE_URL` pointed at Railway Postgres.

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
3. Configure the API pre-deploy command above. On a first deployment it applies all canonical SQL migrations.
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
- The frontend sends Clerk session tokens as bearer tokens to the separate API service; cross-domain calls do not depend on shared-domain cookies.
- Set `CORS_ORIGINS` to the frontend's public origin(s). Do not use a wildcard. Command-line/server requests without an Origin header remain supported.
- In the external Clerk dashboard, add the Railway frontend domain as an allowed application origin and redirect URL. Invite links return to `/sign-up` and include Clerk's invitation ticket.
- Set the API's `CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY`, and the frontend's build-time `VITE_CLERK_PUBLISHABLE_KEY`, all from the same external Clerk instance.
- Keep self-registration closed in the Clerk dashboard. The app only exposes account creation when the Clerk invitation ticket is present; workspace roles and access still come from Railway Postgres.
- Confirm owner sign-in, member invitation, invoice posting, payment receipts, statements, and authorized tax-audit export after deployment.
- Choose/configure persistent evidence storage separately. An app/database deployment alone does not make uploads production-ready.

### Adding teammates who already have Clerk accounts

Use **MALO Settings → Team access → Add teammate** as the MALO owner, even if
the person was already added in the Clerk dashboard. Clerk roles alone do not
create MALO workspace access. Enter the person's exact verified primary sign-in
email. New accounts receive a signup invitation (`pending`); existing verified
accounts are linked to a MALO member profile and membership (`active`) without
another signup email. They can then select **Check access again** or sign in.

This grants the existing workspace-member permissions, not MALO owner access.
The owner email is not a team-membership list: never change `MALO_OWNER_EMAIL`
to resolve a teammate's access problem. Deploy both API and frontend updates
before retrying an invitation that previously failed because the account
already existed. No schema migration or account deletion is needed for this fix.
In **Settings → Existing teammates**, the workspace owner can change an active
or invited teammate between Admin and Member. Each change updates the database
role and module access together and records an audit entry. The owner role is
protected from changes, and Admins cannot promote existing accounts.

### Per-teammate operational modules

The owner can choose **Edit access** under **Settings → Existing teammates**,
select Admin or Member, then choose from Overview, Inventory, Invoices, Credit
notes, Payments, Customers, Products, Warehouses, Returns, Write-offs, Marketing,
and Reports. Review and confirm saves the role and module allowlist together.
Pending invitations can be edited before first sign-in.

- Existing accounts retain their previous operational access until explicitly
  configured, preventing an unexpected lockout during rollout.
- New owner-created invitations start with no modules selected; choose the
  intended modules before adding the teammate. An empty allowlist is valid.
- Admins can still invite Members but cannot customize module grants. Those
  invitations inherit no more operational access than the inviting Admin has.
  Existing active/pending access must be changed through the owner-only editor,
  not overwritten by sending another invitation.
- Module grants allow the workflow's operations and necessary read-only
  supporting data. For example, Invoices can read customer/product/warehouse
  lookups without allowing catalogue-management pages or writes. Payment and
  credit workflows can read customer-facing invoices, never private tax audits.
- Overview and Reports deliberately provide cross-module aggregate visibility.
  Do not grant these modules to someone who must not see company-wide totals.
- Role authority remains separate: Admins retain company-setting edits and
  Member invitations, even with no operational modules. The Owner retains all
  modules and exclusive tax-audit access. A module checkbox never grants Admin
  or Owner authority.
- The API checks the current database role and grants on every request. Open
  browser sessions refresh access on navigation/focus and every 30 seconds,
  clear stale business-query data when access changes, and block disallowed
  pages, search results, shortcuts and direct API calls.
- Grants survive sign-in, invitation acceptance, and later role-only changes.
  Audit records include the actor, previous role/modules and new role/modules.

No schema migration or Clerk configuration change is required for module
access; it uses the existing database-backed permission storage. Deploy the API
first, then the frontend so their contracts match. No production grants
are changed merely by deploying this release.

## Railway project setup

The **MALO** project has a `production` environment with these resources. Service provisioning and source deployment are separate steps; use `railway status` to check their current runtime state.

- `Postgres`: Railway PostgreSQL template with a persistent volume and Railway-generated credentials.
- `api-server`: API build/start commands, `/api/healthz`, and the database migration pre-deploy command.
- `malo-inventory`: frontend build command `PORT=3000 BASE_PATH=/ pnpm --filter @workspace/malo-inventory run build`, production start command without a hardcoded runtime port, and `/healthz`.
- App services are configured in `iad`, matching the database region.

Project ID: `b41add36-e9cf-47db-8fda-26fb6199efbd`.
Environment ID: `511addf2-22a4-4291-b865-b1384ebf5f9c`.

Generated service URLs:

- Frontend: `https://malo-inventory-production.up.railway.app`
- API: `https://api-server-production-2cd8.up.railway.app`

Both domains route to port `8080`, and both services have runtime `PORT=8080`. A registered domain does not mean the application has been deployed or passed its health check.

### Finish in Railway before deploying code

1. Open the MALO project's production environment.
2. Add the external Clerk keys to Railway: `CLERK_SECRET_KEY` and `CLERK_PUBLISHABLE_KEY` on the API service, plus `VITE_CLERK_PUBLISHABLE_KEY` on the frontend service. Add the frontend key before its build, because Vite embeds it at build time.
3. Confirm Postgres is healthy. Review any pending source changes separately. Applying a GitHub repository/branch connection can trigger a build of the GitHub revision rather than the local workspace code. Do not blindly apply it when using CLI uploads.
4. Confirm the two public Railway domains listed above are present in Settings → Networking.
5. Confirm these references resolve before uploading/building code:

| Service | Variable | Required mapping |
| --- | --- | --- |
| API | `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` |
| API | `CORS_ORIGINS` | `https://malo-inventory-production.up.railway.app` |
| API and frontend | `PORT` | `8080` |
| Frontend | `VITE_API_URL` | `https://api-server-production-2cd8.up.railway.app` |
| Frontend | `VITE_CLERK_PUBLISHABLE_KEY` | Set from the external Clerk instance |

The URL mappings and runtime ports above were saved with deployments skipped. Clerk keys must be added securely by the owner. Keep `MALO_OWNER_EMAIL` and the Railway database reference configured; never copy development business records into production. Do not deploy with unresolved references. After the Clerk-based release is confirmed, remove obsolete Supabase Auth variables from both Railway services; do not remove the Railway database connection.

### Upload from this workspace

The frontend is also connected to the GitHub repository's `main` branch. A successful push containing the updated code can trigger its Railway deployment; a CLI upload is not additionally required in that case. Wait for the latest deployment to succeed before checking the public page.

The current standalone Railway CLI is installed in the ignored `.local/bin` directory. Put that directory first on PATH so the Shell does not use the older system CLI. The connected Railway integration authorizes service configuration, but **does not log the terminal CLI in**.

A project-scoped `RAILWAY_TOKEN` is saved in workspace Secrets for MALO's production environment. The CLI identifies the project/environment from this token; no interactive login or project link is required. Never print the token. From the repository root in the workspace Shell, run:

```sh
export PATH="$PWD/.local/bin:$PATH"
railway status
```

After the variables/domains above are configured and Postgres is healthy, trigger the deployments yourself from the repository root:

```sh
railway up --service api-server
# Wait for API build, migration, and health check success before continuing.
railway up --service malo-inventory
```

`.railwayignore` excludes local environment files, workspace metadata, attachments, dependencies, and build output from CLI uploads. Source code and the canonical SQL migrations remain included.

Finally, configure the generated frontend domain in the external Clerk instance as required, rebuild the frontend after adding its publishable key, and verify owner sign-in and invitation acceptance. Creating domains and saving URL settings does not upload code or run database migrations; those happen during deployment.

### A sign-in page with no form

If the branded page loads but the form does not, inspect the browser console for Clerk script-loading errors. The frontend must use the configured external `VITE_CLERK_PUBLISHABLE_KEY` unchanged; it must not derive a Clerk instance from the Railway hostname.

If the script URL is `https:///npm/...` with no hostname, the deployed Clerk configuration does not provide a usable frontend API host. Replace the frontend's publishable key with the complete value from the intended external Clerk application's API keys page, not a placeholder or a Replit preview key. Confirm that the API's Clerk keys belong to the same application and environment. Do not paste keys into chat or disable TLS checks.

After updating frontend code or this build-time key, upload the current source again with `railway up --service malo-inventory`. A restart or redeployment of an older source snapshot will not include the workspace fix. No API redeployment or database migration is required for a frontend-only correction.

### External Clerk production domain

Moving the application from Vercel to Railway does not move the Clerk instance's primary domain. A valid production key may still load authentication scripts from the previous hosting domain.

For production, Clerk's documented prerequisites include a domain you own and the ability to add its DNS records. Configure the intended domain in the existing external Clerk production instance, complete its DNS/TLS setup, and update the newly generated publishable key in both Railway services. Update social-provider redirects if applicable. A domain change can cause downtime during DNS propagation; review it with the owner before applying it.

If a custom domain is not ready, the external Clerk development instance can be used for temporary testing with a matching development key pair, but that is not a production-ready substitute. Development and production instances have separate user stores.

References: [Clerk production prerequisites](https://clerk.com/docs/deployments/overview) and [changing a production domain](https://clerk.com/docs/guides/development/deployment/changing-domains).
