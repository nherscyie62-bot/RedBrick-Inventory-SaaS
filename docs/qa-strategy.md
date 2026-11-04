# MALO practical QA strategy

## Risk order and release gate

1. **P0 — accounting and stock integrity:** invoice draft/post, stock deduction,
   discount, receipt allocation, credit note/reversal, and customer statements.
   Monetary balances must reconcile, and repeated actions must not duplicate
   their effects.
2. **P1 — access and auditability:** anonymous and uninvited access, owner-only
   tax audits/settings, immutable posted invoices and credits, and traceable
   returns/write-offs.
3. **P1 — reliable failures:** invalid inputs must not change records; failed
   requests must not appear to be successful empty ledgers.
4. **P2 — presentation and delivery:** MALO documents, GHS, inclusive clean
   totals and tax-rate-only customer displays, responsive controls, SPA routes,
   static assets, CORS, and loading/empty states.

Do not call a release production-ready while a critical journey is failed or
blocked. Successful builds and HTTP 200 health responses are not evidence that
customer accounts reconcile.

## Repeatable automated commands

Use Node 24+ and pnpm:

```sh
pnpm run test:unit
pnpm test
pnpm run typecheck
```

- `test:unit` checks financial precision, tax reconciliation, calendar inputs,
  CORS configuration, and Clerk key configuration.
- `test` builds the API and frontend, then runs unit tests, isolated API HTTP
  integration tests, and production frontend-server delivery tests. Both
  packages run even when one fails; the overall command must fail on a failure.
- The API test runner uses the existing esbuild dependency to resolve the
  application's TypeScript imports. It does not rewrite production imports.
- API HTTP tests start a separate local process with synthetic Clerk fixtures
  and an unreachable dummy database. They cannot authenticate users or modify
  business records.
- Frontend-server tests cover delivery and route fallback, not React
  hydration, authenticated UI behavior, or successful Clerk sign-in.

## Browser acceptance journeys

Run against development only, using a unique `QA_<suffix>` prefix. Use the
configured owner through the approved Clerk testing flow. Never bypass
authorization in production code just to establish a test session.

### Customer-account settlement

1. Create a Retail QA customer with opening balance 0 and automatic account code.
2. Create a QA product priced at GHS 120 with automatic SKU and stock 0.
3. Receive 10 units once, at unit cost GHS 100, into an active warehouse.
4. Draft an invoice for 2 units with a 10% discount: gross 240, discount 24,
   inclusive total 216. Reopen it and verify the discount persists.
5. Reject zero quantity. Post once: stock 8, customer receivable 216.
6. Reject duplicate posting and edits of the posted invoice without changing stock.
7. Record and allocate a receipt of 116: invoice/customer balance 100.
8. Apply a credit note of 50: balance 50, stock still 8.
9. Statement must reconcile `240 - 24 - 116 - 50 = 50`.
10. Reverse the credit with a reason: balance 100; retain the original audit
    history and keep stock 8.
11. Reject over-allocation and over-credit with balances unchanged.
12. Invoice and receipt previews must show MALO branding and GHS. The customer
    invoice must show tax rates, but not separate tax monetary amounts.

### Inventory exceptions

Use test-owned records. Post an unpaid invoice, return part of its quantity,
and verify the exact proportional credit and selected stock condition. Reject
returns above the remaining returnable quantity. Submit, approve, and reverse
a write-off; each effect must occur once and never create a cash receipt.

Verify valuation as well as quantity: returning a unit originally issued at
cost 100 must restore cost 100, not selling price 120 or a differently scaled
value. With all units originally at cost 100, the warehouse average must remain
100. Stop dependent write-off tests if this invariant fails.

### Access, failure states, and responsive behavior

- Anonymous private routes must require sign-in.
- A verified but uninvited identity must be denied workspace access.
- Verify owner-only tax audit/settings with an owner and an invited non-owner
  when an appropriate isolated member fixture is available.
- Delay a read request to verify loading UI. Return HTTP 500 or abort it to
  verify an explicit error and recovery, not a false “no records” state.
- Check an empty search/filter independently of failed API requests.
- Check desktop and a 390px-wide viewport: navigation, form submission,
  horizontally scrollable financial tables, document dialogs, and close/print
  controls must remain reachable.
- Restore intercepted requests and the original viewport afterward.

## Database and external-service safety

- Do not run financial mutations against Railway production for QA.
- Do not send real invitations, customer messages, or external payments.
- Keep posted QA accounting history auditable; do not hard-delete ledger rows
  as a cleanup shortcut.
- If a mutation's outcome is unknown, verify its reference/record first.
  A browser reload or missing toast does not prove the transaction failed.
- Do not edit runtime/configuration files while a browser journey is running;
  a reload can invalidate the test session and cached tenant context.

`lib/db/migrate.test.mjs` creates and drops a temporary database. It is outside
the default suite and requires an explicitly approved isolated PostgreSQL
server with `MALO_TEST_DATABASE=1`. Do not point it at a production or shared
business database. Actual database outage/rollback/concurrency tests require
this isolated environment; an unreachable dummy database in anonymous HTTP
tests is not equivalent to testing authenticated transaction failures.
