---
name: RedBrick authentication policy
description: Supabase Auth is the sole sign-in provider, with owner-controlled invitations for team accounts.
---

RedBrick uses Supabase Auth, not Clerk. Public self-registration stays disabled; the workspace owner invites members from Settings. The first owner account is provisioned out-of-band in Supabase Auth, then the API links the verified owner email to the workspace profile. Do not migrate passwords from Clerk.

**Why:** the user asked to stop using Clerk and have the owner add team members.

**How to apply:** keep API access bearer-token authenticated, keep Supabase service-role credentials server-side, and preserve existing profile roles when linking verified emails. Before production use, ensure the owner identity, Supabase redirect allowlist, and email delivery are configured.
