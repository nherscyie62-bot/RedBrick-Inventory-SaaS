# MALO FOOD INDUSTRIES

Multi-tenant inventory, sales and receivables operations software for companies managing physical goods across warehouses.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server
- `pnpm --filter @workspace/malo-inventory run dev` — run the web app
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Required env: `DATABASE_URL` — Postgres connection string

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- Web: React + Vite + TypeScript
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- `architecture.md` — product architecture, tenancy/security model and transaction rules
- `implementation-plan.md` — phased delivery plan and acceptance gates
- `lib/api-spec/openapi.yaml` — source of truth for API contracts
- `lib/db/src/schema/malo.ts` — core database schema
- `artifacts/api-server/src/routes/` — API route modules
- `artifacts/redbrick-inventory/src/` — web app shell and product screens
- `artifacts/redbrick-inventory/src/index.css` — shared visual tokens

## Architecture decisions

- The product is tenant-first: MALO is the configured business, not a separate UI branch.

## Railway deployment

- Target: Railway Postgres for business data; the owner's external Clerk instance handles invite-only authentication.
- Frontend package: `@workspace/malo-inventory`; its historical Replit artifact directory/ID stay stable.
- See `docs/railway-deployment.md` for exact commands, environment keys, migration safeguards, and outstanding production prerequisites.
- Use the checksum-tracked migration runner on an empty Railway database, not `push-force`; never copy development records.
- Critical API reads include `tenant_id` explicitly; posting operations will move into transactional domain functions as inventory is added.
- The API contract is OpenAPI-first and generated hooks are consumed by the web app.
- The first workspace slice uses the provided PostgreSQL database with Drizzle; provider-specific Supabase services stay behind explicit future integration boundaries.
- Posted inventory and financial records are designed to be immutable; corrections use reversal/adjustment records.

## Product

The development slice provides a live operations dashboard, tenant context/settings, customers, products, warehouses, an inventory movement ledger, printable invoice drafts with atomic stock-deducting posting, and customer receipts with invoice allocations, payment history and printable running-balance statements. Returns are linked to posted invoice lines and issue account credits while classifying returned stock as resellable or defective. Write-off requests require private supporting evidence and an approval, rejection or reversal action; promotional stock distributions are costed, audited and reversible. Reporting remains an entry point for later development. Receipts record payments received by staff; this is not an online payment gateway.

## User preferences

No standing user preferences have been recorded.

## Gotchas

- Run API codegen after changing `lib/api-spec/openapi.yaml`.
- Run the API and web workflows through their managed artifact workflows rather than root-level dev commands.
- Do not add client-side direct writes for inventory or receivables posting.

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
- See `architecture.md` before changing tenant or transaction boundaries
