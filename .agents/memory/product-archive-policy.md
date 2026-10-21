---
name: Product archive policy
description: How product removal should preserve inventory and transaction history.
---

Products should be removed from active use by setting their status to inactive, not by hard-deleting their records. Product profile edits must not change SKU or on-hand stock. Archived products remain available for stock management, existing records, and existing invoice drafts, but should not be selectable for new transactions.

**Why:** Product records anchor historical invoices, stock balances, and inventory movements; hard deletion could break those links or erase useful history.

**How to apply:** Implement user-facing delete actions as archives, allow reactivation through product editing, and keep inactive products out of new invoices and other new transaction flows while preserving existing records.
