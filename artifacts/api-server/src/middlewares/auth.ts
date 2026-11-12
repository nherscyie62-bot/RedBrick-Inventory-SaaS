import type { NextFunction, Request, Response } from "express";
import { and, eq } from "drizzle-orm";
import { getAuth } from "@clerk/express";
import {
  db,
  profilesTable,
  tenantMembershipsTable,
} from "@workspace/db";
import {
  MALO_TENANT_ID,
} from "../lib/tenant";
import { getClerkUser } from "../lib/clerk";
import {
  normalizeWorkspaceRole,
  permissionsForWorkspaceRole,
  effectivePermissions,
} from "../lib/workspacePermissions";

type ProfileSummary = {
  profileId: string;
  name: string;
  email: string;
  role: string;
  permissions: string[];
};

function userDisplayName(
  user: Awaited<ReturnType<typeof getClerkUser>>,
  fallback: string,
) {
  return [user.firstName, user.lastName].filter(Boolean).join(" ").trim() || fallback;
}

async function ensureTenantMembership(
  profileId: string,
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
) {
  const [membership] = await tx
    .select({
      id: tenantMembershipsTable.id,
      accessStatus: tenantMembershipsTable.accessStatus,
    })
    .from(tenantMembershipsTable)
    .where(
      and(
        eq(tenantMembershipsTable.tenantId, MALO_TENANT_ID),
        eq(tenantMembershipsTable.profileId, profileId),
      ),
    )
    .limit(1);

  if (!membership) {
    await tx.insert(tenantMembershipsTable).values({
      tenantId: MALO_TENANT_ID,
      profileId,
    });
  } else if (membership.accessStatus === "pending") {
    await tx
      .update(tenantMembershipsTable)
      .set({ accessStatus: "active" })
      .where(eq(tenantMembershipsTable.id, membership.id));
  }
}

export async function resolveProfile(
  user: Awaited<ReturnType<typeof getClerkUser>>,
  email: string,
  configuredOwner: boolean,
  invitedMember: boolean,
): Promise<ProfileSummary | null> {
  const name = userDisplayName(user, email.split("@")[0] || "Workspace member");

  return db.transaction(async (tx) => {
    const [byAuthId] = await tx
      .select({
        profileId: profilesTable.id,
        name: profilesTable.name,
        email: profilesTable.email,
        role: profilesTable.role,
        permissions: profilesTable.permissions,
      })
      .from(profilesTable)
      .where(eq(profilesTable.authProviderId, user.id))
      .limit(1);

    let profile: ProfileSummary | undefined;

    if (byAuthId) {
      const [membership] = await tx
        .select({ accessStatus: tenantMembershipsTable.accessStatus })
        .from(tenantMembershipsTable)
        .where(and(
          eq(tenantMembershipsTable.tenantId, MALO_TENANT_ID),
          eq(tenantMembershipsTable.profileId, byAuthId.profileId),
        ))
        .limit(1);
      if (membership?.accessStatus === "revoked") return null;

      const role = configuredOwner || byAuthId.role === "Tenant Owner"
        ? "Tenant Owner"
        : normalizeWorkspaceRole(byAuthId.role);
      const [updated] = await tx
        .update(profilesTable)
        .set({
          email,
          name,
          ...(configuredOwner ? { role } : {}),
        })
        .where(eq(profilesTable.id, byAuthId.profileId))
        .returning({
          profileId: profilesTable.id,
          name: profilesTable.name,
          email: profilesTable.email,
          role: profilesTable.role,
          permissions: profilesTable.permissions,
        });
      profile = updated;
    } else {
      const [byEmail] = await tx
        .select({
          profileId: profilesTable.id,
          name: profilesTable.name,
          email: profilesTable.email,
          role: profilesTable.role,
          permissions: profilesTable.permissions,
        })
        .from(profilesTable)
        .where(eq(profilesTable.email, email))
        .limit(1);

      if (byEmail) {
        const [membership] = await tx
          .select({ accessStatus: tenantMembershipsTable.accessStatus })
          .from(tenantMembershipsTable)
          .where(and(
            eq(tenantMembershipsTable.tenantId, MALO_TENANT_ID),
            eq(tenantMembershipsTable.profileId, byEmail.profileId),
          ))
          .limit(1);
        if (membership?.accessStatus === "revoked") return null;

        const role = configuredOwner || byEmail.role === "Tenant Owner"
          ? "Tenant Owner"
          : normalizeWorkspaceRole(byEmail.role);
        const [linked] = await tx
          .update(profilesTable)
          .set({
            authProviderId: user.id,
            email,
            name,
            ...(configuredOwner ? { role } : {}),
          })
          .where(eq(profilesTable.id, byEmail.profileId))
          .returning({
            profileId: profilesTable.id,
            name: profilesTable.name,
            email: profilesTable.email,
            role: profilesTable.role,
            permissions: profilesTable.permissions,
          });
        profile = linked;
      } else if (configuredOwner || invitedMember) {
        const role = configuredOwner ? "Tenant Owner" : "Workspace Member";
        const permissions = permissionsForWorkspaceRole(role);
        const [created] = await tx
          .insert(profilesTable)
          .values({
            authProviderId: user.id,
            name,
            email,
            role,
            permissions,
          })
          .onConflictDoNothing()
          .returning({
            profileId: profilesTable.id,
            name: profilesTable.name,
            email: profilesTable.email,
            role: profilesTable.role,
            permissions: profilesTable.permissions,
          });
        profile = created;
      }
    }

    if (!profile) return null;
    await ensureTenantMembership(profile.profileId, tx);
    const currentRole = normalizeWorkspaceRole(profile.role);
    return { ...profile, role: currentRole, permissions: effectivePermissions(currentRole, profile.permissions) };
  });
}

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const auth = getAuth(req, { acceptsToken: "session_token" });
  if (!auth.userId) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  let user: Awaited<ReturnType<typeof getClerkUser>>;
  try {
    user = await getClerkUser(auth.userId);
  } catch (error) {
    req.log.error({ err: error }, "Could not load the verified Clerk identity");
    res.status(503).json({ error: "Could not verify your account right now" });
    return;
  }

  const emailAddress = user.primaryEmailAddress;
  const email = emailAddress?.emailAddress.trim().toLowerCase();
  if (!emailAddress || !email || emailAddress.verification?.status !== "verified") {
    res.status(403).json({ error: "A verified email address is required" });
    return;
  }

  const configuredOwnerEmail =
    process.env.MALO_OWNER_EMAIL?.trim().toLowerCase();
  const configuredOwner = Boolean(
    configuredOwnerEmail && email === configuredOwnerEmail,
  );
  // Workspace profiles are the invitation allowlist; Clerk metadata does not
  // grant a user MALO roles or access.
  const profile = await resolveProfile(
    user,
    email,
    configuredOwner,
    false,
  );

  if (!profile) {
    res.status(403).json({
      error: "Workspace access requires an invitation from the owner",
    });
    return;
  }

  const isWorkspaceOwner = profile.role === "Tenant Owner";
  res.locals.profileId = profile.profileId;
  res.locals.tenantId = MALO_TENANT_ID;
  res.locals.isWorkspaceOwner = isWorkspaceOwner;
  res.locals.identityName = profile.name;
  res.locals.identityEmail = profile.email;
  res.locals.identityRole = profile.role;
  res.locals.identityPermissions = profile.permissions;
  res.setHeader("Cache-Control", "private, no-store");
  next();
}
