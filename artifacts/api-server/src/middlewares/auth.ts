import type { NextFunction, Request, Response } from "express";
import { and, eq } from "drizzle-orm";
import type { User } from "@supabase/supabase-js";
import {
  db,
  profilesTable,
  tenantMembershipsTable,
} from "@workspace/db";
import {
  MALO_TENANT_ID,
} from "../lib/tenant";
import { getSupabaseAuthClient } from "../lib/supabase";

const ownerPermissions = [
  "dashboard.view",
  "customers.view",
  "customers.create",
  "products.view",
  "products.create",
  "warehouses.view",
  "warehouses.create",
  "settings.manage",
];

const memberPermissions = ownerPermissions.filter(
  (permission) => permission !== "settings.manage",
);

type ProfileSummary = {
  profileId: string;
  name: string;
  email: string;
  role: string;
  permissions: string[];
};

function userDisplayName(user: User, fallback: string) {
  const metadata = user.user_metadata ?? {};
  const fullName =
    typeof metadata.full_name === "string"
      ? metadata.full_name.trim()
      : typeof metadata.name === "string"
        ? metadata.name.trim()
        : "";
  const firstName =
    typeof metadata.first_name === "string" ? metadata.first_name.trim() : "";
  const lastName =
    typeof metadata.last_name === "string" ? metadata.last_name.trim() : "";
  return fullName || [firstName, lastName].filter(Boolean).join(" ") || fallback;
}

async function ensureTenantMembership(
  profileId: string,
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
) {
  const [membership] = await tx
    .select({ id: tenantMembershipsTable.id })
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
  }
}

async function resolveProfile(
  user: User,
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
      const shouldBeOwner =
        configuredOwner || byAuthId.role === "Tenant Owner";
      const [updated] = await tx
        .update(profilesTable)
        .set({
          email,
          name,
          ...(shouldBeOwner
            ? { role: "Tenant Owner", permissions: ownerPermissions }
            : {}),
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
        const shouldBeOwner =
          configuredOwner || byEmail.role === "Tenant Owner";
        const [linked] = await tx
          .update(profilesTable)
          .set({
            authProviderId: user.id,
            email,
            name,
            ...(shouldBeOwner
              ? { role: "Tenant Owner", permissions: ownerPermissions }
              : {}),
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
        const permissions = configuredOwner
          ? ownerPermissions
          : memberPermissions;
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
    return profile;
  });
}

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const token = req.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  let user: User;
  try {
    const { data, error } = await getSupabaseAuthClient().auth.getUser(token);
    if (error || !data.user) {
      req.log.info({ code: error?.code }, "Supabase access token was rejected");
      res.status(401).json({ error: "Your sign-in has expired. Please sign in again." });
      return;
    }
    user = data.user;
  } catch (error) {
    req.log.error({ err: error }, "Could not verify Supabase identity");
    res.status(503).json({ error: "Could not verify your account right now" });
    return;
  }

  const email = user.email?.trim().toLowerCase();
  if (!email || !user.email_confirmed_at) {
    res.status(403).json({ error: "A verified email address is required" });
    return;
  }

  const configuredOwnerEmail =
    process.env.MALO_OWNER_EMAIL?.trim().toLowerCase();
  const configuredOwner = Boolean(
    configuredOwnerEmail && email === configuredOwnerEmail,
  );
  // Read legacy invitations too, so existing Supabase users are not locked out.
  // All invitations written from this release use the MALO metadata keys.
  const invitedMember =
    (user.app_metadata?.maloTenantId === MALO_TENANT_ID && user.app_metadata?.maloRole === "member") ||
    (user.app_metadata?.redbrickTenantId === MALO_TENANT_ID && user.app_metadata?.redbrickRole === "member");

  const profile = await resolveProfile(
    user,
    email,
    configuredOwner,
    invitedMember,
  );

  if (!profile) {
    res.status(403).json({
      error: "Workspace access requires an invitation from the owner",
    });
    return;
  }

  const isWorkspaceOwner =
    configuredOwner || profile.role === "Tenant Owner";
  res.locals.profileId = profile.profileId;
  res.locals.tenantId = MALO_TENANT_ID;
  res.locals.isWorkspaceOwner = isWorkspaceOwner;
  res.locals.identityName = profile.name;
  res.locals.identityEmail = profile.email;
  res.locals.identityRole = isWorkspaceOwner
    ? "Tenant Owner"
    : profile.role;
  res.locals.identityPermissions = profile.permissions;
  next();
}
