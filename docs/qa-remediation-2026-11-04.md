# MALO QA remediation — 2026-11-04

This follows the baseline findings in `qa-report-2026-11-04.md`; that report is
retained as the record of the original failures.

## Code corrections

- Historical return cost now restores the fixed-point money scale before
  dividing by quantity. Both resellable and defective returns consume this
  shared cost. Weighted/fractional and half-up rounding regressions were added.
- A final Express error handler returns safe JSON for parser/oversize and
  unexpected errors, preserves error HTTP statuses, and supplies a request ID.
  Raw bodies, database messages, and stacks are not exposed in the response or
  copied into the handler's logs.
- Sign-in containers and Clerk cards can shrink to the available mobile width.
- Protected workspace pages wait for a successful tenant-context response,
  rather than displaying a generic Operator dashboard after an access denial.
  Access problems distinguish expired sessions, unverified email, invitation/
  owner authorization, and temporary service failures. Retry and sign-out
  actions are available.
- API consumers wait until the current Clerk session's token getter is bound.
  Backend verification and invitation restrictions remain enforced.
- A subsequent write-off browser check exposed raw BigInt quantities in its
  audit JSON, causing the transaction to roll back. The audit now records exact
  decimal strings through a tested serializer; stock and approval rules are
  unchanged.
- Write-off reversal also exposed development schema drift: the live status
  check omitted `reversed`, despite the declared schema allowing it. Only that
  development constraint was aligned. A new forward migration aligns external
  installations without editing applied migrations or changing business rows.

## Automated verification

- Initial combined `pnpm test`: **53 passed, 0 failed** (42 API cases, 11 frontend
  cases). After the write-off audit correction, the API suite passed **43/43**.
  The unchanged frontend suite remains **11/11**, for **54 current passing cases**.
- Fresh temporary PostgreSQL migration integration: **1 passed**, verifying four
  migrations, rerun idempotence, reversal status support, checksum-drift
  rejection, and no copied business records. Total automated cases: **55 passed**.
- `pnpm run typecheck`: passed across the workspace.
- API and frontend production builds: passed.
- Mobile 390px screenshot: card, inputs, buttons, and text fit the viewport.
- Browser owner access: tenant context 200 and dashboard loaded.
- Browser uninvited access: context 403 and dedicated access explanation, without
  financial navigation.
- Fresh product `SKU-0006`, invoice `MALO-00013`, return `RET-00006`: receiving
  10 units at cost 100, issuing 2, and returning 1 resulted in stock 9 at average
  cost 100. Return movement cost was 100 and customer/invoice balance was 120.
- Write-off `WOF-00001`: pending stock stayed 9, approval reduced it to 8 at cost
  100, and reversal restored 9 at cost 100. Customer balance remained 120.
  Approval and reversal details remain in history. Duplicate approval was not
  available in the UI; a second approval request was not sent.
- Initial write-off submission and reversal failures rolled back safely before
  their respective fixes. Focused follow-ups passed without repeating the
  successful invoice/return journey or modifying historical QA fixtures.
- Public sign-in browser measurements passed at 320px and 390px: document/body/
  root widths matched the viewport and visible controls were not clipped.

### Remaining review items

- Existing returns recorded before the valuation fix were not rewritten.
  Financial corrections require a reviewed, auditable repair.
- Minor wording: an invoice reduced by a return/credit can be labelled
  “partially paid” with no cash received. Consider “partially settled” to
  distinguish settlement from cash payments; balances in the tested flow
  were correct.

## Railway dashboard diagnosis

A read-only production investigation found repeated HTTP 403 responses from
tenant context and dashboard endpoints, not a server/database outage. Frontend,
API, and PostgreSQL were online; the bounded HTTP window contained no 5xx.

The existing API denies an unverified primary email or an identity without an
owner match/invited workspace profile. The logs do not disclose which exact
branch applies. The owner supplied the intended account separately; no personal
email is recorded here. After explicit approval, `MALO_OWNER_EMAIL` was updated
on the production Railway API service. Its redeploy succeeded and the service
returned Online with one healthy replica and no pending work. This does not
bypass Clerk email verification or remove existing database owners.

The intended account's actual production sign-in was not impersonated or
verified through a browser here; the owner must use their own verified account.

The code changes must reach Railway through the repository's normal release
path. Changing the production owner configuration does not upload local source.

## Historical-data boundary

The return calculation fix applies to subsequent operations. No old movements,
warehouse balances, or posted accounting history were silently rewritten.
Previously affected returns, including the deliberately retained development
QA record, require review and an approved auditable correction process.
