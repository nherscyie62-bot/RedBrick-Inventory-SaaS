---
name: Warehouse archive policy
description: Safe warehouse removal while retaining linked inventory and transaction history.
---

Warehouse deletion means archive, not permanent erasure. Preserve warehouse-linked stock balances, invoices, returns, movements, write-offs, and promotion history. Archived warehouses are unavailable for new operations but can be edited and reactivated. If the default warehouse is archived, assign an active fallback when one exists.

**Why:** Existing business records refer to warehouses, and hard deletion risks losing stock context and transaction history.

**How to apply:** Set the warehouse inactive, retain all linked rows, hide it from new-operation choices, and enforce the active status in the API. Keep inactive warehouses editable so they can be reactivated.
