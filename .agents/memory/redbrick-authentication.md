---
name: MALO authentication policy
description: External Clerk handles identity while Railway Postgres controls MALO access and roles.
---

MALO uses the owner's external Clerk instance for sign-in and invitation emails. Public self-registration stays disabled; the workspace owner invites members from Settings. The first owner account must already exist in Clerk, then the API links its verified email to the workspace profile. MALO roles and access remain in the app database; never trust client-provided role metadata.

**Why:** the user chose their own Clerk account for Railway authentication and wants the owner to control team access.

**How to apply:** verify Clerk session tokens on API requests, require a verified email before linking profiles, preserve existing database roles, and let only owner-authorized invitations create member profiles.

External Clerk publishable keys must be used unchanged, including production keys. Never derive the Clerk instance from the Railway hosting hostname.

**Why:** Clerk's internal host-based helper preserves development keys but replaces supplied production keys with a key for `clerk.<hosting-hostname>`. That behavior is for host-managed instances, not the owner's external Clerk application; on Railway it targets an unrelated endpoint and the sign-in widget can fail before mounting.

**How to apply:** keep the configured external instance for every hosting domain, fail explicitly when configuration is missing, and preserve regression coverage for both production and development keys.

A publishable-key prefix is not sufficient evidence of usable configuration; the decoded key must contain a real frontend API hostname.

**Why:** a key with an empty decoded hostname can reach Clerk's script loader as `https:///npm/...`. That fails before contacting the authentication service, so changing CORS or user accounts cannot resolve it.

**How to apply:** validate the hostname without exposing credentials, and correct the matching external-instance keys through secure service settings rather than inventing a domain or bypassing TLS.

A hosting migration does not migrate the external Clerk production instance's domain or DNS configuration.

**Why:** production publishable keys identify the Clerk frontend API hostname. A valid key can still target an unavailable authentication hostname from the previous hosting setup; changing Railway URLs does not change it. Clerk generates a new publishable key when its production domain changes.

**How to apply:** verify the actual authentication hostname and the external instance's domain/DNS setup before declaring production sign-in ready. Keep the same instance to preserve identities unless the user chooses otherwise; obtain approval before changing domains or switching instances.

Railway production should use the external Clerk production instance; development keys were only a temporary testing arrangement.

**Why:** the user requested production sign-in after connecting their custom domain.

**How to apply:** use matching live-instance keys on the Railway frontend and API without replacing the separate workspace preview's authentication configuration. Confirm production account access before declaring the switch complete.

Owner-authorized access for an existing Clerk identity must not depend on creating a new-account invitation. Do not delete/recreate identities to resolve membership issues.

**Why:** production invitations for an existing account were rejected with `form_identifier_exists` before MALO's access setup ran, leaving a person able to sign in but unable to enter the workspace.

**How to apply:** distinguish new-account signup invitations from owner-approved linking of an existing verified primary email. Neither path may trust Clerk administrator metadata as MALO owner authorization.

Removing workspace access must preserve the profile and business-history references while recording a persistent revoked membership state. Sign-in by either the same Clerk identity or its matching email must not reactivate that access; a later owner-authorized invitation is an explicit regrant.

**Why:** owners need to remove teammates without erasing invoices, stock movements, or audit history, and Clerk identity alone must not bypass that decision.

**How to apply:** check membership access state before updating or linking profiles, keep revoked membership records, and only change them back to active through an authorized workspace invitation.

## Workspace role boundaries

The owner can invite Admins or Members. Admins can invite Members and edit company settings, but cannot grant Admin access. Members retain operational access but cannot invite teammates or edit settings. Private tax-audit data remains Owner-only, and users cannot invite themselves. Settings reads remain available to Members because invoice and receipt views use tenant details; restrict edits rather than those reads.

**Why:** the owner explicitly chose team management and company-settings editing for Admins while keeping tax-audit data private and role assignment under Owner control.

**How to apply:** store role assignments in the application database, default new access to Member, let only the Owner assign Admin, and never use Clerk dashboard roles as MALO permissions.

Operational module grants are separate from role authority. A module allows its workflow and supporting read-only lookups, not management rights over the source catalogue. Overview and Reports intentionally expose cross-module information and must be identified as such when granting access.

**Why:** users need to restrict teammates to individual workflows without breaking dependencies such as selecting products on an invoice. Hiding navigation alone is not an authorization boundary.

**How to apply:** enforce module grants in both page navigation and the API; keep team/settings authority role-based and private tax audits Owner-only. Preserve existing operational access during rollout, but make new owner-created invitations explicitly select modules. Role-only changes and sign-in must retain the saved module choices.
