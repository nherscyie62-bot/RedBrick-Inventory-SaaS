---
name: Invoice draft edit policy
description: Rules for editing invoices without rewriting posted stock and receivables history.
---

Only draft invoices are editable or deletable, and only workspace owners and admins may delete drafts. Draft deletion must lock and recheck status, reject linked payments, credits, or returns, remove only draft invoice data, and audit the removed invoice. Once posted, invoice headers and lines stay locked and cannot be deleted; corrections use an auditable credit note and replacement invoice.

**Why:** Posting updates inventory and customer receivable history, so changing or deleting an issued invoice would make those ledgers inconsistent. The user chose owner/admin-only draft deletion and credit-note correction for posted invoices.

**How to apply:** Keep invoice edit/delete endpoints limited to drafts and transactional. Before deleting, reject financial or return references and preserve a deletion audit snapshot. Correct posted transactions with credit notes rather than rewriting the original.
