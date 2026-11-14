---
name: Product deletion and archive policy
description: When unused products can be permanently deleted and when products must be archived to preserve records.
---

The product Delete action permanently removes a product only when on-hand stock is zero and no inventory balance, movement, invoice, return, write-off, or marketing record references it. It must not change the product's status to inactive. A product with stock or history is never hard-deleted; reject the action with a clear message and offer a first-class Archive action. Archiving sets status inactive without changing stock or history. Product profile edits must not change SKU or on-hand stock. Archived products remain available for stock management, existing records, and existing invoice drafts, but should not be selectable for new transactions.

**Why:** The user chose permanent deletion for unused products and archiving for used products. Product rows anchor inventory and accounting history, which must remain intact.

**How to apply:** Confirm permanent deletion, validate stock and every product-linked history table inside a locked transaction, and record the final deletion in the audit log. Reject referenced products without changing their status. Keep inactive products out of new invoices and other new transaction flows while preserving existing records.
