---
name: QA environment safety
description: Reliable QA checks, session stability, schema drift, and misleading environment failures
---

Finish runtime/package configuration edits before starting browser financial journeys. If the browser reloads during a mutation, verify the transaction by its unique reference before attempting it again.

**Why:** a stock receipt committed successfully just before a development browser reload. Aborted refetches and fallback user/role labels initially made the successful operation look like a failed or unauthorized one.

**How to apply:** restore the intended test session, confirm the authoritative tenant context, and inspect the saved movement/payment/invoice through read-only requests. Do not interpret a missing toast, loading skeleton, or fallback role label as proof of failure or permission change. Never blindly repeat an unknown-outcome stock or money submission.

An existing testing conversation may be rejected after connector authority changes.

**Why:** the runtime can explicitly refuse continuation under a different connector authority; that is a testing-context boundary, not an application sign-in failure.

**How to apply:** start a fresh tester in the current authority only after that explicit rejection. Do not change application credentials or permissions to make an old testing conversation reusable.

Verify live database constraints when code and database behavior disagree.

**Why:** an older development check constraint rejected a legitimate write-off reversal even though the declared schema already allowed it.

**How to apply:** inspect the target database's constraint definitions before changing workflow rules. Align development narrowly and ship a forward migration for external installations; never edit an applied migration or rewrite business history to make a test pass.

Do not treat a workspace resolver's failure as proof that a new production hostname is misconfigured.

**Why:** public DNS and Railway reported matching records and a valid certificate while the workspace resolver still could not resolve the hostname.

**How to apply:** compare public DNS and hosting-provider verification before altering records. If necessary, probe the current public address with the original hostname and TLS verification intact. Never hardcode that address in application configuration.
