---
name: RedBrick credit note policy
description: Accounting treatment for invoice-applied and account-level credit notes.
---

Use a credit note for a post-invoice price correction or customer allowance; keep discounts agreed before posting on the draft invoice. A posted credit note is immutable and can only be corrected by a reasoned reversal.

Invoice-applied credits reduce the selected invoice balance and the customer's outstanding balance. Account-level credits are allowed only against the unlinked carried-forward portion of the customer balance; they do not alter an invoice. Credit notes never change inventory or record cash. Product returns remain in the Returns workflow and must not be credited twice.

Customer statements show invoice discounts as separate credits against gross invoice debits, so the net equals the posted invoice total. Show invoice-applied credit notes and reversals by their exact invoice allocations; keep account-level credits separate.

Reports count invoice discounts and issued credit notes by their issue dates, and credit-note reversals by reversal date. Net credit-note impact subtracts reversals; return credits remain in the separate Returns report. Posted sales are already net of invoice discounts.

**Why:** the user asked for standard credit-note handling, including account-level credits when no matching invoice exists, and explicitly requires discounts and invoice credits to appear on the customer statement.

**How to apply:** preserve the audit trail, keep invoice and account-level credits distinct, ensure statements reconcile to the current customer balance, and keep reports clear about event-date and return-credit treatment.
