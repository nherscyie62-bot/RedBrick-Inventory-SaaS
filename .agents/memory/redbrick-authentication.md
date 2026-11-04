---
name: MALO authentication policy
description: External Clerk handles identity while Railway Postgres controls MALO access and roles.
---

MALO uses the owner's external Clerk instance for sign-in and invitation emails. Public self-registration stays disabled; the workspace owner invites members from Settings. The first owner account must already exist in Clerk, then the API links its verified email to the workspace profile. MALO roles and access remain in the app database; never trust client-provided role metadata.

**Why:** the user chose their own Clerk account for Railway authentication and wants the owner to control team access.

**How to apply:** verify Clerk session tokens on API requests, require a verified email before linking profiles, preserve existing database roles, and let only owner-authorized invitations create member profiles.
