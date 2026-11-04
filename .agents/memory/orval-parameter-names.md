---
name: Orval parameter naming collisions
description: A generator quirk when an operation combines path and query parameters.
---

In this workspace, a GET operation with both path and query parameters can make Orval export the same operation-level Params name for a Zod path validator and a TypeScript query type. This causes a duplicate barrel export even though generation itself succeeds.

**Why:** The two generator outputs use overlapping naming conventions.

**How to apply:** Avoid colliding operation parameter names through the API surface or generator naming configuration, then regenerate normally. Do not fix collisions by editing generated files.

Nullable object schemas can generate invalid TypeScript in this workspace (`interface ... } | null`).

**Why:** The current Orval split/interface output appends the union to an interface declaration instead of emitting a type alias.

**How to apply:** Prefer a non-nullable object with a documented 404 for missing resources, or configure a generator-supported type representation. Always regenerate and typecheck; do not patch generated output.
