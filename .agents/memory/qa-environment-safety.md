---
name: QA environment safety
description: Browser-session stability and avoiding duplicate financial mutations during testing
---

Finish runtime/package configuration edits before starting browser financial journeys. If the browser reloads during a mutation, verify the transaction by its unique reference before attempting it again.

**Why:** a stock receipt committed successfully just before a development browser reload. Aborted refetches and fallback user/role labels initially made the successful operation look like a failed or unauthorized one.

**How to apply:** restore the intended test session, confirm the authoritative tenant context, and inspect the saved movement/payment/invoice through read-only requests. Do not interpret a missing toast, loading skeleton, or fallback role label as proof of failure or permission change. Never blindly repeat an unknown-outcome stock or money submission.
