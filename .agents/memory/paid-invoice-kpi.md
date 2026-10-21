---
name: Paid-invoice KPI semantics
description: Business definition of the dashboard's monthly paid-invoice count.
---

The Paid Invoices KPI counts distinct invoices that are currently fully paid and have at least one allocated receipt dated in the current calendar month. Multiple receipts against one invoice count once; partially paid invoices and unallocated account credits do not count.

**Why:** Recent activity is capped and counts payment events, not invoices. Receipt dates provide the monthly period, while invoice status excludes partial balances.

**How to apply:** Keep the KPI based on the payment/allocation ledger rather than dashboard activity items. If credit-only settlements should be included later, model and report them explicitly rather than treating them as cash receipts.
