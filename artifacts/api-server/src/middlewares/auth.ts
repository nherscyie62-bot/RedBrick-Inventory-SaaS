import type { NextFunction, Request, Response } from "express";
import { getAuth } from "@clerk/express";
import { eq } from "drizzle-orm";
import {
  db,
  profilesTable,
  tenantMembershipsTable,
} from "@workspace/db";
import {
  REDBRICK_PROFILE_ID,
  REDBRICK_TENANT_ID,
} from "../lib/tenant";

const defaultPermissions = [
  "dashboard.view",
  "customers.view",
  "customers.create",
  "products.view",
  "products.create",
  "warehouses.view",
  "warehouses.create",
  "settings.manage",
];

type ClerkIdentity = {
  first_name?: string | null;
  last_name?: string | null;
  username?: string | null;
  primary_email_address_id?: string | null;
  email_addresses?: Array<{
    id: string;
    email_address: string;
    verification?: { status?: string } | null;
  }>;
  public_metadata?: Record<string, unknown>;
};

const identityCache = new Map<
  string,
  { expiresAt: number; promise: Promise<ClerkIdentity> }
>();

async function getClerkIdentity(userId: string): Promise<ClerkIdentity> {
  const cached = identityCache.get(userId);
  if (cached && cached.expiresAt > Date.now()) return cached.promise;

  const secretKey = process.env.CLERK_SECRET_KEY;
  if (!secretKey) throw new Error("Clerk server key is not configured");

  const promise = fetch(
    `https://api.clerk.com/v1/users/${encodeURIComponent(userId)}`,
    { headers: { Authorization: `Bearer ${secretKey}` } },
  ).then(async (response) => {
    if (!response.ok) throw new Error(`Clerk identity lookup failed (${response.status})`);
    return response.json() as Promise<ClerkIdentity>;
  });

  identityCache.set(userId, { expiresAt: Date.now() + 60_000, promise });
  try {
    return await promise;
  } catch (error) {
    identityCache.delete(userId);
    throw error;
  }
}

function verifiedEmails(identity: ClerkIdentity): string[] {
  return (identity.email_addresses ?? [])
    .filter((entry) => entry.verification?.status === "verified")
    .map((entry) => entry.email_address.trim().toLowerCase());
}

