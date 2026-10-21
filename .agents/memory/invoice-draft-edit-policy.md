---
name: Invoice draft edit policy
description: Rules for editing invoices without rewriting posted stock and receivables history.
---

Only draft invoices are editable. Once posted, invoice headers and lines stay locked; corrections should use a separate adjustment or reversal flow rather than rewriting the original invoice.

**Why:** Posting updates inventory and customer receivable history, so changing an issued invoice would make those ledgers inconsistent.

**How to apply:** Keep invoice edit endpoints limited to drafts and transactional. Build any post-posting correction feature as an auditable adjustment or reversal.
