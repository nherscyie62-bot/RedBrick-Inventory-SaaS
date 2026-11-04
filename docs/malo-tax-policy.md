# MALO invoicing and internal tax records

Business identity: **MALO FOOD INDUSTRIES**. Customer financial documents use the supplied MALO logo.

## Inclusive prices

For new invoices and saved draft edits dated on or after 1 January 2026, the line unit price is tax-inclusive. Sum rounded line values, deduct the invoice discount, and retain that result as the customer's clean total. Do not add taxes to that total.

Ghana's 2026 standard policy uses a common net base:

- GETFund: 2.5%
- NHIL: 2.5%
- VAT: 15%
- Net base = discounted inclusive total / 1.20.

Source: https://gra.gov.gh/domestic-tax/tax-types/vat/ (checked 4 November 2026).

Component amounts are calculated using integer arithmetic, rounded half-up to four decimal places. The net amount absorbs the rounding residual so net plus all components exactly equals the inclusive total. Internal audit views retain four decimal places, not merely display-rounded cents.

The existing `tax_amount` field is a **legacy additive surcharge**, not the internal tax liability. It is zero for inclusive invoices, preventing existing statements and returns from adding included taxes a second time. Actual internal amounts are stored separately in `invoice_tax_snapshots`.

## Audit controls

Snapshots store the policy identifier, currency, rates, net, component amounts, inclusive total, rounding policy and calculation time. Draft edits update the snapshot transactionally with invoice lines and totals. Posting freezes it. A database trigger rejects mutations for posted invoices. Row-level security and revoked anonymous/authenticated grants prevent direct browser access.

Only the workspace owner can access the internal tax-audit endpoint and the invoice screen's audit section/CSV export. Customer invoice responses do not contain component amounts; the internal section is never mounted into the print/PDF root.

Legacy posted invoices retain their numbers, totals, payments, credits and balances. They have no fabricated tax snapshot and are explicitly identified as legacy in the internal viewer. Saving a legacy draft converts it to inclusive pricing, as explained in the draft form.

## Deployment

Apply `supabase/migrations/20261104120000_malo_invoice_tax.sql` to each target database before starting this version. It is additive; it does not recalculate historical financial records. It also migrates workspace company names and the prefix for future invoice numbers. There is no automatic production migration or deployment.

## Compliance limitations

This implements the requested standard-rated calculation and simplified customer layout, **not GRA certification, filing, E-VAT integration, or a guarantee against penalties**. GRA guidance describes statutory invoice tax fields, including a total tax field; the requested rates-only customer display requires an accountant's approval before use as a statutory VAT invoice. Also confirm business VAT registration and the tax treatment of food products: exempt/zero-rated and mixed-tax invoices are not supported by this standard-rate workflow.

Credit notes and returns retain their existing monetary adjustment workflows. They do not currently generate separate component-level statutory tax adjustment records; an accountant must reconcile them with the original invoice snapshots when preparing returns.