function displayName(identity: ClerkIdentity): string {
  const name = [identity.first_name, identity.last_name]
    .filter((part): part is string => Boolean(part?.trim()))
    .join(" ")
    .trim();
  return name || identity.username?.trim() || "Workspace member";
}

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const auth = getAuth(req);
  const userId = auth?.userId;

  if (!userId) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  let identity: ClerkIdentity;
  try {
    identity = await getClerkIdentity(userId);
  } catch (error) {
    req.log.error({ err: error, userId }, "Could not verify signed-in Clerk identity");
    res.status(503).json({ error: "Could not verify your account right now" });
    return;
  }

  const emails = verifiedEmails(identity);
  const email = emails.find(
    (candidate) => candidate === identity.email_addresses?.find(
      (entry) => entry.id === identity.primary_email_address_id,
    )?.email_address.trim().toLowerCase(),
  ) ?? emails[0];
  const configuredOwnerEmail = process.env.REDBRICK_OWNER_EMAIL?.trim().toLowerCase();
  const isWorkspaceOwner = Boolean(
    configuredOwnerEmail && emails.includes(configuredOwnerEmail),
  );
  const inviteMetadata = identity.public_metadata ?? {};
  const inviteEmail = typeof inviteMetadata.redbrickInviteEmail === "string"
    ? inviteMetadata.redbrickInviteEmail.trim().toLowerCase()
    : "";
  const isWorkspaceInvite = inviteMetadata.redbrickTenantId === REDBRICK_TENANT_ID
    && inviteMetadata.redbrickRole === "member"
    && Boolean(inviteEmail)
    && emails.includes(inviteEmail);
  const fullName = displayName(identity);

  const existing = await db
    .select({
      profileId: profilesTable.id,
      name: profilesTable.name,
      email: profilesTable.email,
      role: profilesTable.role,
      permissions: profilesTable.permissions,
    })
    .from(profilesTable)
    .where(eq(profilesTable.authProviderId, userId))
    .limit(1);

  if (existing[0]) {
    let profile = existing[0];
    if (isWorkspaceOwner) {
      const updates: Partial<typeof profilesTable.$inferInsert> = {
        role: "Tenant Owner",
        permissions: defaultPermissions,
        name: fullName,
      };
      if (email && profile.email.endsWith("@clerk.local")) updates.email = email;
      const [updated] = await db
        .update(profilesTable)
        .set(updates)
        .where(eq(profilesTable.id, profile.profileId))
        .returning({
          profileId: profilesTable.id,
          name: profilesTable.name,
          email: profilesTable.email,
          role: profilesTable.role,
          permissions: profilesTable.permissions,
        });
      if (updated) profile = updated;
    }
    res.locals.profileId = existing[0].profileId;
    res.locals.tenantId = REDBRICK_TENANT_ID;
    res.locals.isWorkspaceOwner = isWorkspaceOwner;
    res.locals.identityName = fullName;
    res.locals.identityEmail = email ?? profile.email;
    res.locals.identityRole = isWorkspaceOwner ? "Tenant Owner" : profile.role;
    res.locals.identityPermissions = profile.permissions;
    next();
    return;
  }

  if (!isWorkspaceOwner && !isWorkspaceInvite) {
    res.status(403).json({
      error: "Workspace access requires an invitation from the owner",
    });
    return;
  }

  if (!email) {
    res.status(403).json({ error: "A verified email address is required" });
    return;
  }

  const role = isWorkspaceOwner ? "Tenant Owner" : "Workspace Member";
  const permissions = isWorkspaceOwner
    ? defaultPermissions
    : defaultPermissions.filter((permission) => permission !== "settings.manage");

  // The first page issues several authenticated queries at once. Provisioning
  // must tolerate concurrent requests for the same new Clerk identity.
  const profileId = await db.transaction(async (tx) => {
    const [sameEmail] = await tx
      .select({
        profileId: profilesTable.id,
        authProviderId: profilesTable.authProviderId,
      })
      .from(profilesTable)
      .where(eq(profilesTable.email, email))
      .limit(1);

    if (sameEmail) {
      if (sameEmail.authProviderId && sameEmail.authProviderId !== userId) return undefined;
      const [linked] = await tx
        .update(profilesTable)
        .set({
          authProviderId: userId,
          name: fullName,
          role,
          permissions,
        })
        .where(eq(profilesTable.id, sameEmail.profileId))
        .returning({ id: profilesTable.id });
      if (!linked) return undefined;
      await tx.insert(tenantMembershipsTable).values({
        tenantId: REDBRICK_TENANT_ID, profileId: linked.id,
      }).onConflictDoNothing();
      return linked.id;
    }

    const [created] = await tx.insert(profilesTable).values({
      authProviderId: userId,
      name: fullName,
      email,
      role,
      permissions,
    }).onConflictDoNothing().returning({ id: profilesTable.id });
    const [found] = created ? [created] : await tx.select({ id: profilesTable.id })
      .from(profilesTable).where(eq(profilesTable.authProviderId, userId)).limit(1);
    if (!found) return undefined;
    await tx.insert(tenantMembershipsTable).values({
      tenantId: REDBRICK_TENANT_ID, profileId: found.id,
    }).onConflictDoNothing();
    return found.id;
  });

  if (!profileId) {
    res.status(500).json({ error: "Could not provision workspace profile" });
    return;
  }

  res.locals.profileId = profileId;
  res.locals.tenantId = REDBRICK_TENANT_ID;
  res.locals.isWorkspaceOwner = isWorkspaceOwner;
  res.locals.identityName = fullName;
  res.locals.identityEmail = email;
  res.locals.identityRole = role;
  res.locals.identityPermissions = permissions;
  next();
}