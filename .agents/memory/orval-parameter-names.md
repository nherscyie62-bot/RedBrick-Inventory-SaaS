---
name: Orval parameter naming collisions
description: A generator quirk when an operation combines path and query parameters.
---

In this workspace, a GET operation with both path and query parameters can make Orval export the same operation-level Params name for a Zod path validator and a TypeScript query type. This causes a duplicate barrel export even though generation itself succeeds.

**Why:** The two generator outputs use overlapping naming conventions.

**How to apply:** Avoid colliding operation parameter names through the API surface or generator naming configuration, then regenerate normally. Do not fix collisions by editing generated files.
