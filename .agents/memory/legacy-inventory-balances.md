---
name: Legacy inventory balances
description: How the existing development stock was mapped into warehouse-level inventory.
---

Legacy seed data had aggregate product quantities but no warehouse-level balances. The existing nonzero quantities were assigned to the tenant's configured default warehouse so invoice posting can deduct from a concrete location. No reliable acquisition cost was available, so average cost and warehouse stock value remain zero rather than being inferred from selling prices.

**Why:** Preserve the seeded stock quantities without inventing valuation data.

**How to apply:** When importing older aggregate stock into the warehouse ledger, assign quantities only to a known default location and leave cost unknown until supported cost data is provided.
